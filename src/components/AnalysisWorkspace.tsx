import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { summarizeAnalysis } from '../analysis/summarizeAnalysis'
import type { SportEvent } from '../events'
import { nearestFrameIndex } from '../lib/frames'
import { groupsForEvent, type MetricGroupId } from '../metrics/groups'
import { computeAllMeasurements, MEASUREMENT_DEFS } from '../metrics/measurements'
import type { AnalysisResult } from '../types'
import { LandmarkConfidence } from './LandmarkConfidence'
import { MetricsPanel } from './MetricsPanel'
import { MovementTimeline } from './MovementTimeline'
import { PerformanceSnapshot } from './PerformanceSnapshot'
import { RefreshIcon } from './icons'
import { Button } from './ui'
import { VideoPlayer } from './VideoPlayer'
import { DatasetAnnotationPanel } from './DatasetAnnotationPanel'

// The AI coach (prompting, schema validation) is loaded on demand to keep the initial bundle small.
const CoachReportPanel = lazy(() => import('./coach/CoachReportPanel').then((m) => ({ default: m.CoachReportPanel })))

interface AnalysisWorkspaceProps {
  url: string
  videoFile: File
  fileName: string
  analysis: AnalysisResult
  event: SportEvent
  onNewVideo: () => void
}

function isTypingTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

export function AnalysisWorkspace({ url, videoFile, fileName, analysis, event, onNewVideo }: AnalysisWorkspaceProps) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const playerRef = useRef<HTMLDivElement>(null)
  const [frameIndex, setFrameIndex] = useState(0)
  const frameIndexRef = useRef(0)
  const groups = useMemo(() => groupsForEvent(event.measurements), [event])
  const [selectedGroup, setSelectedGroup] = useState<MetricGroupId>(groups[0]?.id ?? 'knee')
  const [showOverlay, setShowOverlay] = useState(true)

  const { frames } = analysis
  const allMeasurements = useMemo(
    () => computeAllMeasurements(frames, analysis.videoWidth, analysis.videoHeight),
    [frames, analysis.videoWidth, analysis.videoHeight],
  )

  const summary = useMemo(() => summarizeAnalysis(analysis, allMeasurements, event), [analysis, allMeasurements, event])

  const highlight = useMemo(() => {
    const group = groups.find((g) => g.id === selectedGroup)
    return new Set(group?.series.flatMap((id) => MEASUREMENT_DEFS[id].landmarks) ?? [])
  }, [groups, selectedGroup])

  const onFrameChange = useCallback((index: number) => {
    frameIndexRef.current = index
    setFrameIndex(index)
  }, [])

  const seekToFrame = useCallback(
    (index: number) => {
      const video = videoRef.current
      const frame = frames[index]
      if (!video || !frame) return
      video.pause()
      // Seeking to the exact sampled timestamp shows the same video frame the pose was detected on.
      video.currentTime = frame.timeMs / 1000
      onFrameChange(index)
    },
    [frames, onFrameChange],
  )

  /** Seeks to the analyzed frame nearest a timestamp (used by AI report evidence links). */
  const seekToTime = useCallback(
    (timeS: number) => {
      seekToFrame(nearestFrameIndex(frames, timeS * 1000))
      playerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    },
    [frames, seekToFrame],
  )

  const step = useCallback(
    (delta: -1 | 1) => {
      const next = Math.min(frames.length - 1, Math.max(0, frameIndexRef.current + delta))
      seekToFrame(next)
    },
    [frames.length, seekToFrame],
  )

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      if (video.ended) video.currentTime = 0
      video.play().catch(() => {})
    } else {
      video.pause()
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        step(e.key === 'ArrowLeft' ? -1 : 1)
      } else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        togglePlay()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [step, togglePlay])

  const current = frames[frameIndex]
  const detectionRate = Math.round((analysis.framesWithPose / frames.length) * 100)
  const effectiveFps = 1000 / analysis.sampleIntervalMs

  return (
    <div className="mx-auto max-w-[1500px]">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-white/8 bg-white/[.025] px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-[.16em] text-fuchsia-300">{event.name} · Analysis complete</p>
          <h1 className="mt-1 truncate text-xl font-semibold tracking-tight text-white sm:text-2xl" title={fileName}>
            {fileName}
          </h1>
          <p className="mt-1 font-mono text-xs text-ink-400">
            {frames.length} frames sampled at ~{effectiveFps.toFixed(effectiveFps % 1 === 0 ? 0 : 1)} fps · person detected in{' '}
            <span className={detectionRate < 60 ? 'text-amber-300' : 'text-ink-300'}>{detectionRate}%</span> · {analysis.videoWidth}×
            {analysis.videoHeight}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-ink-700 px-3 py-2 text-sm text-ink-300">
            <input type="checkbox" checked={showOverlay} onChange={(e) => setShowOverlay(e.target.checked)} className="accent-lime-accent" />
            Skeleton
          </label>
          <Button variant="secondary" onClick={onNewVideo}>
            <RefreshIcon width={16} height={16} /> Analyze another video
          </Button>
        </div>
      </div>

      {detectionRate < 60 && (
        <div className="mb-4 rounded-xl border border-amber-400/20 bg-amber-400/5 px-4 py-3 text-sm text-amber-200">
          A person was only detected in {detectionRate}% of sampled frames. Measurements may be sparse — a closer, side-on, well-lit clip will give
          better results.
        </div>
      )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(360px,2fr)]">
        <div className="min-w-0 space-y-5">
          <div ref={playerRef}>
            <VideoPlayer
              url={url}
              videoRef={videoRef}
              analysis={analysis}
              frameIndex={frameIndex}
              highlight={highlight}
              showOverlay={showOverlay}
              onFrameChange={onFrameChange}
              onStep={step}
              onTogglePlay={togglePlay}
            />
          </div>
          <MovementTimeline
            frames={frames}
            measurements={allMeasurements}
            durationMs={analysis.durationMs}
            groups={groups}
            selectedGroup={selectedGroup}
            onSelectGroup={setSelectedGroup}
            currentIndex={frameIndex}
            onSeekToFrame={seekToFrame}
          />
        </div>
        <aside className="space-y-5 xl:sticky xl:top-24 xl:self-start">
          <PerformanceSnapshot summary={summary} />
          <MetricsPanel
            groups={groups}
            measurements={allMeasurements[frameIndex]}
            hasPose={!!current?.landmarks}
            timeMs={current?.timeMs ?? 0}
            selectedGroup={selectedGroup}
            onSelectGroup={setSelectedGroup}
          />
          <LandmarkConfidence landmarks={current?.landmarks ?? null} />
        </aside>
      </div>
      <div className="mt-5">
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl border border-ink-700 bg-ink-850" aria-label="Loading AI coach" />}>
          <CoachReportPanel analysis={analysis} measurements={allMeasurements} summary={summary} videoFile={videoFile} onSeek={seekToTime} />
        </Suspense>
      </div>
      <div className="mt-5">
        <DatasetAnnotationPanel
          analysis={analysis}
          measurements={allMeasurements}
          summary={summary}
          currentFrameIndex={frameIndex}
          eventName={event.name}
          fileName={fileName}
          onSeekFrame={seekToFrame}
        />
      </div>
      <p className="mt-6 text-center text-xs text-ink-400">
        Shortcuts: <kbd className="font-mono text-ink-300">Space</kbd> play/pause · <kbd className="font-mono text-ink-300">← →</kbd> step between
        analyzed frames
      </p>
    </div>
  )
}
