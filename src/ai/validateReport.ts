import type { CoachingObservation } from '../coaching/types'
import { observationEvidence, type Evidence } from './evidence'
import { checkText } from './factCheck'
import { RawReportSchema, type RawReport } from './reportSchema'

export interface ObservationExplanation {
  headline: string
  explanation: string
  whyItMatters: string
}

export interface ValidatedNextStep {
  observationId: string
  focus: string
}

export interface RemovedItem {
  section: 'summary' | 'explanation' | 'next step' | 'limitation'
  title: string
  reason: string
}

export interface ValidatedReport {
  assessmentSummary: string | null
  /** Explanations keyed by observation id. Observations without one fall back to the computed text. */
  explanations: Record<string, ObservationExplanation>
  nextStep: ValidatedNextStep | null
  limitations: string[]
  removed: RemovedItem[]
}

export class ReportFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ReportFormatError'
  }
}

/** Extracts the JSON object from model output, tolerating <think> blocks and code fences. */
export function extractJson(text: string): unknown {
  const cleaned = text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '')
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end <= start) throw new ReportFormatError('The model response did not contain a JSON object.')
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new ReportFormatError('The model response was not valid JSON.')
  }
}

export function parseRawReport(text: string): RawReport {
  const result = RawReportSchema.safeParse(extractJson(text))
  if (!result.success) {
    const issues = result.error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ')
    throw new ReportFormatError(`The model response did not match the report format (${issues}).`)
  }
  return result.data
}

const norm = (id: string) => id.trim().toUpperCase()

/**
 * Checks a structurally valid report against the computed observations and
 * removes anything unsupported. The model can only explain observations that
 * exist and cannot introduce numbers. Cues and drills come only from the
 * coaching plan. `clip` holds facts about the clip that any text may use.
 */
export function validateReport(raw: RawReport, observations: CoachingObservation[], clip: Evidence = { texts: [] }): ValidatedReport {
  const all = [...observations.map(observationEvidence), clip]
  const byId = new Map(observations.map((o) => [norm(o.id), o]))
  const removed: RemovedItem[] = []

  const explanations: Record<string, ObservationExplanation> = {}
  for (const e of raw.explanations) {
    const obs = byId.get(norm(e.observationId))
    if (!obs) {
      removed.push({ section: 'explanation', title: e.headline, reason: `referred to an unknown observation (${e.observationId})` })
      continue
    }
    if (explanations[obs.id]) continue
    const reason = checkText(`${e.headline} ${e.explanation} ${e.whyItMatters}`, [observationEvidence(obs), clip])
    if (reason) {
      removed.push({ section: 'explanation', title: e.headline, reason })
      continue
    }
    explanations[obs.id] = { headline: e.headline, explanation: e.explanation, whyItMatters: e.whyItMatters }
  }

  let nextStep: ValidatedNextStep | null = null
  const ns = raw.nextStep
  const nsObs = byId.get(norm(ns.observationId))
  const expectedNextStep = observations.find((o) => o.actionable) ?? observations[0]
  if (!nsObs) {
    removed.push({ section: 'next step', title: ns.focus, reason: `referred to an unknown observation (${ns.observationId})` })
  } else if (expectedNextStep && nsObs.id !== expectedNextStep.id) {
    removed.push({ section: 'next step', title: ns.focus, reason: `used ${nsObs.id} instead of the highest-priority eligible observation (${expectedNextStep.id})` })
  } else {
    const focusReason = checkText(ns.focus, [observationEvidence(nsObs), clip])
    if (focusReason) {
      removed.push({ section: 'next step', title: ns.focus, reason: focusReason })
    } else {
      nextStep = { observationId: nsObs.id, focus: ns.focus }
    }
  }

  let assessmentSummary: string | null = raw.assessmentSummary
  const summaryReason = checkText(raw.assessmentSummary, all)
  if (summaryReason) {
    removed.push({ section: 'summary', title: 'Summary', reason: summaryReason })
    assessmentSummary = null
  }

  const limitations = raw.limitations.filter((l) => {
    const reason = checkText(l, all)
    if (reason) removed.push({ section: 'limitation', title: l, reason })
    return !reason
  })

  return { assessmentSummary, explanations, nextStep, limitations, removed }
}
