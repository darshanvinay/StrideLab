import { ACCELERATION } from './library'
import { openingRun } from './segmentation'
import type { Finding } from './startPlan'
import type { PlanStrength, SplitEvent } from './types'

/** A torso rise between neighbouring steps from which it counts as sudden, in degrees. */
export const SUDDEN_RISE = 12
/** The first steps, judged by the start rules in `startPlan.ts`. */
export const DRIVE_STEPS = 4
/**
 * Torso above horizontal that counts as upright. Sprinters average 76° at top
 * speed, so reaching 80° while still accelerating is clearly early.
 */
const UPRIGHT = 80
/** Before this step a sprinter is still expected to lean clearly forward. */
const LEAN_UNTIL_STEP = 10
/** At speed, a torso below this is far outside the measured spread (76° ± 6). */
const FOLDED = 60
/** Steps in a row that must agree before a posture is called out; one step can be a tracking error. */
const MIN_AGREEING_STEPS = 3
/** Steps timed for a step rate. Over this many, one frame of error at each end changes the rate by about 4% or less at 25 fps or more. */
const MIN_TIMED_STEPS = 5
/** Junior regional sprinters start at about 3.85 steps per second; below 3.2 the clip is slowed down or not a sprint. */
const SLOW_RATE = 3.8
const NOT_SPRINTING_RATE = 3.2
const QUICK_RATE = 4.4
/** Above any measured sprinter: the clip was sped up or steps were counted twice. */
const IMPLAUSIBLE_RATE = 5.4

const at = (t: number) => Math.round(t * 100) / 100
const torsoUp = (s: SplitEvent) => Math.round(90 - (s.torsoLean as number))

/** Splits steps into unbroken runs. */
function runs(steps: SplitEvent[], usable: (s: SplitEvent) => boolean): SplitEvent[][] {
  const result: SplitEvent[][] = []
  let current: SplitEvent[] = []
  for (const s of steps) {
    if (!usable(s)) {
      current = []
      continue
    }
    if (current.length && s.contiguous) current.push(s)
    else result.push((current = [s]))
  }
  return result
}

const longest = (all: SplitEvent[][]) => all.reduce<SplitEvent[]>((a, b) => (b.length > a.length ? b : a), [])

/**
 * Looks at the steps after the first few. Torso rules that depend on the step
 * number need a visible start and an unbroken count from it; step rate and
 * sudden changes do not.
 */
export function assessAcceleration(steps: SplitEvent[], fromStart: boolean): { findings: Finding[]; strengths: PlanStrength[] } {
  const findings: Finding[] = []
  const strengths: PlanStrength[] = []
  const firstLater = fromStart ? DRIVE_STEPS : 1

  if (fromStart) {
    const counted = openingRun(steps)
    const early = longest(runs(counted, (s) => s.step > DRIVE_STEPS && s.step < LEAN_UNTIL_STEP && s.torsoLean !== null && torsoUp(s) >= UPRIGHT))
    if (early.length >= MIN_AGREEING_STEPS) {
      findings.push({
        id: 'upright-too-soon',
        observed: `By step ${early[0].step}, your torso was already ${torsoUp(early[0])}° above horizontal (90° is upright) and stayed up. In 12 measured sprinters it kept rising until about step ${ACCELERATION.torsoRisesUntilStep}.`,
        degrees: [torsoUp(early[0]), 90],
        confidence: 'medium',
        keyTimesS: [at(early[0].timeS)],
      })
    }
    const folded = longest(runs(counted, (s) => s.step > ACCELERATION.torsoRisesUntilStep && s.torsoLean !== null && torsoUp(s) <= FOLDED))
    if (folded.length >= MIN_AGREEING_STEPS) {
      const ups = folded.map(torsoUp)
      findings.push({
        id: 'bent-too-long',
        observed: `At steps ${folded[0].step} to ${folded[folded.length - 1].step}, your torso was still at most ${Math.max(...ups)}° above horizontal (90° is upright). Measured sprinters reach about ${ACCELERATION.topSpeedTorso.mean}° at top speed.`,
        degrees: [Math.max(...ups), 90, ACCELERATION.topSpeedTorso.mean],
        confidence: 'medium',
        keyTimesS: [at(folded[0].timeS)],
      })
    }
  }

  const leaning = longest(runs(steps, (s) => s.step >= firstLater && s.torsoLean !== null))
  // A rise counts only when the torso stays up on the next step too.
  const jump = leaning.findIndex((s, i) => {
    const before = leaning[i - 1]
    const after = leaning[i + 1]
    return before && after && torsoUp(s) - torsoUp(before) >= SUDDEN_RISE && torsoUp(after) - torsoUp(before) >= SUDDEN_RISE
  })
  if (jump > 0) {
    const [from, to] = [leaning[jump - 1], leaning[jump]]
    const by = torsoUp(to) - torsoUp(from)
    findings.push({
      id: 'sudden-rise',
      observed: `Your torso came up ${by}° between steps ${from.step} and ${to.step}, and stayed up. In measured sprinters it rises a little with each step.`,
      degrees: [by],
      confidence: 'medium',
      keyTimesS: [at(from.timeS), at(to.timeS)],
    })
  }

  const timed = longest(runs(steps, (s) => !fromStart || s.step >= ACCELERATION.steadyRateFromStep))
  if (timed.length > MIN_TIMED_STEPS) {
    const [first, last] = [timed[0], timed[timed.length - 1]]
    const rate = Math.round(((timed.length - 1) / (last.timeS - first.timeS)) * 10) / 10
    const { women, men } = ACCELERATION.eliteStepRate
    const measured = `about ${rate.toFixed(1)} steps per second from step ${first.step} to step ${last.step}`
    const compare = `Elite women average ${women} and elite men ${men} at top speed.`
    const keyTimesS = [at(first.timeS), at(last.timeS)]
    if (rate >= QUICK_RATE && rate <= IMPLAUSIBLE_RATE) {
      strengths.push({ title: 'Quick step rhythm', text: `You took ${measured}. ${compare}`, keyTimesS, degrees: [] })
    } else if (rate >= NOT_SPRINTING_RATE && rate < SLOW_RATE) {
      findings.push({
        id: 'slow-step-rate',
        observed: `You took ${measured}. ${compare} This only counts if you ran at full effort and the video is not slowed down.`,
        degrees: [],
        confidence: 'low',
        keyTimesS,
        experiment: true,
      })
    }
  }
  return { findings, strengths }
}
