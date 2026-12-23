import type { Viewpoint } from '../analysis/types'
import { median } from '../analysis/summarizeAnalysis'
import type { AnalysisResult, FrameMeasurements } from '../types'
import type { Onset } from './segmentation'
import type { CoachingObservation, Confidence, ContextPhase, FrameSignal, SplitEvent } from './types'

/*
 * Rule thresholds. These are measurement-quality thresholds (how big a
 * difference must be to exceed noise in 2D pose estimates). Comparisons with
 * published sprint data live in `startPlan.ts` and `library.ts`.
 */
/** A single step-to-step torso change this large, and at least twice the typical change, counts as "abrupt". */
const ABRUPT_TORSO_STEP_DEG = 12
/** Step-to-step torso changes at or below this count as "gradual". */
const GRADUAL_TORSO_STEP_DEG = 8
/** Minimum total rise for a "progressive rise" description. */
const MIN_TORSO_RISE_DEG = 8
/** Left/right knee differences below this are within typical 2D pose error. */
const KNEE_DIFF_DEG = 10
/** Share of adjacent left/right step pairs that must agree in direction for a consistent difference. */
const CONSISTENCY = 0.75

type Draft = Omit<CoachingObservation, 'id'>

const r = (n: number) => Math.round(n)
const s2 = (n: number) => Math.round(n * 100) / 100
const fmt = (n: number) => `${s2(n).toFixed(2)} s`
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
/** Torso lean for display: negative values mean leaning back from vertical, values past 90° mean hips above shoulders. */
const leanText = (deg: number) => (deg < 0 ? `${-deg}° leaning back` : `${deg}°`)

export function isProgressiveTorsoRise(total: number, maxChange: number, risingShare: number): boolean {
  const consistentRise = total >= MIN_TORSO_RISE_DEG && risingShare >= CONSISTENCY
  const strongOverallRise = total >= 2 * MIN_TORSO_RISE_DEG && risingShare >= 0.6
  return maxChange < ABRUPT_TORSO_STEP_DEG && (consistentRise || strongOverallRise)
}

export interface ObservationContext {
  analysis: AnalysisResult
  measurements: FrameMeasurements[]
  signals: FrameSignal[]
  onset: Onset
  steps: SplitEvent[]
  viewpoint: Viewpoint
  /** Race phase: from the clip itself when a start is visible, otherwise as reported by the athlete. */
  context: ContextPhase
  contextSource: 'detected-start' | 'athlete' | 'unknown'
}

function viewpointLimit(viewpoint: Viewpoint): string[] {
  if (viewpoint === 'side-on') return []
  if (viewpoint === 'oblique') return ['The camera appears to be at an angle to the lane, which distorts 2D angles.']
  return ['The camera viewpoint is not side-on, so 2D angles are strongly distorted.']
}

function capConfidence(c: Confidence, viewpoint: Viewpoint): Confidence {
  if (viewpoint === 'side-on') return c
  if (viewpoint === 'oblique') return c === 'high' ? 'medium' : 'low'
  return 'low'
}

/** Description of the start position, if a stationary start is visible. Facts only: the comparison with reference sprinters is part of the coaching plan. */
export function startPositionObservation(ctx: ObservationContext): Draft | null {
  const st = ctx.onset.staticStart
  if (!st) return null
  const frames = ctx.signals.filter((s) => s.timeS >= st.startS && s.timeS < st.endS)
  const leans = frames.filter((f) => f.torsoLean !== null && f.torsoReliable).map((f) => f.torsoLean as number)
  if (leans.length < 2) return null
  const lean = r(median(leans))
  const splits = frames.map((f) => f.footSplit).filter((x): x is number => x !== null)
  const frontLeg = splits.length ? (median(splits) > 0 ? 'left' : 'right') : null
  const posture = lean > 90 ? 'a crouched position with your hips above your shoulders' : lean >= 45 ? 'a deep crouched position' : lean >= 20 ? 'a partly crouched position' : 'a fairly upright standing position'
  return {
    category: 'start-position',
    title: 'Start position',
    measured: `Before moving (${fmt(st.startS)}–${fmt(st.endS)}), your torso lean was about ${leanText(lean)} from vertical — ${posture}${frontLeg ? `, with the ${frontLeg} foot in front` : ''}.`,
    interval: st,
    keyTimesS: [s2(st.startS)],
    whyItMatters: 'Your start position sets the direction of your first push, so it is useful context for the steps that follow.',
    confidence: capConfidence(leans.length >= 4 ? 'high' : 'medium', ctx.viewpoint),
    limitations: [...viewpointLimit(ctx.viewpoint), 'Start positions vary by start type (blocks, 3-point, standing) and by athlete.'],
    interpretation: { justified: false, text: 'There is no single correct start angle. The coaching plan compares crouched starts with published values from elite sprinters.' },
    neededEvidence: ['Your coach’s intended start position, to compare against.'],
    actionable: false,
    priority: 20,
    degrees: [Math.abs(lean)],
    seconds: [s2(st.startS), s2(st.endS)],
  }
}

