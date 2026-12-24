import type { AnalysisResult, AnalyzedFrame, PoseLandmark } from '../types'
import { bodyFrom, chooseAthlete, dropIsolatedPoses, followAthlete, regionAround, toImageLandmarks, type Region, type TrackedBody } from './trackAthlete'
import { createPoseLandmarker, type LoadedLandmarker } from './poseLandmarker'

/** Upper bound on frames analyzed per clip, to keep long uploads responsive. */
export const MAX_ANALYZED_FRAMES = 600
/** Frame rates above this add processing time without improving pose estimates noticeably. */
export const MAX_ANALYSIS_FPS = 60
/** Used when the browser cannot report which source frame is on screen. */
const FALLBACK_FPS = 30
/** Seek spacing and count used to measure the source frame rate: 30 probes cover a quarter of a second. */
const PROBE_STEP_S = 1 / 120
const PROBE_COUNT = 30
/** Longest side of the image passed to the pose model; its own input is much smaller. */
const MODEL_IMAGE_SIZE = 768
/** After this many frames the tracked person is settled: later detections must match them or are dropped. */
const MIN_FRAMES_TO_KEEP_ATHLETE = 10
const MAX_LOST_MS = 400
/** How long to wait after a seek for the browser to report the presented frame. */
const PRESENTED_FRAME_TIMEOUT_MS = 150
const SEEK_TIMEOUT_MS = 8000

export class AnalysisError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AnalysisError'
  }
}

export interface AnalyzeOptions {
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

/**
 * Seeks and returns the timestamp (seconds) of the source frame actually shown,
 * or null when the browser does not report it.
 */
async function seekToSourceFrame(video: HTMLVideoElement, timeSec: number, signal: AbortSignal): Promise<number | null> {
  if (typeof video.requestVideoFrameCallback !== 'function') {
    await seek(video, timeSec, signal)
    return null
  }
  let handle = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const presented = new Promise<number>((resolve) => {
    handle = video.requestVideoFrameCallback((_now, metadata) => resolve(metadata.mediaTime))
  })
  try {
    await seek(video, timeSec, signal)
    const timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), PRESENTED_FRAME_TIMEOUT_MS)
    })
    return await Promise.race([presented, timeout])
  } finally {
    clearTimeout(timer)
    video.cancelVideoFrameCallback(handle)
  }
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

function toLandmarks(raw: ReadonlyArray<PoseLandmark>): PoseLandmark[] {
  return raw.map(({ x, y, z, visibility, presence }) => ({ x, y, z, visibility: visibility ?? 0, presence }))
}

