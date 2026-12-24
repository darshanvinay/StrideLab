import { median } from '../analysis/summarizeAnalysis'
import { SIDE_ON_MAX_YAW, USABLE_MAX_YAW } from '../metrics/cameraAngle'
import type { FrameMeasurements } from '../types'
import { assessAcceleration, DRIVE_STEPS, SUDDEN_RISE } from './accelerationPlan'
import { FINALISTS, LIBRARY, type EntryId } from './library'
import { openingRun, type Onset } from './segmentation'
import type { CoachingPlan, Confidence, FrameSignal, PlanStrength, SplitEvent } from './types'

/** Torso lean from vertical beyond which a still position counts as a crouched start. */
const CROUCHED_LEAN = 80
/**
 * A value is only called different from the finalists when it is further from
 * their average than their own spread plus typical 2D pose error allows.
 */
const HIPS_LOW = 5
const HIPS_HIGH = 36
const FRONT_KNEE_OPEN = 115
const FRONT_KNEE_CLOSED = 75
/** Studies report 90° to 136° for fast sprinters; the margin allows for a pose model that can read this knee 10° to 20° too straight, as hand checks of a real clip showed. */
const REAR_KNEE_OPEN = 146
/** Torso above horizontal: finalists leave the first step at about 43°. */
const FIRST_STEPS_UPRIGHT = 60
/** Torso above horizontal up to which later steps still show a clear forward lean. */
const HELD_LEAN = 65

const round = Math.round
const at = (t: number) => round(t * 100) / 100

interface SetPosition {
  yaw: number | null
  lean: number | null
  hipsAboveShoulders: number | null
  frontKnee: number | null
  rearKnee: number | null
  keyTimeS: number
}

export interface Finding {
  id: EntryId
  observed: string
  degrees: number[]
  confidence: Confidence
  keyTimesS: number[]
  experiment?: boolean
}

export interface PlanInput {
  signals: FrameSignal[]
  measurements: FrameMeasurements[]
  onset: Onset
  /** Steps, or an empty list when step tracking was not trustworthy. */
  steps: SplitEvent[]
  /** True when the athlete told us, or the clip shows, that this is an acceleration. */
  accelerating: boolean
}

function knownMedian(values: (number | null | undefined)[], min = 3): number | null {
  const known = values.filter((v): v is number => v != null)
  return known.length >= min ? median(known) : null
}

function setPosition({ signals, measurements, onset, steps }: PlanInput): SetPosition | null {
  const held = onset.staticStart
  if (!held) return null
  const frames = signals.filter((s) => s.timeS >= held.startS && s.timeS < held.endS)
  if (!frames.length) return null
  const yaw = knownMedian(frames.map((f) => f.cameraYaw))
  // The torso angle is corrected for the camera; it is read here even when the angle is too large to coach from.
  const lean = knownMedian(frames.map((f) => f.torsoLean))
  const split = knownMedian(frames.map((f) => f.footSplit))
  // The rear leg takes the first step, so the front foot in the blocks is the other one.
  const front = steps[0] ? (steps[0].leadLeg === 'left' ? 'right' : 'left') : split === null ? null : split > 0 ? 'left' : 'right'
  const knee = (leg: 'left' | 'right') =>
    knownMedian(
      frames.map((f) => {
        const m = measurements[f.frameIndex][leg === 'left' ? 'leftKnee' : 'rightKnee']
        return m.level === 'unavailable' ? null : m.value
      }),
    )
  return {
    yaw,
    lean,
    hipsAboveShoulders: lean === null ? null : lean - 90,
    frontKnee: front && knee(front),
    rearKnee: front && knee(front === 'left' ? 'right' : 'left'),
    keyTimeS: at(frames[Math.floor(frames.length * 0.75)].timeS),
  }
}