/** First movement and first step timing. Facts only: the clip has no start signal to measure reaction against. */
export function pushOffObservation(ctx: ObservationContext): Draft | null {
  const onsetS = ctx.onset.onsetS
  if (onsetS === null) return null
  const first = ctx.steps[0]
  const window = ctx.signals.filter((s) => s.timeS >= onsetS && s.timeS <= onsetS + 0.3 && s.torsoLean !== null && s.torsoReliable)
  const leanStart = window.length ? r(window[0].torsoLean as number) : null
  const leanEnd = window.length > 1 ? r(window[window.length - 1].torsoLean as number) : null
  const parts = [`Your first visible movement was at ${fmt(onsetS)}.`]
  const seconds = [s2(onsetS)]
  if (first) {
    parts.push(`Your feet reached their first wide split at ${fmt(first.timeS)} (${fmt(first.timeS - onsetS)} later), with the ${first.leadLeg} leg in front.`)
    seconds.push(s2(first.timeS), s2(first.timeS - onsetS))
  }
  if (leanStart !== null && leanEnd !== null) parts.push(`Torso lean went from ${leanText(leanStart)} to ${leanText(leanEnd)} in the first 0.3 s of movement.`)
  return {
    category: 'push-off',
    title: first ? 'First movement and first step' : 'First visible movement',
    measured: parts.join(' '),
    interval: { startS: onsetS, endS: first?.timeS ?? onsetS + 0.3 },
    keyTimesS: [s2(onsetS), ...(first ? [s2(first.timeS)] : [])],
    whyItMatters: first
      ? 'The first push and first step start your acceleration; reviewing them frame by frame helps you see how you leave the start.'
      : 'The first visible movement shows when you begin leaving the start; a detected first step would provide more useful context.',
    confidence: capConfidence('medium', ctx.viewpoint),
    limitations: [
      ...viewpointLimit(ctx.viewpoint),
      `Timing resolution is limited to the analysis sampling interval (${fmt(ctx.analysis.sampleIntervalMs / 1000)}).`,
      'Movement onset is detected from limb motion, not from a start signal.',
    ],
    interpretation: {
      justified: false,
      text: 'Without a start signal (gun or command) in the video, these times cannot be judged as fast or slow.',
    },
    neededEvidence: ['A visible or audible start signal in the clip to measure reaction and first-step timing.'],
    actionable: false,
    priority: 25,
    degrees: [leanStart, leanEnd].filter((x): x is number => x !== null).map(Math.abs),
    seconds,
  }
}

/** The longest unbroken run of steps with a usable torso angle; across a gap, a change is not step to step. */
function longestRunWithLean(steps: SplitEvent[]): SplitEvent[] {
  let best: SplitEvent[] = []
  let run: SplitEvent[] = []
  for (const s of steps) {
    if (s.torsoLean === null) run = []
    else run = s.contiguous && run.length ? [...run, s] : [s]
    if (run.length > best.length) best = run
  }
  return best
}

