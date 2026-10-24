import { memo, type RefObject } from 'react'
import type { AnalysisResult } from '../types'
import { PlayerControls } from './PlayerControls'
import { PoseOverlay } from './PoseOverlay'

interface VideoPlayerProps {
  url: string
  videoRef: RefObject<HTMLVideoElement | null>
  analysis: AnalysisResult
  frameIndex: number
  highlight: ReadonlySet<number>
  showOverlay: boolean
  onFrameChange: (index: number) => void
  onStep: (delta: -1 | 1) => void
  onTogglePlay: () => void
}

export const VideoPlayer = memo(function VideoPlayer({
  url,
  videoRef,
  analysis,
  frameIndex,
  highlight,
  showOverlay,
  onFrameChange,
  onStep,
  onTogglePlay,
}: VideoPlayerProps) {
  return (
    <div className="overflow-hidden rounded-2xl border border-ink-700 bg-black">
      <div
        className="relative max-h-[68vh] w-full"
        style={{ aspectRatio: `${analysis.videoWidth} / ${analysis.videoHeight}` }}
      >
        <video
          ref={videoRef}
          src={url}
          playsInline
          muted
          preload="auto"
          onClick={onTogglePlay}
          className="absolute left-0 top-0 h-full w-full cursor-pointer object-contain"
        />
        <div className={showOverlay ? '' : 'hidden'}>
          <PoseOverlay
            videoRef={videoRef}
            frames={analysis.frames}
            sampleIntervalMs={analysis.sampleIntervalMs}
            highlight={highlight}
            onFrameChange={onFrameChange}
          />
        </div>
      </div>
      <PlayerControls
        videoRef={videoRef}
        frameIndex={frameIndex}
        frameCount={analysis.frames.length}
        onStep={onStep}
        onTogglePlay={onTogglePlay}
      />
    </div>
  )
})
