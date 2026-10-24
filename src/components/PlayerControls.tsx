import { useEffect, useState, type RefObject } from 'react'
import { formatTime } from '../lib/format'
import { PauseIcon, PlayIcon, StepBackIcon, StepForwardIcon } from './icons'

interface PlayerControlsProps {
  videoRef: RefObject<HTMLVideoElement | null>
  frameIndex: number
  frameCount: number
  onStep: (delta: -1 | 1) => void
  onTogglePlay: () => void
}

const RATES = [0.25, 0.5, 1] as const

/** Transport controls. Owns its own time state so the rest of the workspace doesn't re-render on every tick. */
export function PlayerControls({ videoRef, frameIndex, frameCount, onStep, onTogglePlay }: PlayerControlsProps) {
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState<number>(1)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let raf = 0
    const syncTime = () => setTime(video.currentTime)
    const loop = () => {
      syncTime()
      raf = requestAnimationFrame(loop)
    }
    const onPlay = () => {
      setPlaying(true)
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(loop)
    }
    const onPause = () => {
      setPlaying(false)
      cancelAnimationFrame(raf)
      syncTime()
    }
    const onMeta = () => setDuration(Number.isFinite(video.duration) ? video.duration : 0)
    const onRate = () => setRate(video.playbackRate)
    onMeta()
    syncTime()
    setPlaying(!video.paused)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)
    video.addEventListener('ended', onPause)
    video.addEventListener('seeked', syncTime)
    video.addEventListener('loadedmetadata', onMeta)
    video.addEventListener('durationchange', onMeta)
    video.addEventListener('ratechange', onRate)
    return () => {
      cancelAnimationFrame(raf)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      video.removeEventListener('ended', onPause)
      video.removeEventListener('seeked', syncTime)
      video.removeEventListener('loadedmetadata', onMeta)
      video.removeEventListener('durationchange', onMeta)
      video.removeEventListener('ratechange', onRate)
    }
  }, [videoRef])

  const seek = (seconds: number) => {
    const video = videoRef.current
    if (!video) return
    video.currentTime = seconds
    setTime(seconds)
  }

  const iconBtn =
    'flex h-9 w-9 items-center justify-center rounded-lg text-ink-100 transition-colors hover:bg-ink-700 disabled:text-ink-600 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-lime-accent'

  return (
    <div className="border-t border-ink-700 bg-ink-900 px-3 py-3 sm:px-4">
      <input
        type="range"
        className="scrubber"
        min={0}
        max={duration || 0}
        step={0.001}
        value={Math.min(time, duration || 0)}
        onChange={(e) => seek(Number(e.target.value))}
        aria-label="Video timeline"
        aria-valuetext={`${formatTime(time)} of ${formatTime(duration)}`}
      />
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button type="button" className={iconBtn} onClick={() => onStep(-1)} disabled={frameIndex <= 0} aria-label="Previous analyzed frame" title="Previous analyzed frame (←)">
            <StepBackIcon />
          </button>
          <button
            type="button"
            className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-indigo-400 via-violet-400 to-fuchsia-400 text-white shadow-lg shadow-violet-950/40 transition-[filter,transform] hover:scale-105 hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-accent"
            onClick={onTogglePlay}
            aria-label={playing ? 'Pause' : 'Play'}
            title={playing ? 'Pause (space)' : 'Play (space)'}
          >
            {playing ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button type="button" className={iconBtn} onClick={() => onStep(1)} disabled={frameIndex >= frameCount - 1} aria-label="Next analyzed frame" title="Next analyzed frame (→)">
            <StepForwardIcon />
          </button>
          <span className="ml-2 font-mono text-xs tabular-nums text-ink-300 sm:text-sm">
            {formatTime(time)} <span className="text-ink-600">/</span> {formatTime(duration)}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden font-mono text-xs tabular-nums text-ink-400 sm:inline">
            Frame {Math.max(0, frameIndex) + 1}/{frameCount}
          </span>
          <div className="flex rounded-lg border border-ink-700 p-0.5" role="group" aria-label="Playback speed">
            {RATES.map((r) => (
              <button
                key={r}
                type="button"
                aria-pressed={rate === r}
                onClick={() => {
                  if (videoRef.current) videoRef.current.playbackRate = r
                }}
                className={`rounded-md px-2 py-1 font-mono text-xs transition-colors ${rate === r ? 'bg-ink-700 text-ink-100' : 'text-ink-400 hover:text-ink-100'}`}
              >
                {r}×
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