/** Draws a region of the current video frame at a size suited to the pose model. */
function drawRegion(video: HTMLVideoElement, canvas: HTMLCanvasElement, region: Region) {
  const scale = MODEL_IMAGE_SIZE / Math.max(region.width, region.height)
  canvas.width = Math.round(region.width * scale)
  canvas.height = Math.round(region.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new AnalysisError('Your browser could not prepare video frames for analysis.')
  ctx.drawImage(video, region.x, region.y, region.width, region.height, 0, 0, canvas.width, canvas.height)
}

/** Source frame interval (seconds) from the frame timestamps seen while probing, or null if it can't be determined. */
export function frameIntervalFrom(presentedTimes: (number | null)[]): number | null {
  const distinct = [...new Set(presentedTimes.filter((t): t is number => t !== null))].sort((a, b) => a - b)
  if (distinct.length < 4) return null
  const gaps = distinct.slice(1).map((t, i) => t - distinct[i]).sort((a, b) => a - b)
  return gaps[gaps.length >> 1]
}

/** Measures the clip's own frame interval by stepping through a short stretch of it. */
async function measureFrameInterval(video: HTMLVideoElement, signal: AbortSignal): Promise<number> {
  const startS = Math.max(0, Math.min(0.1, video.duration - PROBE_COUNT * PROBE_STEP_S))
  const times: (number | null)[] = []
  for (let i = 0; i < PROBE_COUNT; i++) {
    const t = startS + i * PROBE_STEP_S
    if (t >= video.duration) break
    times.push(await seekToSourceFrame(video, t, signal))
    // Unsupported browsers report nothing; don't spend time on the remaining probes.
    if (i === 2 && times.every((x) => x === null)) break
  }
  return frameIntervalFrom(times) ?? 1 / FALLBACK_FPS
}

/**
 * Timestamps (ms) to analyze: the middle of every source frame, thinned to
 * every 2nd, 3rd… frame for high frame rates and long clips so that samples
 * stay evenly spaced and no frame is analyzed twice.
 */
export function buildSampleTimes(durationMs: number, sourceIntervalMs: number) {
  const totalFrames = Math.max(1, Math.round(durationMs / sourceIntervalMs))
  const forRate = Math.ceil(1000 / MAX_ANALYSIS_FPS / sourceIntervalMs - 0.05)
  const every = Math.max(1, forRate, Math.ceil(totalFrames / MAX_ANALYZED_FRAMES))
  const intervalMs = sourceIntervalMs * every
  const times: number[] = []
  for (let t = sourceIntervalMs / 2; t < durationMs; t += intervalMs) times.push(t)
  if (times.length === 0) times.push(0)
  return { times, intervalMs }
}

/**
 * Runs MediaPipe Pose Landmarker over the frames of a local video.
 * Everything happens in the browser; the video never leaves the device.
 */
export async function analyzeVideo(url: string, options: AnalyzeOptions): Promise<AnalysisResult> {
  const { signal, onModelLoading, onProgress } = options

  onModelLoading?.()
  let loaded: LoadedLandmarker
  try {
    loaded = await createPoseLandmarker()
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new AnalysisError(`The pose model failed to load. Check your connection and try again.\n${detail}`)
  }

  let video: HTMLVideoElement | null = null
  try {
    if (signal.aborted) throw abortError()
    video = await createDecoderVideo(url, signal)
    const durationMs = video.duration * 1000
    const { times, intervalMs } = buildSampleTimes(durationMs, (await measureFrameInterval(video, signal)) * 1000)
    const frames: AnalyzedFrame[] = []
    let framesWithPose = 0
    let lastTimeMs = -1
    let tracked: TrackedBody | null = null
    const { videoWidth: w, videoHeight: h } = video
    const wholeImage: Region = { x: 0, y: 0, width: w, height: h }
    const canvas = document.createElement('canvas')
    onProgress?.(0, times.length)

    for (let i = 0; i < times.length; i++) {
      if (signal.aborted) throw abortError()
      const presentedS = await seekToSourceFrame(video, times[i] / 1000, signal)
      // One millisecond inside the frame, so seeking the player to it shows this frame and not the previous one.
      const timeMs = presentedS === null ? times[i] : presentedS * 1000 + 1
      // Clips with a varying frame rate can show the same frame for two sample times.
      if (timeMs <= lastTimeMs) {
        onProgress?.(i + 1, times.length)
        continue
      }
      lastTimeMs = timeMs

      // Until the athlete has been followed for a moment, a lost track may simply have been the wrong person.
      if (tracked && framesWithPose < MIN_FRAMES_TO_KEEP_ATHLETE && timeMs - tracked.timeMs > MAX_LOST_MS) tracked = null
      const region: Region = tracked ? regionAround(tracked, w, h) : wholeImage
      drawRegion(video, canvas, region)

      let result
      try {
        result = loaded.landmarker.detect(canvas)
      } catch (err) {
        // Some GPUs initialize but fail at inference time; retry this frame on CPU once.
        if (loaded.delegate !== 'GPU') throw err
        console.warn('[StrideLab] GPU inference failed, falling back to CPU', err)
        const failed = loaded
        loaded = await createPoseLandmarker('CPU')
        failed.landmarker.close()
        result = loaded.landmarker.detect(canvas)
      }

      const poses = result.landmarks.map((p) => toImageLandmarks(toLandmarks(p), region, w, h))
      const landmarks: PoseLandmark[] | null = tracked ? followAthlete(poses, tracked, timeMs, w, h) : chooseAthlete(poses, w, h)
      if (landmarks) tracked = bodyFrom(landmarks, timeMs, w, h) ?? tracked
      if (landmarks) framesWithPose++
      frames.push({ timeMs, landmarks })
      onProgress?.(i + 1, times.length)
    }

    if (framesWithPose === 0) {
      throw new AnalysisError(
        'No person was detected in this video. Make sure the athlete is fully visible, well lit, and not too small in the frame.',
      )
    }

    const kept = dropIsolatedPoses(frames)
    return {
      frames: kept,
      sampleIntervalMs: intervalMs,
      durationMs,
      videoWidth: w,
      videoHeight: h,
      framesWithPose: kept.filter((f) => f.landmarks).length,
    }
  } finally {
    loaded.landmarker.close()
    if (video) {
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
  }
}
