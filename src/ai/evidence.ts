import type { CoachingAnalysis, CoachingObservation, CoachingPlan } from '../coaching/types'

/** Text StrideLab wrote itself. AI statements are checked against it. */
export interface Evidence {
  texts: string[]
  /** Exact measured values, which the text shows rounded. */
  degrees?: number[]
  seconds?: number[]
  /** Set for the coaching plan, the only source of cues and drills. */
  prescribes?: boolean
}

export function observationEvidence(o: CoachingObservation): Evidence {
  return {
    texts: [o.title, o.measured, o.whyItMatters, o.interpretation.text, ...o.limitations, ...o.neededEvidence],
    degrees: o.degrees,
    seconds: [...o.seconds, ...o.keyTimesS, o.interval.startS, o.interval.endS],
  }
}

export function planEvidence(p: CoachingPlan): Evidence {
  return {
    texts: [
      p.title,
      p.observed,
      p.likelyCause ?? '',
      p.whyItMatters,
      p.cue,
      p.drill.name,
      p.drill.how,
      p.drill.dose,
      p.nextCheck,
      ...p.strengths.flatMap((s) => [s.title, s.text]),
      ...p.notJudged,
      p.filmAgain ?? '',
    ],
    degrees: p.degrees,
    seconds: [...p.keyTimesS, ...p.strengths.flatMap((s) => s.keyTimesS)],
    prescribes: true,
  }
}

/** Facts about the clip and filming advice, which any answer may use without citing an observation. */
export function clipEvidence({ assessability: a }: CoachingAnalysis): Evidence {
  return {
    texts: [...a.canAssess, ...a.cannotAssess, ...a.recordingAdvice, `${a.stepsDetected} steps`, `${a.sampleFps} frames per second`],
  }
}
