import type { CoachingAnalysis } from '../coaching/types'
import { clipEvidence, observationEvidence, planEvidence } from './evidence'
import { keepSupported, type RemovedSentence } from './factCheck'
import { plainIds } from './plainIds'
import { RawReportSchema, type RawReport } from './reportSchema'

export interface ValidatedReport {
  message: string
  steps: string[]
  check: string | null
  /** Sentences the fact check took out, with the reason. */
  removed: RemovedSentence[]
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

/**
 * Removes every sentence the evidence doesn't support. With a plan, only the
 * plan and facts about the clip count as evidence, because that is all the
 * model was asked to explain.
 */
export function validateReport(raw: RawReport, coaching: CoachingAnalysis): ValidatedReport {
  const evidence = [...(coaching.plan ? [planEvidence(coaching.plan)] : coaching.observations.map(observationEvidence)), clipEvidence(coaching)]
  const removed: RemovedSentence[] = []
  const keep = (text: string) => {
    const result = keepSupported(plainIds(text, coaching), evidence)
    removed.push(...result.removed)
    return result.text
  }
  const message = keep(raw.message)
  // The list is numbered on the page, so the model's own numbering is dropped.
  const steps = raw.steps.map((step) => keep(step.replace(/^(?:step\s*)?\d+[.):]\s+/i, ''))).filter(Boolean)
  const check = keep(raw.check) || null
  if (!message) throw new ReportFormatError(`The explanation was removed because it ${removed[0]?.reason ?? 'was empty'}.`)
  return { message, steps, check, removed }
}