/** Compares the held position in the blocks with published values. */
function assessSet(set: SetPosition): { findings: Finding[]; strengths: PlanStrength[] } {
  const findings: Finding[] = []
  const strengths: PlanStrength[] = []
  const hips = set.hipsAboveShoulders === null ? null : round(set.hipsAboveShoulders)
  const front = set.frontKnee === null ? null : round(set.frontKnee)
  const rear = set.rearKnee === null ? null : round(set.rearKnee)
  const keyTimesS = [set.keyTimeS]
  const ref = FINALISTS

  if (hips !== null) {
    const slope = hips >= 0 ? `your back sloped down ${hips}° from hips to shoulders` : `your shoulders were higher than your hips by ${-hips}°`
    const compare = `World 60 m finalists averaged ${ref.setHipsAboveShoulders.mean}°, with the hips higher.`
    const degrees = [Math.abs(hips), ref.setHipsAboveShoulders.mean]
    if (hips < HIPS_LOW) findings.push({ id: 'hips-low', observed: `In “set”, ${slope}. ${compare}`, degrees, confidence: 'medium', keyTimesS })
    else if (hips > HIPS_HIGH) findings.push({ id: 'hips-high', observed: `In “set”, ${slope}. ${compare}`, degrees, confidence: 'medium', keyTimesS })
    else if (Math.abs(hips - ref.setHipsAboveShoulders.mean) <= 2 * ref.setHipsAboveShoulders.sd)
      strengths.push({ title: 'Hip height in “set”', text: `Your hips were above your shoulders, with your back sloping ${hips}°. ${compare} Keep this position.`, keyTimesS, degrees })
  }
  if (front !== null) {
    const compare = `World 60 m finalists averaged ${ref.setFrontKnee.mean}°.`
    const degrees = [front, ref.setFrontKnee.mean]
    const observed = `In “set”, your front knee was bent to about ${front}°. ${compare}`
    if (front > FRONT_KNEE_OPEN) findings.push({ id: 'front-knee-open', observed, degrees, confidence: 'medium', keyTimesS })
    else if (front < FRONT_KNEE_CLOSED) findings.push({ id: 'front-knee-closed', observed, degrees, confidence: 'medium', keyTimesS })
    else if (Math.abs(front - ref.setFrontKnee.mean) <= 2 * ref.setFrontKnee.sd)
      strengths.push({ title: 'Front knee ready to push', text: `Your front knee was at about ${front}°. ${compare} That leaves room for a long push.`, keyTimesS, degrees })
  }
  if (rear !== null && rear > REAR_KNEE_OPEN) {
    findings.push({
      id: 'rear-knee-open',
      observed: `In “set”, your back knee looked fairly straight, at about ${rear}° (180° is fully straight). World 60 m finalists averaged ${ref.setRearKnee.mean}°. StrideLab can read this knee 10° to 20° too straight, so your real angle may be smaller.`,
      degrees: [rear, 180, 10, 20, ref.setRearKnee.mean],
      confidence: 'low',
      keyTimesS,
      experiment: true,
    })
  }
  return { findings, strengths }
}

/** Looks at how the torso comes up over the first steps. Angles here are above horizontal, as coaches describe them. */
function assessSteps(steps: SplitEvent[], fromStart: boolean): { findings: Finding[]; strengths: PlanStrength[] } {
  const findings: Finding[] = []
  const strengths: PlanStrength[] = []
  const opening = openingRun(steps)
    .filter((s) => s.torsoLean !== null)
    .map((s) => ({ step: s.step, timeS: at(s.timeS), up: round(90 - (s.torsoLean as number)) }))
  const drive = opening.filter((s) => s.step <= DRIVE_STEPS)

  if (fromStart && drive.length >= 2 && drive[0].step <= 2) {
    const early = drive.filter((s) => s.step <= 2)
    const rises = drive.slice(1).map((s, i) => ({ from: drive[i], to: s, by: s.up - drive[i].up }))
    const biggest = rises.reduce((a, b) => (b.by > a.by ? b : a))
    const first = drive[0]
    const last = drive[drive.length - 1]
    if (early.every((s) => s.up > FIRST_STEPS_UPRIGHT)) {
      findings.push({
        id: 'stands-up-early',
        observed: `By step ${first.step}, your torso was already ${first.up}° above horizontal (90° is upright). World 60 m finalists were at about ${FINALISTS.firstStepTorso.mean}° when they left the first step.`,
        degrees: [first.up, 90, FINALISTS.firstStepTorso.mean],
        confidence: 'medium',
        keyTimesS: early.map((s) => s.timeS),
      })
    } else if (biggest.by >= SUDDEN_RISE && biggest.by >= 0.5 * (last.up - first.up)) {
      findings.push({
        id: 'sudden-rise',
        observed: `Your torso came up ${biggest.by}° between steps ${biggest.from.step} and ${biggest.to.step}, more than between your other steps.`,
        degrees: [biggest.by],
        confidence: 'medium',
        keyTimesS: [biggest.from.timeS, biggest.to.timeS],
      })
    } else if (drive.length >= 3 && last.up > first.up && last.up <= FIRST_STEPS_UPRIGHT) {
      strengths.push({
        title: 'Patient rise out of the blocks',
        text: `Your torso went from ${first.up}° above horizontal at step ${first.step} to ${last.up}° at step ${last.step}, without a sudden jump. That keeps your push going backward.`,
        keyTimesS: [first.timeS, last.timeS],
        degrees: [first.up, last.up],
      })
    }
  }

  // A lean that lasts beyond the first steps can be judged even when the start itself could not be.
  if (!strengths.length && !findings.length) {
    const later = steps.filter((s) => s.torsoLean !== null).map((s) => ({ step: s.step, timeS: at(s.timeS), up: round(90 - (s.torsoLean as number)) }))
    const start = later.findIndex((s) => s.up <= HELD_LEAN)
    let end = start
    while (start >= 0 && end + 1 < later.length && later[end + 1].step === later[end].step + 1 && later[end + 1].up <= HELD_LEAN) end++
    if (start >= 0 && end - start >= 3) {
      const held = later.slice(start, end + 1)
      const ups = held.map((s) => s.up)
      const [lo, hi] = [Math.min(...ups), Math.max(...ups)]
      strengths.push({
        title: 'You hold your forward lean',
        text: `From step ${held[0].step} to step ${held[held.length - 1].step}, your torso stayed between ${lo}° and ${hi}° above horizontal (90° is upright), so you kept leaning into your acceleration.`,
        keyTimesS: [held[0].timeS, held[held.length - 1].timeS],
        degrees: [lo, hi, 90],
      })
    }
  }
  return { findings, strengths }
}