/** How torso lean changes from step to step (compared at the same point of each step). */
export function torsoProgressionObservation(ctx: ObservationContext): Draft | null {
  const ev = longestRunWithLean(ctx.steps)
  if (ev.length < 3) return null
  const leans = ev.map((e) => r(e.torsoLean as number))
  const changes = leans.slice(1).map((l, i) => leans[i] - l) // positive = more upright
  const total = leans[0] - leans[leans.length - 1]
  const absChanges = changes.map(Math.abs)
  let iMax = 0
  absChanges.forEach((c, i) => {
    if (c > absChanges[iMax]) iMax = i
  })
  const maxChange = absChanges[iMax]
  const others = absChanges.filter((_, i) => i !== iMax)
  const typicalOther = others.length ? median(others) : 0
  const reliableShare = ev.filter((e) => e.reliable).length / ev.length

  const list = ev.map((e, i) => `step ${e.step} ${leanText(leans[i])}`).join(', ')
  const measured =
    `At the same point of each detected step (widest foot split), your torso lean was: ${list}. ` +
    `Overall you became ${total >= 0 ? `${r(total)}° more upright` : `${r(-total)}° more inclined`} from step ${ev[0].step} to step ${ev[ev.length - 1].step}; ` +
    `the biggest single change was ${maxChange}° between steps ${ev[iMax].step} and ${ev[iMax + 1].step}.`

  const accel = ctx.context === 'acceleration' || ctx.context === 'block-start'
  const usableView = ctx.viewpoint === 'side-on' || ctx.viewpoint === 'oblique'
  const abrupt = maxChange >= ABRUPT_TORSO_STEP_DEG && maxChange >= 2 * Math.max(typicalOther, 1) && changes[iMax] > 0 && total > 0 && changes[iMax] >= 0.5 * total
  const risingShare = changes.filter((c) => c >= 0).length / changes.length
  const gradual = total >= MIN_TORSO_RISE_DEG && absChanges.every((c) => c <= GRADUAL_TORSO_STEP_DEG) && risingShare >= CONSISTENCY
  // Do not discard a clear overall rise merely because one or two changes sit
  // in the noise gap between the strict gradual (<=8°) and abrupt (>=12°)
  // thresholds. This remains a cautious trend observation, not a claim that
  // every individual step rose smoothly.
  const progressive = isProgressiveTorsoRise(total, maxChange, risingShare)

  let interpretation: Draft['interpretation']
  let actionable = false
  let priority = 40
  const needed: string[] = []
  if (!usableView) {
    interpretation = { justified: false, text: 'The camera is not side-on, so torso angle changes cannot be interpreted reliably.' }
    needed.push('A side-on recording (camera perpendicular to the lane, at hip height).')
  } else if (!accel) {
    interpretation = {
      justified: false,
      text:
        ctx.context === 'max-velocity'
          ? 'At top speed, torso angle is expected to stay fairly steady, but StrideLab has no validated range to judge these values against.'
          : 'Without knowing which part of the race this is, a change in torso angle cannot be interpreted.',
    }
    if (ctx.context === 'unsure') needed.push('Include the start in the clip, or tell StrideLab which part of the race was filmed.')
  } else if (abrupt) {
    interpretation = {
      justified: true,
      text: `Your torso rose much more between steps ${ev[iMax].step} and ${ev[iMax + 1].step} than in your other steps. In acceleration, coaches commonly look for a gradual, step-by-step rise, so this sudden change may be worth working on.`,
    }
    actionable = true
    priority = 90
  } else if (gradual) {
    interpretation = {
      justified: true,
      text: 'Your torso rose a little with each step rather than all at once, which matches the gradual rise commonly coached during acceleration.',
    }
    priority = 70
  } else if (progressive) {
    interpretation = {
      justified: true,
      text: 'Your torso became more upright overall across the detected steps, although the amount of change varied from step to step. This supports a progressive rise, but not a claim that every step changed smoothly.',
    }
    priority = 60
  } else {
    interpretation = {
      justified: false,
      text: 'The step-to-step changes do not show a clear pattern (neither a steady rise nor a single sudden jump).',
    }
    needed.push('More visible steps, or a higher frame rate, to see a clearer pattern.')
  }

  const base: Confidence = ev.length >= 4 && reliableShare >= 0.75 ? 'high' : reliableShare >= 0.5 ? 'medium' : 'low'
  return {
    category: 'torso-progression',
    title: 'How your torso rises through the steps',
    measured,
    interval: { startS: ev[0].timeS, endS: ev[ev.length - 1].timeS },
    keyTimesS: abrupt ? [s2(ev[iMax].timeS), s2(ev[iMax + 1].timeS)] : [s2(ev[0].timeS), s2(ev[ev.length - 1].timeS)],
    whyItMatters:
      'How your body angle changes from step to step shapes the direction you push the ground, so it is one of the most watched features of acceleration.',
    confidence: capConfidence(base, ctx.viewpoint),
    limitations: [
      ...viewpointLimit(ctx.viewpoint),
      ...(ctx.contextSource === 'athlete' ? ['The race phase comes from what you selected, not from the video.'] : []),
      ...(reliableShare < 1 ? [`${r((1 - reliableShare) * 100)}% of these step moments had low-confidence landmarks.`] : []),
    ],
    interpretation,
    neededEvidence: needed,
    actionable,
    priority,
    degrees: [...leans.map(Math.abs), r(Math.abs(total)), maxChange],
    seconds: ev.map((e) => s2(e.timeS)),
  }
}

