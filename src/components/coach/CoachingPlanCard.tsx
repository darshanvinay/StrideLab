import type { ReactNode } from 'react'
import type { CoachingPlan } from '../../coaching/types'
import { CheckIcon, InfoIcon } from '../icons'
import { TimeChip } from './TimeChip'

const KIND_LABEL: Record<CoachingPlan['kind'], string> = {
  fix: 'Your main fix',
  experiment: 'One thing to test',
  build: 'Your next session',
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-ink-700/70 py-3 sm:grid-cols-[130px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-sm text-ink-400">{label}</dt>
      <dd className="text-sm leading-relaxed text-ink-100">{children}</dd>
    </div>
  )
}

/** The coaching answer: one thing to work on, how to train it, and what already works. */
export function CoachingPlanCard({ plan, onSeek }: { plan: CoachingPlan; onSeek: (timeS: number) => void }) {
  return (
    <section className="space-y-6">
      <article className="rounded-xl border border-lime-accent/40 bg-lime-accent/[0.03] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-lime-accent">{KIND_LABEL[plan.kind]}</p>
          {plan.confidence && <p className="text-xs text-ink-400">Confidence: {plan.confidence}</p>}
        </div>
        <h3 className="mt-1 text-xl font-semibold tracking-tight text-white">{plan.title}</h3>
        <p className="mt-2 text-[15px] leading-relaxed text-ink-100">{plan.observed}</p>
        {plan.keyTimesS.length > 0 && (
          <p className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-ink-400">
            See it in your video {plan.keyTimesS.map((t) => <TimeChip key={t} t={t} onSeek={onSeek} />)}
          </p>
        )}
        <dl className="mt-4">
          <Row label="Think">
            <span className="font-medium text-white">“{plan.cue}”</span>
          </Row>
          <Row label="Do this drill">
            <span className="font-medium text-white">{plan.drill.name}.</span> {plan.drill.how}
            <span className="mt-1 block text-ink-300">{plan.drill.dose}</span>
          </Row>
          <Row label="Why it matters">{plan.whyItMatters}</Row>
          {plan.likelyCause && <Row label="Likely cause">{plan.likelyCause}</Row>}
          <Row label="Check next time">{plan.nextCheck}</Row>
        </dl>
      </article>

      {plan.strengths.length > 0 && (
        <div>
          <h3 className="mb-2.5 text-sm font-medium text-ink-100">What you already do well</h3>
          <ul className="space-y-3">
            {plan.strengths.map((s) => (
              <li key={s.title} className="flex gap-2.5 text-sm leading-relaxed text-ink-300">
                <CheckIcon width={16} height={16} className="mt-1 shrink-0 text-lime-accent" />
                <span>
                  <span className="font-medium text-ink-100">{s.title}.</span> {s.text}{' '}
                  {s.keyTimesS.map((t) => (
                    <TimeChip key={t} t={t} onSeek={onSeek} />
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {(plan.notJudged.length > 0 || plan.filmAgain) && (
        <div className="flex gap-2.5 rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-relaxed">
          <InfoIcon width={16} height={16} className="mt-1 shrink-0 text-amber-300" />
          <div>
            <h3 className="font-medium text-amber-100">What this clip could not show</h3>
            <ul className="mt-1 space-y-1 text-ink-300">
              {plan.notJudged.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
            {plan.filmAgain && <p className="mt-2 text-ink-100">{plan.filmAgain}</p>}
          </div>
        </div>
      )}

      <details className="text-xs text-ink-400">
        <summary className="cursor-pointer text-ink-300 hover:text-ink-100">Where this advice comes from</summary>
        <p className="mt-2 leading-relaxed">
          StrideLab chose this with fixed rules, not AI. The comparison values describe elite male finalists, so your best position can differ. This advice has not yet been
          reviewed by a qualified coach.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-4">
          {plan.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-ink-100">
                {s.label}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  )
}
