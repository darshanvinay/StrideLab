import { useEffect, useRef, type RefObject } from 'react'
import { containRect, drawPose } from '../pose/drawPose'
import { nearestFrameIndex } from '../lib/frames'
import type { AnalyzedFrame } from '../types'

interface PoseOverlayProps {
  videoRef: RefObject<HTMLVideoElement | null>
  frames: AnalyzedFrame[]
  sampleIntervalMs: number
  highlight: ReadonlySet<number>
  /** Called only when the nearest analyzed frame changes, not on every animation tick. */
  onFrameChange: (index: number) => void
}

type VideoWithRvfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

/**
 * Canvas layered exactly over the <video> element. Drawing happens in an
 * animation loop outside React so playback never triggers per-tick renders.
 * Landmarks are mapped into the letterboxed content rect of the video so the
 * skeleton stays aligned at any element size or aspect ratio.
 */
export function PoseOverlay({ videoRef, frames, sampleIntervalMs, highlight, onFrameChange }: PoseOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const onFrameChangeRef = useRef(onFrameChange)
  const highlightRef = useRef(highlight)
  const dirtyRef = useRef(true)

  useEffect(() => {
    onFrameChangeRef.current = onFrameChange
  }, [onFrameChange])

  useEffect(() => {
    highlightRef.current = highlight
    dirtyRef.current = true
  }, [highlight])

  useEffect(() => {
    const video = videoRef.current as VideoWithRvfc | null
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!video || !canvas || !ctx) return

    let boxW = 0
    let boxH = 0
    let dpr = window.devicePixelRatio || 1
    const resize = () => {
      boxW = video.clientWidth
      boxH = video.clientHeight
      dpr = window.devicePixelRatio || 1
      canvas.width = Math.max(1, Math.round(boxW * dpr))
      canvas.height = Math.max(1, Math.round(boxH * dpr))
      canvas.style.width = `${boxW}px`
      canvas.style.height = `${boxH}px`
      dirtyRef.current = true
    }
    const observer = new ResizeObserver(resize)
    observer.observe(video)
    resize()
    const onMeta = () => (dirtyRef.current = true)
    video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('seeked', onMeta)

    // During playback, requestVideoFrameCallback reports the media time of the
    // frame actually being composited, which is more precise than currentTime.
    let presentedMs: number | null = null
    let rvfcHandle = 0
    const onVideoFrame = (_now: number, meta: { mediaTime: number }) => {
      presentedMs = meta.mediaTime * 1000
      rvfcHandle = video.requestVideoFrameCallback!(onVideoFrame)
    }
    if (video.requestVideoFrameCallback) rvfcHandle = video.requestVideoFrameCallback(onVideoFrame)

    let lastIndex = -2
    let lastReported = -2
    let raf = 0
    const tick = () => {
      raf = requestAnimationFrame(tick)
      const timeMs = !video.paused && presentedMs !== null ? presentedMs : video.currentTime * 1000
      let index = nearestFrameIndex(frames, timeMs)
      // Don't show a skeleton from a distant sample (e.g. beyond the analyzed range).
      if (index >= 0 && Math.abs(frames[index].timeMs - timeMs) > sampleIntervalMs * 1.5) index = -1
      if (index !== lastIndex || dirtyRef.current) {
        lastIndex = index
        dirtyRef.current = false
        const rect = containRect(boxW, boxH, video.videoWidth, video.videoHeight)
        drawPose(ctx, index >= 0 ? frames[index].landmarks : null, rect, { dpr, highlight: highlightRef.current })
      }
      if (index >= 0 && index !== lastReported) {
        lastReported = index
        onFrameChangeRef.current(index)
      }
    }
    raf = requestAnimationFrame(tick)

    return () => {
      cancelAnimationFrame(raf)
      if (rvfcHandle && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(rvfcHandle)
      observer.disconnect()
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('seeked', onMeta)
    }
  }, [videoRef, frames, sampleIntervalMs])

  return <canvas ref={canvasRef} className="pointer-events-none absolute left-0 top-0" aria-hidden="true" />
}
