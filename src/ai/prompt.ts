import type { CoachingAnalysis, CoachingPlan, ContextPhase } from '../coaching/types'
import type { RemovedSentence } from './factCheck'
import { PLAN_ID } from './plainIds'
import type { ChatMessage } from './types'

export const RACE_PHASES: { id: ContextPhase; label: string }[] = [
  { id: 'unsure', label: 'Not sure / mixed' },
  { id: 'block-start', label: 'Block start' },
  { id: 'acceleration', label: 'Acceleration (≈0–30 m)' },
  { id: 'max-velocity', label: 'Max velocity (≈30 m+)' },
]

export interface CoachContext {
  racePhase: ContextPhase
  /** Optional free-text notes from the athlete, e.g. level or goals. */
  notes: string
}

export const MAX_NOTES_LENGTH = 300

/** Definitions of every quantity the observations refer to, so the model doesn't guess. */
const DEFINITIONS = {
  torsoLean: 'Angle between the hip→shoulder line and vertical in the 2D image. 0° = upright; larger = leaning further forward toward the running direction; above 90° = hips higher than shoulders, as in the "set" position.',
  kneeAngle: 'Angle at the knee between thigh and shin in the 2D image. 180° = straight leg; smaller = more bent.',
  coachingPlan:
    'What StrideLab already recommends, chosen by fixed rules from a library based on published sprint research. Reference values describe elite finalists. Its torso angles are measured from horizontal (90° = upright).',
  widestFootSplit:
    'The moment in each step when the feet are furthest apart horizontally. It happens once per step at a similar point, so steps can be compared fairly. It is not the moment of ground contact.',
  step: 'The interval between two consecutive widest-foot-split moments. Steps are numbered from the first one visible in the clip.',
  confidence: '"high"/"medium"/"low": how much the measurement can be trusted given the camera view and landmark tracking quality.',
  interpretationJustified: 'Whether StrideLab’s rules found enough evidence to draw a coaching interpretation. If false, only describe what was measured.',
}

export const WRITING_RULES = `Write for an athlete of any level who has never read a biomechanics paper:
- Talk to them as "you", in short everyday sentences. Be warm and direct, without hype.
- Say what a position looks like or feels like instead of quoting angles. Use at most one angle in the whole answer, and none is fine.
- Never show ids or field names such as "PLAN", "O1" or "coachingPlan". Say "your plan" instead.

Facts:
- Use only the information given. Never invent or calculate a number, and do not add up totals.
- You may add ordinary practical instructions for doing the plan's drill, such as how to set up, take turns, rest, film or compare. Do not add another exercise, a weekly schedule or a different fix.
- If the plan's kind is "experiment", it is something to try, not a mistake.
- StrideLab does not measure speed, stride length, force, power, ground contact, reaction time, strength, flexibility or injuries. Do not make claims about them. Do not mention ideal or correct angles, give a score, or promise faster times.
- Do not guess why the athlete was not tracked in part of the clip.`

const SYSTEM_PROMPT = `You are a friendly, careful sprint coach. StrideLab analyzed an athlete's video with fixed rules. Explain its result so the athlete knows exactly what to do at the next practice.

If there is a "coachingPlan", explain that plan and nothing else. The athlete also sees the plan itself, so do not just repeat it: make it easy to picture and easy to do. If there is none, explain what was measured, say that it does not lead to technique advice, and use the steps to say how to film the next clip.

Write:
- "message": 2–4 sentences. Name one thing that already works, then the one thing to work on or test, and why it matters.
- "steps": 3–5 short steps, in order, for doing the plan's drill at practice. Include the distance, number of starts or runs, and rest from the plan, and what to think about while doing it. One step per item, without numbering.
- "check": 1–2 sentences on how the athlete can tell whether it helped, based on "nextCheck".

${WRITING_RULES}

Respond with JSON only, matching the provided schema.`

/** Asks the model to replace sentences that failed the fact check. */
export function rewriteRequest(removed: RemovedSentence[]): string {
  return `These sentences are not supported by the information you were given:\n${removed.map((r) => `- "${r.text}" (it ${r.reason})`).join('\n')}\nWrite the whole answer again without those claims.`
}

/** Added when the clip itself is sent along, so the model doesn't measure from it. */
export const VIDEO_RULES = `The athlete's clip is attached. Times in the analysis match the clip's own time. Use the clip only to describe the moments in the analysis in words the athlete will recognize, for example what their back leg looks like while they wait in the blocks. Do not measure, estimate or count anything from the clip, do not add technique findings that are not in the analysis, and follow the analysis if the two seem to disagree. Do not describe anyone's looks or say who they are.`

const PHASE_TEXT: Record<ContextPhase, string> = {
  unsure: 'not specified',
  'block-start': 'block start',
  acceleration: 'acceleration (roughly 0–30 m)',
  'max-velocity': 'maximum velocity (roughly 30 m onward)',
}

function planPayload(p: CoachingPlan) {
  return {
    id: PLAN_ID,
    kind: p.kind,
    title: p.title,
    observed: p.observed,
    likelyCause: p.likelyCause,
    whyItMatters: p.whyItMatters,
    cue: p.cue,
    confidence: p.confidence,
    drill: `${p.drill.name}: ${p.drill.how} (${p.drill.dose})`,
    nextCheck: p.nextCheck,
    strengths: p.strengths.map((s) => `${s.title}: ${s.text}`),
    notJudged: p.notJudged,
    filmAgain: p.filmAgain,
  }
}

/** Everything StrideLab found, for the chat. The report explains the plan only, so it gets the measurements only when there is no plan. */
export function buildCoachPayload(coaching: CoachingAnalysis, context: CoachContext) {
  const a = coaching.assessability
  return {
    event: '100m sprint',
    racePhaseReportedByAthlete: PHASE_TEXT[context.racePhase],
    athleteNotes: context.notes.trim().slice(0, MAX_NOTES_LENGTH) || 'none',
    assessment: {
      cameraViewpoint: a.viewpoint,
      startVisible: a.staticStartVisible,
      stepsIdentified: a.stepsDetected,
      framesAnalyzedPerSecond: a.sampleFps,
      canAssess: a.canAssess,
      cannotAssess: a.cannotAssess,
      recordingAdvice: a.recordingAdvice,
    },
    definitions: DEFINITIONS,
    coachingPlan: coaching.plan && planPayload(coaching.plan),
    observations: coaching.observations.map((o) => ({
      id: o.id,
      title: o.title,
      measured: o.measured,
      timeInterval: `${o.interval.startS.toFixed(2)}–${o.interval.endS.toFixed(2)} s`,
      whyItMatters: o.whyItMatters,
      confidence: o.confidence,
      limitations: o.limitations,
      interpretationJustified: o.interpretation.justified,
      interpretation: o.interpretation.text,
      neededEvidence: o.neededEvidence,
      actionable: o.actionable,
    })),
  }
}

function buildReportPayload(coaching: CoachingAnalysis, context: CoachContext) {
  const payload = buildCoachPayload(coaching, context)
  return coaching.plan ? { ...payload, definitions: undefined, observations: undefined } : payload
}

export function buildCoachMessages(coaching: CoachingAnalysis, context: CoachContext, withVideo = false): ChatMessage[] {
  return [
    { role: 'system', content: withVideo ? `${SYSTEM_PROMPT}\n\n${VIDEO_RULES}` : SYSTEM_PROMPT },
    { role: 'user', content: `StrideLab analysis:\n${JSON.stringify(buildReportPayload(coaching, context), null, 2)}` },
  ]
}
