import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import type { AnalysisSummary } from '../../analysis/types'
import { generateCoachAnswer, type ConversationTurn } from '../../ai/coachChat'
import { generateCoachReport } from '../../ai/coachReport'
import { buildCoachMessages, MAX_NOTES_LENGTH, RACE_PHASES, type CoachContext } from '../../ai/prompt'
import { getCoachProvider } from '../../ai/providers'
import { geminiVideoIssue } from '../../ai/providers/gemini'
import { ProviderError, type ProviderStatus } from '../../ai/types'
import { ReportFormatError, type ValidatedReport } from '../../ai/validateReport'
import { analyzeCoaching } from '../../coaching/analyzeCoaching'
import type { ContextPhase } from '../../coaching/types'
import type { AnalysisResult, FrameMeasurements } from '../../types'
import { AlertIcon, InfoIcon, RefreshIcon, ShieldIcon, SpinnerIcon, XIcon } from '../icons'
import { Button, Panel } from '../ui'
import { CoachReportView } from './CoachReportView'
import { OllamaSetupHelp } from './OllamaSetupHelp'

type AiState =
  | { s: 'idle'; note?: string }
  | { s: 'generating'; tokens: number; attempt: number; startedAt: number }
  | { s: 'error'; message: string }
  | { s: 'done'; report: ValidatedReport; seconds: number; context: CoachContext }

interface ChatEntry extends ConversationTurn {
  id: number
  citations?: string[]
  /** Sentences the fact check removed from this answer. */
  removedCount?: number
  limitations?: string[]
}

const SUGGESTED_QUESTIONS = [
  'What should I work on first, and why?',
  'How do I do this drill well?',
  'What should I record differently next time?',
]

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(id)
  }, [])
  return <>{Math.max(0, Math.floor((now - since) / 1000))} s</>
}

function errorMessage(err: unknown, model: string, providerId: string): string {
  if (err instanceof ProviderError) {
    if (providerId !== 'ollama') return err.kind === 'truncated' ? `${err.message} Please try again.` : err.message
    switch (err.kind) {
      case 'unreachable':
        return 'Lost the connection to Ollama. Make sure it is still running and try again.'
      case 'model-missing':
        return `Ollama could not find the model “${model}”. Run \`ollama pull ${model}\` and try again.`
      case 'truncated':
        return `${err.message} Try generating again.`
      default:
        return `Ollama returned an error: ${err.message}`
    }
  }
  if (err instanceof ReportFormatError) return `${err.message} Please try generating it again.`
  return err instanceof Error ? err.message : 'Something went wrong while generating the report.'
}

interface CoachReportPanelProps {
  analysis: AnalysisResult
  measurements: FrameMeasurements[]
  summary: AnalysisSummary
  videoFile: File
  onSeek: (timeS: number) => void
}