/** Pairs of adjacent, alternating step events: [left-lead value, right-lead value]. */
function adjacentPairs<T>(steps: SplitEvent[], pick: (e: SplitEvent) => T | null): [T, T][] {
  const pairs: [T, T][] = []
  for (let i = 1; i < steps.length; i++) {
    const a = steps[i - 1]
    const b = steps[i]
    if (!b.contiguous) continue
    const va = pick(a)
    const vb = pick(b)
    if (va === null || vb === null) continue
    pairs.push(a.leadLeg === 'left' ? [va, vb] : [vb, va])
  }
  return pairs
}

/** Step timing compared between legs, using only adjacent steps (robust to the overall change in rhythm during acceleration). */
export function stepTimingObservation(ctx: ObservationContext): Draft | null {
  // Duration of each step = time from the previous split to this one; attributed to the leg that ends in front.
  const durations: { leg: 'left' | 'right'; d: number; t: number }[] = []
  for (let i = 1; i < ctx.steps.length; i++) {
    if (ctx.steps[i].contiguous) durations.push({ leg: ctx.steps[i].leadLeg, d: ctx.steps[i].timeS - ctx.steps[i - 1].timeS, t: ctx.steps[i].timeS })
  }
  const left = durations.filter((x) => x.leg === 'left').map((x) => x.d)
  const right = durations.filter((x) => x.leg === 'right').map((x) => x.d)
  if (left.length < 2 || right.length < 2) return null
  const pairs: [number, number][] = []
  for (let i = 1; i < durations.length; i++) {
    const a = durations[i - 1]
    const b = durations[i]
    if (a.leg !== b.leg) pairs.push(a.leg === 'left' ? [a.d, b.d] : [b.d, a.d])
  }
  const mL = mean(left)
  const mR = mean(right)
  const diff = Math.abs(mL - mR)
  const interval = ctx.analysis.sampleIntervalMs / 1000
  const longer = mL > mR ? 'left' : 'right'
  const agree = pairs.filter(([l, rr]) => (longer === 'left' ? l > rr : rr > l)).length / Math.max(1, pairs.length)
  const justified = diff >= 2 * interval && agree >= CONSISTENCY && pairs.length >= 2

  return {
    category: 'step-timing',
    title: 'Step rhythm: left vs right',
    measured: `Average time for steps landing with the left foot in front: ${fmt(mL)} (${left.length} steps); with the right foot in front: ${fmt(mR)} (${right.length} steps). Difference: ${fmt(diff)}. Frames were analyzed every ${fmt(interval)}.`,
    interval: { startS: ctx.steps[0].timeS, endS: ctx.steps[ctx.steps.length - 1].timeS },
    keyTimesS: durations.slice(0, 4).map((x) => s2(x.t)),
    whyItMatters: 'A consistent left/right rhythm difference can point to one leg pushing off or swinging through differently from the other.',
    confidence: capConfidence(justified && pairs.length >= 4 ? 'medium' : 'low', ctx.viewpoint),
    limitations: [
      `Step times can only be measured to within about ${fmt(interval)} at this sampling rate.`,
      'Step moments are taken from foot separation, not from actual ground contact.',
    ],
    interpretation: justified
      ? {
          justified: true,
          text: `Steps landing with the ${longer} foot in front took consistently longer than the steps before or after them. This may reflect a difference between your legs worth checking in slow motion.`,
        }
      : { justified: false, text: 'The left/right difference is within what the sampling rate and tracking can reliably detect.' },
    neededEvidence: justified
      ? ['A second recording to see whether the difference repeats.']
      : ['Record at 60 frames per second or more.', 'More consecutive steps in view.'],
    actionable: justified,
    priority: justified ? 75 : 15,
    degrees: [],
    seconds: [s2(mL), s2(mR), s2(diff), s2(interval)],
  }
}

