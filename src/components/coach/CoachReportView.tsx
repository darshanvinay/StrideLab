import type { ReactNode } from 'react'
import type { AnalysisSummary } from '../../analysis/types'
import type { ValidatedReport } from '../../ai/validateReport'
import type { CoachingAnalysis, CoachingObservation, Confidence } from '../../coaching/types'
import { AlertIcon, CheckIcon, InfoIcon, XIcon } from '../icons'
import { CoachingPlanCard } from './CoachingPlanCard'
import { TimeChip } from './TimeChip'

interface CoachReportViewProps {
  coaching: CoachingAnalysis
  summary: AnalysisSummary
  /** AI explanations, when generated. The report is complete without them. */
  report: ValidatedReport | null
  onSeek: (timeS: number) => void
  /** Extra content for the detailed section (e.g. data sent to the model). */
  detailsExtra?: ReactNode
}

const CONFIDENCE_STYLE: Record<Confidence, string> = {
  high: 'bg-lime-accent/10 text-lime-accent',
  medium: 'bg-ink-700 text-ink-100',
  low: 'bg-amber-400/10 text-amber-300',
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h3 className="mb-2.5 text-xs font-medium uppercase tracking-wider text-ink-400">{children}</h3>
}

function ObservationCard({
  o,
  report,
  onSeek,
  emphasis,
}: {
  o: CoachingObservation
  report: ValidatedReport | null
  onSeek: (t: number) => void
  emphasis?: boolean
}) {
  const ai = report?.explanations[o.id]
  return (
    <article className={`rounded-xl border p-4 ${emphasis ? 'border-lime-accent/40 bg-lime-accent/[0.03]' : 'border-ink-700 bg-ink-800/40'}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h4 className={`font-medium text-ink-100 ${emphasis ? 'text-base' : ''}`}>{ai?.headline ?? o.title}</h4>
        <div className="flex flex-wrap gap-1.5">
          {!o.interpretation.justified && (
            <span className="rounded bg-ink-700 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-300">Measured only</span>
          )}
          <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide ${CONFIDENCE_STYLE[o.confidence]}`}>{o.confidence} confidence</span>
        </div>
      </div>

      <p className="mt-2 text-sm leading-relaxed text-ink-100">{ai?.explanation ?? o.interpretation.text}</p>
      <p className="mt-2 text-sm leading-relaxed text-ink-400">
        <span className="text-ink-300">Why it matters: </span>
        {ai?.whyItMatters ?? o.whyItMatters}
      </p>

      <div className="mt-3 rounded-lg bg-ink-900 p-3">
        <p className="text-[11px] font-medium uppercase tracking-wider text-ink-400">Evidence (measured)</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-300">{o.measured}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] text-ink-400">
            {o.interval.startS.toFixed(2)}–{o.interval.endS.toFixed(2)} s
          </span>
          {o.keyTimesS.map((t) => (
            <TimeChip key={t} t={t} onSeek={onSeek} />
          ))}
        </div>
      </div>

      <details className="mt-2 text-xs text-ink-400">
        <summary className="cursor-pointer hover:text-ink-100">Interpretation, limitations & what would confirm it</summary>
        <div className="mt-2 space-y-2 pl-1">
          <p>
            <span className="text-ink-300">{o.interpretation.justified ? 'Rule-based interpretation: ' : 'Why no conclusion: '}</span>
            {o.interpretation.text}
          </p>
          {o.limitations.length > 0 && (
            <ul className="list-disc space-y-0.5 pl-4">
              {o.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
          {o.neededEvidence.length > 0 && (
            <p>
              <span className="text-ink-300">Would help confirm: </span>
              {o.neededEvidence.join(' ')}
            </p>
          )}
        </div>
      </details>
    </article>
  )
}

function NextStep({ coaching, report, onSeek }: { coaching: CoachingAnalysis; report: ValidatedReport | null; onSeek: (t: number) => void }) {
  // Defense in depth for stale reports generated before validation tightened.
  const ai = report?.nextStep && !/^(neededEvidence|interpretationJustified|whyItMatters|observationId)$/i.test(report.nextStep.focus) ? report.nextStep : null
  const target = ai ? coaching.observations.find((o) => o.id === ai.observationId) : coaching.observations.find((o) => o.actionable)
  // Deterministic fallback when no AI next step is available.
  const focus =
    ai?.focus ??
    (target
      ? `Review “${target.title.toLowerCase()}” at the highlighted moments, ideally with your coach.`
      : coaching.assessability.recordingAdvice[0] ?? coaching.observations[0]?.neededEvidence[0] ?? 'Record another clip following the filming tips.')
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-800/40 p-4">
      <p className="text-sm font-medium text-ink-100">{focus}</p>
      {ai?.cue && (
        <p className="mt-2 text-sm text-ink-300">
          <span className="text-lime-accent">Cue: </span>“{ai.cue}”
        </p>
      )}
      {ai?.drill && (
        <p className="mt-1 text-sm text-ink-300">
          <span className="text-lime-accent">Drill: </span>
          {ai.drill}
        </p>
      )}
      {target && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
          Based on: {target.title}
          {target.keyTimesS.slice(0, 2).map((t) => (
            <TimeChip key={t} t={t} onSeek={onSeek} />
          ))}
        </div>
      )}
    </div>
  )
}

function DetailedData({ coaching, summary, onSeek, extra }: { coaching: CoachingAnalysis; summary: AnalysisSummary; onSeek: (t: number) => void; extra?: ReactNode }) {
  const cell = 'px-2.5 py-1.5'
  return (
    <details className="rounded-xl border border-ink-700 p-3.5">
      <summary className="cursor-pointer text-sm text-ink-300 hover:text-ink-100">Detailed measurements and statistics</summary>
      <div className="mt-4 space-y-5 text-xs">
        {coaching.phases.length > 0 && (
          <div>
            <p className="mb-1.5 font-medium text-ink-300">Movement phases detected</p>
            <ul className="flex flex-wrap gap-2">
              {coaching.phases.map((p) => (
                <li key={p.kind} className="flex items-center gap-1.5 rounded-lg border border-ink-700 px-2 py-1 text-ink-300">
                  {p.label}
                  <TimeChip t={Math.round(p.startS * 100) / 100} onSeek={onSeek} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {coaching.steps.length > 0 && (
          <div>
            <p className="mb-1.5 font-medium text-ink-300">Steps, measured at the widest foot split</p>
            {!coaching.assessability.stepTrackingConsistent && (
              <p className="mb-2 text-amber-300">Step tracking was inconsistent in this clip, so these raw detections may include missed or mislabeled steps.</p>
            )}
            <div className="max-h-64 overflow-auto rounded-lg border border-ink-700">
              <table className="w-full font-mono tabular-nums">
                <thead className="sticky top-0 bg-ink-800 text-left text-ink-400">
                  <tr>
                    {['Step', 'Time', 'Front leg', 'Split (torso lengths)', 'Front knee', 'Back knee', 'Torso lean', 'Tracking'].map((h) => (
                      <th key={h} className={`${cell} font-normal`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="text-ink-300">
                  {coaching.steps.map((s) => (
                    <tr key={s.step} className="border-t border-ink-700/60">
                      <td className={cell}>{s.step}</td>
                      <td className={cell}>
                        <TimeChip t={Math.round(s.timeS * 100) / 100} onSeek={onSeek} />
                      </td>
                      <td className={cell}>{s.leadLeg}</td>
                      <td className={cell}>{s.split.toFixed(2)}</td>
                      <td className={cell}>{s.leadKnee !== null ? `${Math.round(s.leadKnee)}°` : '—'}</td>
                      <td className={cell}>{s.rearKnee !== null ? `${Math.round(s.rearKnee)}°` : '—'}</td>
                      <td className={cell}>{s.torsoLean !== null ? `${Math.round(s.torsoLean)}°` : '—'}</td>
                      <td className={cell}>{s.reliable ? 'reliable' : 'low confidence'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        <div>
          <p className="mb-1.5 font-medium text-ink-300">Whole-clip angle statistics (reliable frames only)</p>
          <p className="mb-2 text-ink-400">Reference only: whole-clip values mix different parts of the stride, so they aren’t used for coaching conclusions.</p>
          <div className="overflow-auto rounded-lg border border-ink-700">
            <table className="w-full font-mono tabular-nums">
              <thead className="bg-ink-800 text-left text-ink-400">
                <tr>
                  {['Measurement', 'Reliable frames', 'Min', 'Max', 'Median'].map((h) => (
                    <th key={h} className={`${cell} font-normal`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-ink-300">
                {summary.metrics.map((m) => (
                  <tr key={m.id} className="border-t border-ink-700/60">
                    <td className={`${cell} font-sans`}>{m.label}</td>
                    <td className={cell}>{m.reliableFrames}</td>
                    {m.sufficient && m.min && m.max ? (
                      <>
                        <td className={cell}>
                          {m.min.value}° <TimeChip t={m.min.timeS} onSeek={onSeek} />
                        </td>
                        <td className={cell}>
                          {m.max.value}° <TimeChip t={m.max.timeS} onSeek={onSeek} />
                        </td>
                        <td className={cell}>{m.median}°</td>
                      </>
                    ) : (
                      <td className={`${cell} font-sans text-ink-400`} colSpan={3}>
                        Insufficient reliable data
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        {extra}
      </div>
    </details>
  )
}

export function CoachReportView({ coaching, summary, report, onSeek, detailsExtra }: CoachReportViewProps) {
  const a = coaching.assessability
  const supported = coaching.observations.filter((o) => o.interpretation.justified)
  const measuredOnly = coaching.observations.filter((o) => !o.interpretation.justified)
  const [strongest, ...otherSupported] = supported
  const limitations = [...new Set([...a.cannotAssess, ...coaching.observations.flatMap((o) => o.limitations), ...(report?.limitations ?? [])])]

  const measurements = (
    <div className="space-y-7">
      {/* 1. What the video allows us to assess */}
      <section>
        <SectionTitle>What this video lets StrideLab assess</SectionTitle>
        {report?.assessmentSummary && <p className="mb-3 text-[15px] leading-relaxed text-ink-100">{report.assessmentSummary}</p>}
        <ul className="grid gap-1.5 text-sm sm:grid-cols-2">
          {a.canAssess.map((t) => (
            <li key={t} className="flex gap-2 text-ink-300">
              <CheckIcon width={15} height={15} className="mt-0.5 shrink-0 text-lime-accent" />
              {t}
            </li>
          ))}
          {a.cannotAssess.map((t) => (
            <li key={t} className="flex gap-2 text-ink-400">
              <XIcon width={15} height={15} className="mt-0.5 shrink-0 text-ink-600" />
              {t}
            </li>
          ))}
        </ul>
      </section>

      {/* 2–3. Findings */}
      {strongest ? (
        <section>
          <SectionTitle>{coaching.plan ? 'Clearest measurement' : 'Strongest supported observation'}</SectionTitle>
          <ObservationCard o={strongest} report={report} onSeek={onSeek} emphasis />
        </section>
      ) : coaching.plan ? null : (
        <section role="status" className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4">
          <div className="flex gap-2.5">
            <AlertIcon width={18} height={18} className="mt-0.5 shrink-0 text-amber-300" />
            <div>
              <p className="font-medium text-amber-100">Measurements available, but no coaching conclusion yet</p>
              <p className="mt-1 text-sm text-ink-300">
                StrideLab measured what it could below. The AI coach can explain those measurements and their limits, but the evidence does not support a
                technique recommendation. Here is what would make the next clip more conclusive:
              </p>
              {a.recordingAdvice.length > 0 && (
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-300">
                  {a.recordingAdvice.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}

      {(otherSupported.length > 0 || measuredOnly.length > 0) && (
        <section>
          <SectionTitle>{otherSupported.length > 0 ? 'Other findings' : 'What was measured'}</SectionTitle>
          <div className="space-y-3">
            {[...otherSupported, ...measuredOnly].map((o) => (
              <ObservationCard key={o.id} o={o} report={report} onSeek={onSeek} />
            ))}
          </div>
        </section>
      )}

      {/* 5. Next step: the coaching plan already is one */}
      {!coaching.plan && (
        <section>
          <SectionTitle>One practical next step</SectionTitle>
          <NextStep coaching={coaching} report={report} onSeek={onSeek} />
        </section>
      )}

      {/* 6. Limitations */}
      <section>
        <SectionTitle>Limitations and uncertainty</SectionTitle>
        <ul className="space-y-1.5 text-sm text-ink-400">
          {limitations.map((l) => (
            <li key={l} className="flex gap-2">
              <InfoIcon width={14} height={14} className="mt-0.5 shrink-0 text-ink-600" />
              {l}
            </li>
          ))}
          <li className="flex gap-2">
            <InfoIcon width={14} height={14} className="mt-0.5 shrink-0 text-ink-600" />
            All angles are 2D estimates from a single camera, not laboratory measurements.
          </li>
        </ul>
        {report && report.removed.length > 0 && (
          <details className="mt-3 rounded-lg border border-ink-700 p-3 text-xs">
            <summary className="cursor-pointer text-ink-300">
              {report.removed.length} AI-written item{report.removed.length === 1 ? ' was' : 's were'} removed because the data didn’t support{' '}
              {report.removed.length === 1 ? 'it' : 'them'}
            </summary>
            <ul className="mt-2 space-y-1 pl-4 text-ink-400">
              {report.removed.map((r, i) => (
                <li key={i}>
                  <span className="text-ink-300">
                    {r.section}: “{r.title}”
                  </span>{' '}
                  — {r.reason}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <DetailedData coaching={coaching} summary={summary} onSeek={onSeek} extra={detailsExtra} />
    </div>
  )
  if (!coaching.plan) return measurements
  // With a plan, the athlete gets the advice first; the evidence behind it is one click away.
  return (
    <div className="space-y-6">
      <CoachingPlanCard plan={coaching.plan} onSeek={onSeek} />
      <details className="rounded-xl border border-ink-700 p-4" open={report !== null}>
        <summary className="cursor-pointer text-sm text-ink-100">All measurements, confidence and limits</summary>
        <div className="mt-5">{measurements}</div>
      </details>
    </div>
  )
}
