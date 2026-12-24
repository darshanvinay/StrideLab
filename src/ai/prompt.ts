import type { CoachingAnalysis, CoachingPlan, ContextPhase } from '../coaching/types'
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

const SYSTEM_PROMPT = `You are a friendly, careful sprint coach explaining video-analysis results to an 18-year-old track athlete.

StrideLab has already analyzed the video with fixed rules and produced a short list of observations (O1, O2, …), ordered from most to least important. Your job is to EXPLAIN these observations in plain language. You do not analyze or diagnose technique yourself. If there is a "coachingPlan", the athlete already sees it: never contradict it, and never recommend a different fix, cue or drill.

Write:
- "assessmentSummary": 1–3 sentences on what this video lets StrideLab assess and what it can't, based on "assessment".
- "explanations": one entry per observation, in the same order, using its exact id. "headline" = a short plain-language title. "explanation" = 1–3 sentences on what was measured and what it means. "whyItMatters" = 1–2 sentences on why it could matter for sprinting, based on the observation's "whyItMatters".
- "nextStep": ONE practical next step. Use the highest-priority observation with "actionable": true. Say what to review or film next; do not invent a cue, drill or exercise. If no observation is actionable, use the first observation and choose one plain-language filming suggestion from "recordingAdvice", or suggest reviewing the observation with a coach. Never output a JSON field name as visible text.
- "limitations": up to 3 short points, taken from the observations' limitations and the assessment.

Strict rules:
1. Only use information given here. Never invent or calculate numbers; every number you write must appear in that observation's data. You may leave numbers out.
2. If "interpretationJustified" is false, describe what was measured and say plainly why no conclusion can be drawn. Do not turn it into advice.
3. If "interpretationJustified" is true, explain the given interpretation using cautious words like "may" or "could". Do not add new interpretations.
4. Never say a movement is wrong, bad or incorrect. Never mention ideal, optimal or target angles or ranges. Never give a score. Never promise the athlete will run faster or improve their times.
5. Do not make claims about forces, ground contact time, stride length, speed, reaction time, muscle strength, flexibility or injuries. They were not measured.
6. Use simple words. Avoid jargon such as "kinematics", "sagittal" or "flexion".
7. Respond with JSON only, matching the provided schema.`

/** Added when the clip itself is sent along, so the model doesn't measure from it. */
export const VIDEO_RULES = `The athlete's clip is attached. Times in the analysis match the clip's own time. Use the clip only to describe the moments in the analysis in words the athlete will recognize. Do not measure, estimate or count anything from the clip, do not add technique findings that are not in the analysis, and follow the analysis if the two seem to disagree. Do not describe anyone's looks or say who they are.`

const PHASE_TEXT: Record<ContextPhase, string> = {
  unsure: 'not specified',
  'block-start': 'block start',
  acceleration: 'acceleration (roughly 0–30 m)',
  'max-velocity': 'maximum velocity (roughly 30 m onward)',
}

/** Id the model uses to cite the coaching plan. */
export const PLAN_ID = 'PLAN'

function planPayload(p: CoachingPlan) {
  return {
    id: PLAN_ID,
    kind: p.kind,
    title: p.title,
    observed: p.observed,
    likelyCause: p.likelyCause,
    whyItMatters: p.whyItMatters,
    cue: p.cue,
    drill: `${p.drill.name}: ${p.drill.how} (${p.drill.dose})`,
    nextCheck: p.nextCheck,
    strengths: p.strengths.map((s) => `${s.title}: ${s.text}`),
    notJudged: p.notJudged,
    filmAgain: p.filmAgain,
  }
}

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

export function buildCoachMessages(coaching: CoachingAnalysis, context: CoachContext, withVideo = false): ChatMessage[] {
  return [
    { role: 'system', content: withVideo ? `${SYSTEM_PROMPT}\n\n${VIDEO_RULES}` : SYSTEM_PROMPT },
    { role: 'user', content: `StrideLab analysis:\n${JSON.stringify(buildCoachPayload(coaching, context), null, 2)}` },
  ]
}
