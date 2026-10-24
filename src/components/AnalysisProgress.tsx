import type { ProcessingState } from '../types'
import { AlertIcon, RefreshIcon, SpinnerIcon, XIcon } from './icons'
import { Button, Panel } from './ui'

interface AnalysisProgressProps {
  state: ProcessingState
  fileName: string
  sampleFps: number
  onCancel: () => void
  onRetry: () => void
  onBack: () => void
}

export function AnalysisProgress({ state, fileName, sampleFps, onCancel, onRetry, onBack }: AnalysisProgressProps) {
  if (state.status === 'error') {
    return (
      <Panel className="mx-auto max-w-xl">
        <div role="alert" className="flex flex-col items-center py-6 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
            <AlertIcon width={22} height={22} />
          </span>
          <h2 className="mt-4 text-lg font-semibold">Analysis failed</h2>
          <p className="mt-2 max-w-md whitespace-pre-line text-sm text-ink-300">{state.message}</p>
          <div className="mt-6 flex gap-3">
            <Button variant="secondary" onClick={onBack}>
              Choose another video
            </Button>
            <Button variant="primary" onClick={onRetry}>
              <RefreshIcon width={16} height={16} /> Try again
            </Button>
          </div>
        </div>
      </Panel>
    )
  }

  const loadingModel = state.status === 'loading-model'
  const processed = state.status === 'processing' ? state.processed : 0
  const total = state.status === 'processing' ? state.total : 0
  const percent = total > 0 ? Math.round((processed / total) * 100) : 0

  return (
    <Panel className="mx-auto max-w-xl">
      <div className="flex flex-col items-center py-6 text-center" aria-live="polite">
        <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-lime-accent/10 text-lime-accent">
          <SpinnerIcon width={22} height={22} />
        </span>
        <h2 className="mt-4 text-lg font-semibold">{loadingModel ? 'Loading pose model…' : 'Detecting body landmarks…'}</h2>
        <p className="mt-1 max-w-sm truncate text-sm text-ink-400" title={fileName}>
          {fileName}
        </p>

        <div className="mt-6 w-full">
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-ink-700"
            role="progressbar"
            aria-label="Analysis progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={loadingModel ? undefined : percent}
          >
            {loadingModel ? (
              <div className="h-full w-1/3 animate-pulse rounded-full bg-lime-accent/60" />
            ) : (
              <div className="h-full rounded-full bg-lime-accent transition-[width] duration-150" style={{ width: `${percent}%` }} />
            )}
          </div>
          <div className="mt-2 flex justify-between font-mono text-xs text-ink-400">
            <span>{loadingModel ? 'Downloading & initializing MediaPipe (first run only)' : `Frame ${processed} / ${total}`}</span>
            {!loadingModel && <span>{percent}%</span>}
          </div>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-ink-400">
          Sampling ~{sampleFps} frames per second of video. Processing runs entirely on this device — keep this tab open.
        </p>
        <Button variant="secondary" className="mt-5" onClick={onCancel}>
          <XIcon width={16} height={16} /> Cancel
        </Button>
      </div>
    </Panel>
  )
}