/** Knee angles of the lead and rear leg compared between legs at the same point of the step (widest foot split). */
export function legSymmetryObservation(ctx: ObservationContext): Draft | null {
  const reliableSteps = ctx.steps.filter((s) => s.reliable)
  const leftLead = reliableSteps.filter((s) => s.leadLeg === 'left')
  const rightLead = reliableSteps.filter((s) => s.leadLeg === 'right')
  if (leftLead.length < 2 || rightLead.length < 2) return null
  const leadPairs = adjacentPairs(ctx.steps.map((s) => (s.reliable ? s : { ...s, leadKnee: null })), (e) => e.leadKnee)
  const rearPairs = adjacentPairs(ctx.steps.map((s) => (s.reliable ? s : { ...s, rearKnee: null })), (e) => e.rearKnee)
  const leadL = r(mean(leftLead.map((s) => s.leadKnee as number)))
  const leadR = r(mean(rightLead.map((s) => s.leadKnee as number)))
  const rearL = r(mean(rightLead.map((s) => s.rearKnee as number))) // left leg is the rear leg when right leads
  const rearR = r(mean(leftLead.map((s) => s.rearKnee as number)))

  const consistent = (pairs: [number, number][], sign: number) => pairs.length >= 2 && pairs.filter(([l, rr]) => Math.sign(l - rr) === sign).length / pairs.length >= CONSISTENCY
  const leadDiff = leadL - leadR
  const rearDiff = rearL - rearR
  const leadSig = Math.abs(leadDiff) >= KNEE_DIFF_DEG && consistent(leadPairs, Math.sign(leadDiff))
  const rearSig = Math.abs(rearDiff) >= KNEE_DIFF_DEG && consistent(rearPairs, Math.sign(rearDiff))
  const justified = (leadSig || rearSig) && ctx.viewpoint === 'side-on'

  const parts: string[] = []
  if (leadSig) parts.push(`your front knee was ${Math.abs(leadDiff)}° ${leadDiff > 0 ? 'straighter' : 'more bent'} when the left leg led than when the right leg led`)
  if (rearSig) parts.push(`your back knee was ${Math.abs(rearDiff)}° ${rearDiff > 0 ? 'straighter' : 'more bent'} on the left leg than on the right`)

  return {
    category: 'leg-symmetry',
    title: 'Left vs right leg at the same point of the step',
    measured:
      `At the widest foot split: front-knee angle averaged ${leadL}° when the left leg led (${leftLead.length} steps) and ${leadR}° when the right leg led (${rightLead.length} steps). ` +
      `Back-knee angle averaged ${rearL}° for the left leg and ${rearR}° for the right leg.`,
    interval: { startS: reliableSteps[0].timeS, endS: reliableSteps[reliableSteps.length - 1].timeS },
    keyTimesS: [s2(leftLead[0].timeS), s2(rightLead[0].timeS)],
    whyItMatters: 'Comparing each leg at the same moment of the step shows whether both legs move the same way, without mixing up different parts of the stride.',
    confidence: justified ? 'medium' : 'low',
    limitations: [
      ...viewpointLimit(ctx.viewpoint),
      'In a side-on video one leg is always farther from the camera and is tracked less accurately, which alone can create a left/right difference.',
      'The pose model can occasionally swap left and right legs in side-on footage.',
    ],
    interpretation: justified
      ? { justified: true, text: `Potential left/right difference: ${parts.join('; ')}. This was consistent across neighbouring steps, but should be confirmed before changing anything.` }
      : { justified: false, text: `The left/right differences are under ${KNEE_DIFF_DEG}° or not consistent from step to step, which is within normal 2D tracking error.` },
    neededEvidence: ['A second clip filmed from the opposite side, so the other leg is nearest the camera.'],
    actionable: false,
    priority: justified ? 65 : 10,
    degrees: [leadL, leadR, rearL, rearR, Math.abs(leadDiff), Math.abs(rearDiff)],
    seconds: [],
  }
}
