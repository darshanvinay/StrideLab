import type { ValidatedReport } from '../../ai/validateReport'
import { RemovedSentences } from './RemovedSentences'

/** The AI coach's explanation: the message, what to do, and how to tell whether it worked. */
export function CoachExplanation({ report, stepsTitle }: { report: ValidatedReport; stepsTitle: string }) {
  return (
    <section className="rounded-xl border border-violet-300/20 bg-violet-400/5 p-4 sm:p-5">
      <h3 className="text-sm text-violet-200">In plain words, from the AI coach</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-ink-100">{report.message}</p>
      {report.steps.length > 0 && (
        <>
          <h4 className="mt-4 text-sm font-medium text-white">{stepsTitle}</h4>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-ink-100">
            {report.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </>
      )}
      {report.check && (
        <>
          <h4 className="mt-4 text-sm font-medium text-white">How to tell if it helped</h4>
          <p className="mt-1 text-sm leading-relaxed text-ink-100">{report.check}</p>
        </>
      )}
      <RemovedSentences removed={report.removed} />
    </section>
  )
}
