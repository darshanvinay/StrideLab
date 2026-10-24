import type { AnalysisResult, AnalyzedFrame, PoseLandmark } from '../types'
import { discardPoseLandmarker, getPoseLandmarker, type LoadedLandmarker } from './poseLandmarker'

/** Upper bound on frames analyzed per clip, to keep long uploads responsive. */
export const MAX_ANALYZED_FRAMES = 600
const SEEK_TIMEOUT_MS = 8000

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnalysisError'
  }
}

export interface AnalyzeOptions {
  /** Target number of frames sampled per second of video. */
  sampleFps: number
  signal: AbortSignal
  onModelLoading?: () => void
  onProgress?: (processed: number, total: number) => void
}

function abortError() {
  return new DOMException('Analysis cancelled', 'AbortError')
}

function waitForEvent(video: HTMLVideoElement, event: string, signal: AbortSignal, timeoutMs: number) {
  return new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timer)
      video.removeEventListener(event, onEvent)
      video.removeEventListener('error', onError)
      signal.removeEventListener('abort', onAbort)
    }
    const onEvent = () => {
      cleanup()
      resolve()
    }
    const onError = () => {
      cleanup()
      reject(new AnalysisError('Your browser could not decode this video. Try re-exporting it as H.264 MP4.'))
    }
    const onAbort = () => {
      cleanup()
      reject(abortError())
    }
    const timer = setTimeout(() => {
      cleanup()
      reject(new AnalysisError(`Timed out waiting for the video (${event}).`))
    }, timeoutMs)
    video.addEventListener(event, onEvent, { once: true })
    video.addEventListener('error', onError, { once: true })
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

async function seek(video: HTMLVideoElement, timeSec: number, signal: AbortSignal) {
  const seeked = waitForEvent(video, 'seeked', signal, SEEK_TIMEOUT_MS)
  video.currentTime = timeSec
  await seeked
}

/** Creates a muted, practically invisible video element attached to the DOM (Safari only decodes attached videos reliably). */
async function createDecoderVideo(url: string, signal: AbortSignal): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  Object.assign(video.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    width: '2px',
    height: '2px',
    opacity: '0',
    pointerEvents: 'none',
  })
  document.body.appendChild(video)

  const loaded = waitForEvent(video, 'loadeddata', signal, 20000)
  video.src = url
  await loaded

  // Some recorders (e.g. MediaRecorder WebM) report an infinite duration until the end is seeked.
  if (!Number.isFinite(video.duration)) {
    await seek(video, 1e7, signal)
    await seek(video, 0, signal)
  }
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    throw new AnalysisError('Could not determine the video duration.')
  }
  if (!video.videoWidth || !video.videoHeight) {
    throw new AnalysisError('This file does not contain a decodable video track.')
  }
  return video
}

function toLandmarks(raw: ReadonlyArray<PoseLandmark> | undefined): PoseLandmark[] | null {
  if (!raw || raw.length === 0) return null
  return raw.map(({ x, y, z, visibility, presence }) => ({ x, y, z, visibility: visibility ?? 0, presence }))
}

/** Builds the list of timestamps (ms) to analyze, from 0 to just before the end of the clip. */
export function buildSampleTimes(durationMs: number, sampleFps: number) {
  let intervalMs = 1000 / sampleFps
  if (durationMs / intervalMs > MAX_ANALYZED_FRAMES) intervalMs = durationMs / MAX_ANALYZED_FRAMES
  const times: number[] = []
  // Stay slightly inside the clip: seeking to exactly `duration` can yield no frame.
  const lastTime = Math.max(0, durationMs - 1)
  for (let t = 0; t <= lastTime; t += intervalMs) times.push(t)
  return { times, intervalMs }
}

/**
 * Runs MediaPipe Pose Landmarker over sampled frames of a local video.
 * Everything happens in the browser; the video never leaves the device.
 */
export async function analyzeVideo(url: string, options: AnalyzeOptions): Promise<AnalysisResult> {
  const { signal, sampleFps, onModelLoading, onProgress } = options

  onModelLoading?.()
  let loaded: LoadedLandmarker
  try {
    loaded = await getPoseLandmarker()
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new AnalysisError(`The pose model failed to load. Check your connection and try again.\n${detail}`)
  }
  if (signal.aborted) throw abortError()

  const video = await createDecoderVideo(url, signal)
  try {
    const durationMs = video.duration * 1000
    const { times, intervalMs } = buildSampleTimes(durationMs, sampleFps)
    const frames: AnalyzedFrame[] = []
    let framesWithPose = 0
    loaded.beginClip()
    onProgress?.(0, times.length)

    for (let i = 0; i < times.length; i++) {
      if (signal.aborted) throw abortError()
      const timeMs = times[i]
      await seek(video, timeMs / 1000, signal)

      let result
      try {
        result = loaded.landmarker.detectForVideo(video, loaded.nextTimestamp(timeMs))
      } catch (err) {
        // Some GPUs initialize but fail at inference time; retry this frame on CPU once.
        if (loaded.delegate !== 'GPU') throw err
        console.warn('[StrideLab] GPU inference failed, falling back to CPU', err)
        discardPoseLandmarker('GPU')
        loaded = await getPoseLandmarker('CPU')
        loaded.beginClip()
        result = loaded.landmarker.detectForVideo(video, loaded.nextTimestamp(timeMs))
      }

      const landmarks = toLandmarks(result.landmarks[0])
      if (landmarks) framesWithPose++
      frames.push({ timeMs, landmarks })
      onProgress?.(i + 1, times.length)
    }

    if (framesWithPose === 0) {
      throw new AnalysisError(
        'No person was detected in this video. Make sure the athlete is fully visible, well lit, and not too small in the frame.',
      )
    }

    return {
      frames,
      sampleIntervalMs: intervalMs,
      durationMs,
      videoWidth: video.videoWidth,
      videoHeight: video.videoHeight,
      framesWithPose,
    }
  } finally {
    video.removeAttribute('src')
    video.load()
    video.remove()
  }
}
