import type { CoachingObservation } from '../coaching/types'
import { RawReportSchema, type RawReport } from './reportSchema'

export interface ObservationExplanation {
  headline: string
  explanation: string
  whyItMatters: string
}

export interface ValidatedNextStep {
  observationId: string
  focus: string
  /** Null when the observation isn't actionable or the model left it empty. */
  cue: string | null
  drill: string | null
}

export interface RemovedItem {
  section: 'summary' | 'explanation' | 'next step' | 'cue/drill' | 'limitation'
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

const DEGREE_PATTERN = /(-?\d+(?:\.\d+)?)\s*(?:°|degrees?\b|deg\b)/gi
const SECOND_PATTERN = /(\d+(?:\.\d+)?)\s*(ms|milliseconds?|s|secs?|seconds?)\b/gi
const DEGREE_TOLERANCE = 1.5
const SECOND_TOLERANCE = 0.015

/** Angle values written in free text, e.g. "62°" or "62 degrees". */
export function mentionedDegrees(text: string): number[] {
  return [...text.matchAll(DEGREE_PATTERN)].map((m) => Number(m[1]))
}

/** Durations/timestamps written in free text, converted to seconds. */
export function mentionedSeconds(text: string): number[] {
  return [...text.matchAll(SECOND_PATTERN)].map((m) => (m[2].toLowerCase().startsWith('m') ? Number(m[1]) / 1000 : Number(m[1])))
}

/**
 * Claims the report must never make: performance promises, ideal/target
 * values, or scores. Published reference values describe other athletes and
 * appear only in the coaching plan, never as a target written by the model.
 */
const PROHIBITED: { pattern: RegExp; reason: string }[] = [
  { pattern: /\b(run|be|get|become|go|sprint)\s+faster\b|\bimprove (your )?(times?|speed|pb)\b|\bpersonal (best|record)\b|\bshave\b/i, reason: 'promised a performance improvement' },
  { pattern: /\b(ideal|optimal|perfect|correct|proper|target)\s+(angle|range|position|lean|posture|knee|torso|value|degree)s?\b/i, reason: 'referred to an ideal or target value' },
  { pattern: /\bshould (be|reach|stay)( at| around| about| near)? \d/i, reason: 'prescribed a target number' },
  { pattern: /\bscore\b|\b\d+\s*(\/|out of)\s*(10|100)\b/i, reason: 'gave a score' },
  { pattern: /\b(neededEvidence|interpretationJustified|whyItMatters|observationId)\b/i, reason: 'included an internal report field name instead of user-facing text' },
]

type NumberSource = Pick<CoachingObservation, 'degrees' | 'seconds' | 'keyTimesS' | 'interval'>

function numbersAllowed(o: NumberSource[]): { degrees: number[]; seconds: number[] } {
  return {
    degrees: o.flatMap((x) => x.degrees),
    seconds: o.flatMap((x) => [...x.seconds, ...x.keyTimesS, x.interval.startS, x.interval.endS]),
  }
}

/**
 * Returns a reason if the text is not acceptable for the given supporting observations.
 * `prescriptive` text (cues/drills) may contain training durations, so seconds aren't checked there.
 */
export function checkText(text: string, supporting: NumberSource[], { prescriptive = false } = {}): string | null {
  for (const p of PROHIBITED) if (p.pattern.test(text)) return p.reason
  const allowed = numbersAllowed(supporting)
  const badDeg = mentionedDegrees(text).filter((d) => !allowed.degrees.some((a) => Math.abs(a - d) <= DEGREE_TOLERANCE))
  if (badDeg.length) return `mentioned angle(s) not in the measured data: ${badDeg.map((d) => `${d}°`).join(', ')}`
  if (prescriptive) return null
  const badSec = mentionedSeconds(text).filter((d) => !allowed.seconds.some((a) => Math.abs(a - d) <= SECOND_TOLERANCE))
  if (badSec.length) return `mentioned time(s) not in the measured data: ${badSec.map((d) => `${d} s`).join(', ')}`
  return null
}

const norm = (id: string) => id.trim().toUpperCase()

/**
 * Checks a structurally valid report against the computed observations and
 * removes anything unsupported. The model can only explain observations that
 * exist, cannot introduce numbers, and can only give a cue/drill for
 * observations the rules marked as actionable.
 */
export function validateReport(raw: RawReport, observations: CoachingObservation[]): ValidatedReport {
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
    const reason = checkText(`${e.headline} ${e.explanation} ${e.whyItMatters}`, [obs])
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
    const focusReason = checkText(ns.focus, [nsObs])
    if (focusReason) {
      removed.push({ section: 'next step', title: ns.focus, reason: focusReason })
    } else {
      let cue: string | null = ns.cue || null
      let drill: string | null = ns.drill || null
      if ((cue || drill) && !nsObs.actionable) {
        removed.push({ section: 'cue/drill', title: [cue, drill].filter(Boolean).join(' / '), reason: 'the evidence does not yet support a drill or cue for this observation' })
        cue = null
        drill = null
      } else {
        for (const [label, value] of [
          ['cue', cue],
          ['drill', drill],
        ] as const) {
          const reason = value ? checkText(value, [nsObs], { prescriptive: true }) : null
          if (reason) {
            removed.push({ section: 'cue/drill', title: value as string, reason })
            if (label === 'cue') cue = null
            else drill = null
          }
        }
      }
      nextStep = { observationId: nsObs.id, focus: ns.focus, cue, drill }
    }
  }

  let assessmentSummary: string | null = raw.assessmentSummary
  const summaryReason = checkText(raw.assessmentSummary, observations)
  if (summaryReason) {
    removed.push({ section: 'summary', title: 'Summary', reason: summaryReason })
    assessmentSummary = null
  }

  const limitations = raw.limitations.filter((l) => {
    const reason = checkText(l, observations)
    if (reason) removed.push({ section: 'limitation', title: l, reason })
    return !reason
  })

  return { assessmentSummary, explanations, nextStep, limitations, removed }
}