/** Clear differences first, in the order they happen after the first steps; tests with mixed research last. */
const ORDER: EntryId[] = [
  'stands-up-early',
  'sudden-rise',
  'hips-low',
  'hips-high',
  'front-knee-open',
  'front-knee-closed',
  'upright-too-soon',
  'bent-too-long',
  'slow-step-rate',
  'rear-knee-open',
]

/**
 * Turns the measurements of a start into one thing to work on, with a cue, a
 * drill and a check for next time. When nothing differs clearly, or the camera
 * hides it, the plan is a practice session and never an invented fault.
 */
export function buildStartPlan(input: PlanInput): CoachingPlan | null {
  const set = setPosition(input)
  const crouched = set?.lean != null && set.lean >= CROUCHED_LEAN
  if (!set && !input.accelerating) return null

  const notJudged: string[] = []
  const findings: Finding[] = []
  const strengths: PlanStrength[] = []
  let filmAgain: string | null = null

  if (set && crouched) {
    if (set.yaw !== null && set.yaw > USABLE_MAX_YAW) {
      notJudged.push(`Your “set” position: the camera was about ${round(set.yaw / 5) * 5}° away from a straight side view, and that bends every angle.`)
      filmAgain = 'Film your next start straight from the side, level with the blocks and at hip height. Then StrideLab can judge your “set” position and first steps.'
    } else {
      const usable = set.yaw === null || set.yaw <= SIDE_ON_MAX_YAW ? set : { ...set, frontKnee: null, rearKnee: null }
      if (usable !== set) notJudged.push('Your knee angles in “set”: the camera was not quite side-on.')
      const result = assessSet(usable)
      findings.push(...result.findings)
      strengths.push(...result.strengths)
    }
  }

  const steps = assessSteps(input.steps, !!set)
  const later = assessAcceleration(input.steps, !!set)
  findings.push(...steps.findings, ...later.findings)
  strengths.push(...steps.strengths, ...later.strengths)
  if (set && !input.steps.some((s) => s.step <= 2 && s.torsoLean !== null)) {
    notJudged.push(input.steps.length ? 'Your body angle in the first two steps: the camera angle or tracking did not allow it.' : 'Your first steps: they could not be tracked reliably.')
  }

  findings.sort((a, b) => ORDER.indexOf(a.id) - ORDER.indexOf(b.id))
  const top = findings[0]
  const id: EntryId = top?.id ?? (crouched ? 'build-start' : 'build-acceleration')
  const entry = LIBRARY[id]
  return {
    kind: !top ? 'build' : top.experiment ? 'experiment' : 'fix',
    entryId: id,
    title: entry.title,
    observed: top?.observed ?? (notJudged.length ? 'Nothing StrideLab could measure needs fixing, but part of your start could not be judged.' : 'Nothing in this clip was clearly different from the reference sprinters.'),
    likelyCause: top ? entry.likelyCause : null,
    whyItMatters: entry.whyItMatters,
    cue: entry.cue,
    drill: entry.drill,
    nextCheck: entry.nextCheck,
    confidence: top?.confidence ?? null,
    keyTimesS: top?.keyTimesS ?? [],
    degrees: [...new Set([...(top?.degrees ?? []), ...strengths.flatMap((s) => s.degrees)])],
    sources: entry.sources,
    strengths,
    notJudged,
    filmAgain,
  }
}