export function CoachReportPanel({ analysis, measurements, summary, videoFile, onSeek }: CoachReportPanelProps) {
  const provider = getCoachProvider()
  const [status, setStatus] = useState<ProviderStatus | null>(null)
  const [checking, setChecking] = useState(false)
  const [ai, setAi] = useState<AiState>({ s: 'idle' })
  const [racePhase, setRacePhase] = useState<ContextPhase>('unsure')
  const [notes, setNotes] = useState('')
  const [chat, setChat] = useState<ChatEntry[]>([])
  const [question, setQuestion] = useState('')
  const [chatBusy, setChatBusy] = useState(false)
  const [chatError, setChatError] = useState<string | null>(null)
  const [chatTokens, setChatTokens] = useState(0)
  const [cloudVideoConsent, setCloudVideoConsent] = useState(false)
  const reportAbortRef = useRef<AbortController | null>(null)
  const chatAbortRef = useRef<AbortController | null>(null)
  const autoRequestedRef = useRef(false)
  const chatIdRef = useRef(0)

  // Deterministic coaching analysis; recomputed when the athlete changes the race phase.
  const coaching = useMemo(() => analyzeCoaching(analysis, measurements, racePhase), [analysis, measurements, racePhase])
  const context = useMemo<CoachContext>(() => ({ racePhase, notes }), [racePhase, notes])
  const canExplain = coaching.observations.length > 0
  const needsVideoConsent = provider?.acceptsVideo === true
  const videoIssue = needsVideoConsent ? geminiVideoIssue(videoFile) : null

  const check = useCallback(async () => {
    if (!provider) return null
    setChecking(true)
    try {
      const result = await provider.checkStatus()
      setStatus(result)
      return result
    } finally {
      setChecking(false)
    }
  }, [provider])

  // Initial availability check; `status === null` means it is still pending.
  useEffect(() => {
    if (!provider) return
    const controller = new AbortController()
    provider
      .checkStatus(controller.signal)
      .then((result) => {
        setStatus(result)
        // Setup details help whoever runs the server, not the athlete.
        if ('detail' in result && result.state !== 'ready' && result.detail) console.info(`[StrideLab] AI coach: ${result.detail}`)
      })
      .catch(() => {})
    return () => {
      controller.abort()
      reportAbortRef.current?.abort()
      chatAbortRef.current?.abort()
    }
  }, [provider])

  const generate = useCallback(async () => {
    if (!provider) return
    if (provider.acceptsVideo && (!cloudVideoConsent || videoIssue !== null)) return
    const current = await check()
    if (current?.state !== 'ready') return
    reportAbortRef.current?.abort()
    const controller = new AbortController()
    reportAbortRef.current = controller
    const startedAt = Date.now()
    const requestContext = context
    setAi({ s: 'generating', tokens: 0, attempt: 1, startedAt })
    try {
      const report = await generateCoachReport(provider, coaching, requestContext, {
        signal: controller.signal,
        video: provider.acceptsVideo ? { file: videoFile, durationS: analysis.durationMs / 1000 } : undefined,
        onProgress: (p) => setAi({ s: 'generating', tokens: p.tokens, attempt: p.attempt, startedAt }),
      })
      if (!controller.signal.aborted) setAi({ s: 'done', report, seconds: Math.round((Date.now() - startedAt) / 1000), context: requestContext })
    } catch (err) {
      if (controller.signal.aborted) return
      console.error('[StrideLab] Coach report failed', err)
      if (err instanceof ProviderError && (err.kind === 'unreachable' || err.kind === 'model-missing')) void check()
      setAi({ s: 'error', message: errorMessage(err, provider.model, provider.id) })
    }
  }, [check, coaching, context, provider, cloudVideoConsent, videoIssue, videoFile, analysis.durationMs])

  // A local model gets no video, so its first report starts by itself. Sending a clip always takes a button press.
  useEffect(() => {
    if (status?.state !== 'ready' || !canExplain || ai.s !== 'idle' || autoRequestedRef.current || needsVideoConsent) return
    autoRequestedRef.current = true
    void generate()
  }, [status?.state, canExplain, ai.s, generate, needsVideoConsent])

  const askCoach = async (text: string) => {
    const clean = text.trim()
    if (!provider || !clean || chatBusy || ai.s !== 'done' || (provider.acceptsVideo && !cloudVideoConsent)) return
    const current = await check()
    if (current?.state !== 'ready') return
    const userEntry: ChatEntry = { id: ++chatIdRef.current, role: 'user', content: clean }
    const history = chat.map(({ role, content }) => ({ role, content }))
    setChat((items) => [...items, userEntry])
    setQuestion('')
    setChatError(null)
    setChatTokens(0)
    setChatBusy(true)
    chatAbortRef.current?.abort()
    const controller = new AbortController()
    chatAbortRef.current = controller
    try {
      const answer = await generateCoachAnswer(provider, coaching, context, history, clean, {
        signal: controller.signal,
        video: provider.acceptsVideo ? { file: videoFile, durationS: analysis.durationMs / 1000 } : undefined,
        onProgress: ({ tokens }) => setChatTokens(tokens),
      })
      if (!controller.signal.aborted) {
        setChat((items) => [...items, { id: ++chatIdRef.current, role: 'assistant', content: answer.answer, citations: answer.citedObservationIds, limitations: answer.limitations, removedCount: answer.removed.length }])
      }
    } catch (err) {
      if (!controller.signal.aborted) setChatError(errorMessage(err, provider.model, provider.id))
    } finally {
      setChatBusy(false)
    }
  }

  const submitQuestion = (event: FormEvent) => {
    event.preventDefault()
    void askCoach(question)
  }

  const cancel = () => {
    reportAbortRef.current?.abort()
    setAi({ s: 'idle', note: 'AI explanation cancelled.' })
  }

  const busy = ai.s === 'generating'
  const ready = status?.state === 'ready'
  // An AI report written for a different race phase refers to different observations, so it is not shown.
  const stale = ai.s === 'done' && ai.context.racePhase !== racePhase
  const report = ai.s === 'done' && !stale ? ai.report : null
  const statusBadge = provider ? (
    <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-400">
      <span className={`h-2 w-2 rounded-full ${ready ? 'bg-lime-accent' : status === null || checking ? 'bg-ink-600' : 'bg-amber-400'}`} aria-hidden="true" />
      {provider.model} · {status === null || checking ? 'checking…' : ready ? 'ready' : 'not available'}
    </span>
  ) : null

  return (
    <Panel title="Your coaching report" action={statusBadge}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* Inputs: after the report when stacked, beside it on wide screens */}
        <div className="order-2 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs text-ink-400">What part of the race is in this clip?</span>
            <select
              value={racePhase}
              disabled={busy}
              onChange={(e) => setRacePhase(e.target.value as ContextPhase)}
              className="w-full rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-ink-100 focus-visible:outline-2 focus-visible:outline-lime-accent"
            >
              {RACE_PHASES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
            {coaching.assessability.staticStartVisible && (
              <span className="mt-1 block text-xs text-ink-400">A start is visible in the clip, so StrideLab treats it as acceleration.</span>
            )}
          </label>

          {provider ? (
            <>
              {needsVideoConsent && ready && (
                <div className="rounded-xl border border-violet-300/20 bg-violet-400/5 p-3 text-xs leading-5 text-ink-300">
                  <p className="font-medium text-violet-100">Gemini video review</p>
                  <p className="mt-1">If you agree, pressing the button below sends this clip, the findings and your notes through StrideLab’s server to Google Gemini. Each follow-up question sends the clip again. The video is not saved by StrideLab. Google’s free tier may use submitted content to improve its products.</p>
                  <label className="mt-2 flex cursor-pointer items-start gap-2"><input type="checkbox" checked={cloudVideoConsent} onChange={(event) => setCloudVideoConsent(event.target.checked)} className="mt-1 accent-violet-400" /><span>I agree to send this clip to Gemini for the explanation and chat.</span></label>
                  {videoIssue && <p className="mt-2 text-amber-300">{videoIssue}</p>}
                </div>
              )}
              <label className="block">
                <span className="mb-1.5 block text-xs text-ink-400">Notes for the coach (optional)</span>
                <textarea
                  value={notes}
                  disabled={busy}
                  maxLength={MAX_NOTES_LENGTH}
                  onChange={(e) => setNotes(e.target.value)}
                  rows={3}
                  placeholder="e.g. High-school sprinter, working on my start"
                  className="w-full resize-none rounded-lg border border-ink-600 bg-ink-800 px-3 py-2 text-sm text-ink-100 placeholder:text-ink-600 focus-visible:outline-2 focus-visible:outline-lime-accent"
                />
                <span className="block text-right font-mono text-[10px] text-ink-600">
                  {notes.length}/{MAX_NOTES_LENGTH}
                </span>
              </label>
              {busy ? (
                <Button variant="secondary" className="w-full" onClick={cancel}>
                  <XIcon width={16} height={16} /> Cancel
                </Button>
              ) : (
                <Button variant="primary" className="w-full py-2.5" onClick={generate} disabled={!canExplain || checking || (status !== null && !ready) || (needsVideoConsent && (!cloudVideoConsent || videoIssue !== null))}>
                  {report ? <RefreshIcon width={16} height={16} /> : null}
                  {report ? 'Regenerate AI explanation' : 'Explain with AI coach'}
                </Button>
              )}
              {!canExplain && (
                <p className="text-xs text-ink-400">No reliable measurements were available to explain. Follow the recording guidance and try another clip.</p>
              )}
              <p className="flex gap-2 text-xs leading-relaxed text-ink-400">
                <ShieldIcon width={14} height={14} className="mt-0.5 shrink-0 text-lime-accent" />
                StrideLab computes the measurements. {provider.id === 'ollama' ? 'The local model receives the findings only, and its text is checked against them.' : 'AI text is checked against them, and unsupported sentences are removed. The check can still miss mistakes.'}
              </p>
            </>
          ) : (
            <p className="flex gap-2 text-xs leading-relaxed text-ink-400">
              <InfoIcon width={14} height={14} className="mt-0.5 shrink-0" />
              AI explanations are not available here. Everything in this report is computed directly from your video.
            </p>
          )}
        </div>

        {/* Report */}
        <div className="order-1 min-w-0 space-y-4" aria-live="polite">
          {provider?.id === 'ollama' && status && status.state !== 'ready' && status.state !== 'disabled' && !busy && canExplain && (
            <OllamaSetupHelp status={status} onRetry={() => void check()} checking={checking} />
          )}
          {ai.s === 'generating' && (
            <div className="flex items-center gap-3 rounded-xl border border-ink-700 bg-ink-800/40 p-3.5 text-sm">
              <SpinnerIcon width={18} height={18} className="animate-spin text-lime-accent" />
              <div>
                <p className="text-ink-100">
                  {ai.tokens === 0 ? provider?.acceptsVideo ? 'Reviewing the clip and findings…' : 'Loading the model and reading the findings…' : 'Writing plain-language explanations…'}
                  {ai.attempt > 1 && ' (retrying after malformed output)'}
                </p>
                <p className="font-mono text-xs text-ink-400">
                  <Elapsed since={ai.startedAt} />{provider?.id === 'ollama' ? ` · ${ai.tokens} tokens · first run can take 10–60 s` : ' · video review can take a minute'}
                </p>
              </div>
            </div>
          )}
          {ai.s === 'error' && (
            <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-sm text-red-200">
              <AlertIcon width={18} height={18} className="mt-0.5 shrink-0 text-red-400" />
              <div>
                <p className="font-medium">Couldn’t generate the AI explanation</p>
                <p className="mt-1 text-red-200/90">{ai.message}</p>
                <p className="mt-1 text-xs text-ink-400">The computed findings below are unaffected.</p>
              </div>
            </div>
          )}
          {ai.s === 'idle' && ai.note && <p className="text-xs text-ink-400">{ai.note}</p>}
          {stale && <p className="text-xs text-amber-300">The race phase changed, so the previous AI explanation no longer applies. Regenerate to update it.</p>}

          <CoachReportView
            coaching={coaching}
            summary={summary}
            report={report}
            onSeek={onSeek}
            detailsExtra={
              provider && canExplain ? (
                <details>
                  <summary className="cursor-pointer text-ink-300 hover:text-ink-100">Data sent to the AI model</summary>
                  <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap rounded-lg border border-ink-700 bg-ink-950 p-3 font-mono text-[11px] text-ink-300">
                    {buildCoachMessages(coaching, context)[1].content}
                  </pre>
                </details>
              ) : null
            }
          />

          {provider?.id === 'gemini' && (status?.state === 'disabled' || status?.state === 'unreachable') && (
            <p className="text-xs text-ink-400">The AI coach is not available right now. Your report above does not need it.</p>
          )}

          {report && ai.s === 'done' && (
            <p className="border-t border-ink-700 pt-3 text-xs leading-relaxed text-ink-400">
              Findings, evidence, timestamps and confidence are computed by StrideLab. Headlines and explanations were written by {provider?.model} in{' '}
              {ai.seconds} s and checked against the measured data. Treat this as a starting point to discuss with a coach.
            </p>
          )}

          {ai.s === 'done' && !stale && (
            <section className="border-t border-ink-700 pt-5">
              <div className="flex items-center justify-between gap-3">
                <div><h3 className="text-sm font-semibold text-white">Ask a follow-up</h3><p className="mt-0.5 text-xs text-ink-400">Answers stay tied to this analysis session.</p></div>
                {chat.length > 0 && <button type="button" onClick={() => { setChat([]); setChatError(null) }} className="text-xs text-ink-400 hover:text-white">Clear chat</button>}
              </div>

              {chat.length === 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {SUGGESTED_QUESTIONS.map((suggestion) => <button key={suggestion} type="button" disabled={chatBusy} onClick={() => void askCoach(suggestion)} className="rounded-full border border-violet-300/15 bg-violet-400/[.055] px-3 py-1.5 text-left text-xs text-violet-100 transition-colors hover:border-violet-300/30 hover:bg-violet-400/10">{suggestion}</button>)}
                </div>
              )}

              {chat.length > 0 && <div className="mt-4 max-h-[520px] space-y-3 overflow-y-auto pr-1" aria-live="polite">{chat.map((entry) => (
                <article key={entry.id} className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 ${entry.role === 'user' ? 'ml-auto bg-gradient-to-r from-indigo-500 to-violet-500 text-white' : 'border border-white/8 bg-white/[.035] text-ink-200'}`}>
                  <p>{entry.content}</p>
                  {entry.citations && entry.citations.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{entry.citations.map((id) => { const o = coaching.observations.find((item) => item.id === id); return <button key={id} type="button" onClick={() => o && onSeek(o.keyTimesS[0] ?? o.interval.startS)} className="rounded-md border border-white/10 px-2 py-0.5 font-mono text-[10px] text-violet-200 hover:border-violet-300/30">{id}{o ? ` · ${o.title}` : ''}</button> })}</div>}
                  {entry.removedCount ? <p className="mt-2 text-xs text-ink-400">{entry.removedCount === 1 ? 'One sentence was' : `${entry.removedCount} sentences were`} removed because StrideLab’s measurements did not support {entry.removedCount === 1 ? 'it' : 'them'}.</p> : null}
                  {entry.limitations && entry.limitations.length > 0 && <p className="mt-2 text-xs text-ink-400">Limits: {entry.limitations.join(' ')}</p>}
                </article>
              ))}</div>}

              {chatBusy && <div className="mt-3 flex items-center gap-2 text-xs text-ink-400"><SpinnerIcon width={15} className="text-violet-300" /> Coach is answering… {chatTokens > 0 && <span className="font-mono">{chatTokens} tokens</span>}</div>}
              {chatError && <div role="alert" className="mt-3 rounded-xl border border-red-500/25 bg-red-500/8 px-3 py-2.5 text-sm text-red-200"><p>{chatError}</p><button type="button" onClick={() => void askCoach(chat.filter((entry) => entry.role === 'user').at(-1)?.content ?? question)} className="mt-1 text-xs font-medium underline underline-offset-2">Retry last question</button></div>}

              <form onSubmit={submitQuestion} className="mt-4 flex gap-2">
                <label className="sr-only" htmlFor="coach-question">Ask the sprint coach</label>
                <input id="coach-question" value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={600} disabled={chatBusy} placeholder="Ask about a finding, timestamp, drill, or limitation…" className="min-w-0 flex-1 rounded-xl border border-ink-600 bg-ink-900 px-3.5 py-2.5 text-sm text-white placeholder:text-ink-600 focus-visible:outline-2 focus-visible:outline-violet-400" />
                <Button variant="primary" disabled={!question.trim() || chatBusy} type="submit">Send</Button>
              </form>
              <p className="mt-2 flex gap-1.5 text-[11px] leading-5 text-ink-500"><ShieldIcon width={12} className="mt-1 shrink-0" /> {provider?.acceptsVideo ? 'Gemini receives this clip, structured observations, and this conversation.' : 'The local coach receives structured observations and this conversation, never the video.'}</p>
            </section>
          )}
        </div>
      </div>
    </Panel>
  )
}
