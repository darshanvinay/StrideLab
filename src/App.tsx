import { useCallback, useEffect, useRef, useState } from 'react'
import { AnalysisProgress } from './components/AnalysisProgress'
import { AnalysisWorkspace } from './components/AnalysisWorkspace'
import { EventSelector } from './components/EventSelector'
import { HomePage } from './components/HomePage'
import { HowItWorksPage } from './components/HowItWorksPage'
import { CheckIcon, InfoIcon } from './components/icons'
import { SiteChrome, type SitePath } from './components/SiteChrome'
import { Button, Panel, StepLabel } from './components/ui'
import { VideoUploader } from './components/VideoUploader'
import { getSportEvent } from './events'
import { validateVideoFile } from './lib/validateVideo'
import { analyzeVideo } from './pose/processVideo'
import type { AnalysisResult, ProcessingState, SportEventId } from './types'

interface SelectedVideo {
  file: File
  url: string
}

const SAMPLING_OPTIONS = [
  { fps: 15, label: 'Standard', hint: '15 fps · faster' },
  { fps: 30, label: 'Detailed', hint: '30 fps · ~2× slower' },
] as const

function AnalyzeApp() {
  const [eventId, setEventId] = useState<SportEventId>('100m')
  const [video, setVideo] = useState<SelectedVideo | null>(null)
  const [uploadError, setUploadError] = useState<string | null>(null)
  const [sampleFps, setSampleFps] = useState<number>(15)
  const [processing, setProcessing] = useState<ProcessingState>({ status: 'idle' })
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const videoRef = useRef<SelectedVideo | null>(null)

  const event = getSportEvent(eventId)

  // Release the object URL and stop any analysis when the app unmounts.
  useEffect(() => {
    return () => {
      abortRef.current?.abort()
      if (videoRef.current) URL.revokeObjectURL(videoRef.current.url)
    }
  }, [])

  const replaceVideo = useCallback((next: SelectedVideo | null) => {
    abortRef.current?.abort()
    if (videoRef.current) URL.revokeObjectURL(videoRef.current.url)
    videoRef.current = next
    setVideo(next)
    setAnalysis(null)
    setProcessing({ status: 'idle' })
  }, [])

  const onSelectFile = (file: File) => {
    const error = validateVideoFile(file)
    if (error) {
      setUploadError(error)
      return
    }
    setUploadError(null)
    replaceVideo({ file, url: URL.createObjectURL(file) })
  }

  const onRemove = () => {
    setUploadError(null)
    replaceVideo(null)
  }

  const runAnalysis = async () => {
    if (!video) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    setAnalysis(null)
    setProcessing({ status: 'loading-model' })
    try {
      const result = await analyzeVideo(video.url, {
        sampleFps,
        signal: controller.signal,
        onProgress: (processed, total) => {
          if (!controller.signal.aborted) setProcessing({ status: 'processing', processed, total })
        },
      })
      if (controller.signal.aborted) return
      setAnalysis(result)
      setProcessing({ status: 'done' })
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (controller.signal.aborted) return
      console.error('[StrideLab] Analysis failed', err)
      setProcessing({ status: 'error', message: err instanceof Error ? err.message : 'An unexpected error occurred during analysis.' })
    }
  }

  const cancelAnalysis = () => {
    abortRef.current?.abort()
    setProcessing({ status: 'cancelled' })
  }

  const isRunning = processing.status === 'loading-model' || processing.status === 'processing'
  return (
    <main className="min-h-[calc(100vh-4rem)] px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {analysis && video ? (
        <AnalysisWorkspace url={video.url} videoFile={video.file} fileName={video.file.name} analysis={analysis} event={event} onNewVideo={() => replaceVideo(null)} />
      ) : (isRunning || processing.status === 'error') && video ? (
        <div className="mx-auto max-w-3xl pt-8 lg:pt-16">
          <WorkflowHeader active={2} />
          <AnalysisProgress
            state={processing}
            fileName={video.file.name}
            sampleFps={sampleFps}
            onCancel={cancelAnalysis}
            onRetry={runAnalysis}
            onBack={() => setProcessing({ status: 'idle' })}
          />
        </div>
      ) : (
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div><p className="section-kicker">Analysis workspace</p><h1 className="mt-3 text-3xl font-semibold tracking-[-.035em] text-white sm:text-4xl">Turn your sprint video into evidence.</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-ink-300">Upload a short side-view clip to map body landmarks, inspect supported measurements, and generate a careful coaching report. Processing stays in your browser.</p></div>
            <WorkflowHeader active={video ? 2 : 1} compact />
          </div>

          {processing.status === 'cancelled' && (
            <div className="mb-5 flex items-center gap-2 rounded-xl border border-ink-700 bg-ink-850 px-4 py-3 text-sm text-ink-300" role="status">
              <InfoIcon width={16} height={16} className="text-ink-400" />
              Analysis cancelled. Your video is still selected — you can analyze it again or choose another.
            </div>
          )}

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(340px,.75fr)]">
            <div className="space-y-5">
              <Panel className="overflow-hidden">
                <StepLabel step={1}>Select event</StepLabel>
                <EventSelector value={eventId} onChange={setEventId} />
              </Panel>
              <Panel className="sticky top-24">
                <StepLabel step={2}>Upload video</StepLabel>
                <VideoUploader
                  file={video?.file ?? null}
                  url={video?.url ?? null}
                  error={uploadError}
                  onSelect={onSelectFile}
                  onRemove={onRemove}
                  onPreviewError={setUploadError}
                />
              </Panel>
            </div>

            <div className="space-y-5">
              <Panel>
                <StepLabel step={3}>Analyze</StepLabel>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-400">Event</dt>
                    <dd className="font-medium text-ink-100">{event.name}</dd>
                  </div>
                  <div className="flex justify-between gap-3">
                    <dt className="text-ink-400">Video</dt>
                    <dd className={`truncate ${video ? 'text-ink-100' : 'text-ink-400'}`}>{video ? video.file.name : 'None selected'}</dd>
                  </div>
                </dl>

                <fieldset className="mt-4">
                  <legend className="mb-2 text-xs text-ink-400">Frame sampling</legend>
                  <div className="grid grid-cols-2 gap-2">
                    {SAMPLING_OPTIONS.map((opt) => (
                      <label
                        key={opt.fps}
                        className={`cursor-pointer rounded-lg border px-3 py-2 text-sm transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lime-accent ${
                          sampleFps === opt.fps ? 'border-lime-accent/50 bg-lime-accent/5' : 'border-ink-700 hover:border-ink-600'
                        }`}
                      >
                        <input
                          type="radio"
                          name="sampling"
                          className="sr-only"
                          checked={sampleFps === opt.fps}
                          onChange={() => setSampleFps(opt.fps)}
                        />
                        <span className="block font-medium text-ink-100">{opt.label}</span>
                        <span className="block text-xs text-ink-400">{opt.hint}</span>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-ink-400">
                    Frames are sampled at exact timestamps. Higher rates capture brief positions (e.g. touchdown) but take longer.
                  </p>
                </fieldset>

                <Button
                  variant="primary"
                  className="mt-5 w-full py-2.5"
                  disabled={!video || !!uploadError}
                  onClick={runAnalysis}
                  title={!video ? 'Select a video first' : undefined}
                >
                  Analyze video
                </Button>
                {!video && <p className="mt-2 text-center text-xs text-ink-400">Add a video to enable analysis.</p>}
              </Panel>

              <Panel title="Filming tips">
                <ul className="space-y-2 text-sm text-ink-300">
                  {event.filmingTips.map((tip) => (
                    <li key={tip} className="flex gap-2">
                      <CheckIcon width={16} height={16} className="mt-0.5 shrink-0 text-lime-accent" />
                      {tip}
                    </li>
                  ))}
                </ul>
              </Panel>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}

function WorkflowHeader({ active, compact = false }: { active: 1 | 2 | 3; compact?: boolean }) {
  const steps = ['Upload', 'Process', 'Review']
  return <ol aria-label="Analysis progress" className={`flex items-center ${compact ? 'justify-start lg:justify-end' : 'mx-auto mb-8 max-w-xl justify-center'}`}>{steps.map((label,index)=>{const n=(index+1) as 1|2|3;const done=n<active;const current=n===active;return <li key={label} className="flex items-center"><span className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${current?'border-violet-300/30 bg-violet-400/10 text-violet-100':done?'border-fuchsia-300/15 bg-fuchsia-400/5 text-fuchsia-200':'border-white/8 text-ink-400'}`}><span className="font-mono">{done?'✓':n}</span>{label}</span>{index<steps.length-1&&<span className="h-px w-3 bg-white/10 sm:w-6" />}</li>})}</ol>
}

function currentPath(): SitePath {
  if (window.location.pathname === '/how-it-works') return '/how-it-works'
  if (window.location.pathname === '/analyze') return '/analyze'
  return '/'
}

export default function App() {
  const [path, setPath] = useState<SitePath>(currentPath)

  useEffect(() => {
    const onPopState = () => setPath(currentPath())
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const navigate = (next: SitePath) => {
    if (window.location.pathname !== next) window.history.pushState({}, '', next)
    setPath(next)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <SiteChrome path={path} navigate={navigate}>
      {path === '/' ? <HomePage navigate={navigate} /> : path === '/how-it-works' ? <HowItWorksPage navigate={navigate} /> : <AnalyzeApp />}
    </SiteChrome>
  )
}
