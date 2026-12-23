import { median } from '../analysis/summarizeAnalysis'
import type { AnalysisResult, FrameMeasurements } from '../types'
import { USABLE_MAX_YAW } from '../metrics/cameraAngle'
import { MAX_GAP_INTERVALS } from './signals'
import type { FrameSignal, Phase, SplitEvent } from './types'

/**
 * Limb speed relative to the hip (torso lengths per second) below which the
 * athlete is holding still. Pose jitter stays below it; the push doubles it within a frame or two.
 */
export const STILL_LIMB_SPEED = 3
/** Motion must persist for this long to count as movement. */
const SUSTAINED_MOTION_S = 0.1
/** A stationary start must last at least this long to be treated as a visible start position. */
const MIN_STATIC_START_S = 0.3
/** The first step follows the push within this time; a longer wait means the stillness was not the start. */
const MAX_PUSH_TO_STEP_S = 1
/** Within a held start position the torso stays this close to its final angle (degrees). */
const SET_LEAN_DRIFT = 8
/** Minimum foot separation (torso lengths) at the widest point of a step. */
export const MIN_SPLIT = 0.4
/** The feet must close by at least this much (torso lengths) between two steps. */
const MIN_SPREAD_DROP = 0.35
/** Two steps closer than this are physically implausible for sprinting and indicate tracking glitches (e.g. left/right swaps). */
export const MIN_STEP_S = 0.15
/** A gap longer than this between alternating splits means at least one step was missed (running steps are well under this). */
export const MAX_STEP_S = 0.6
/** A step this much longer than its neighbours means one was missed in between. */
const MISSED_STEP_RATIO = 1.6
/** Share of consecutive detected steps that must be directly connected for step-by-step analysis. */
const MIN_CONTIGUOUS_SHARE = 0.6
/** Steps 1..EARLY_STEP_COUNT are labelled "early steps". */
const EARLY_STEP_COUNT = 4

export interface Onset {
  /** Time of the push that starts the run, or null if the athlete is already moving at the start of the clip. */
  onsetS: number | null
  /** The held position right before the push: "set" in a block start. */
  staticStart: { startS: number; endS: number } | null
}

const NO_ONSET: Onset = { onsetS: null, staticStart: null }

/**
 * Finds the push that starts the run. A clip can also show the athlete walking
 * to the blocks or away after the run, so among the stretches of steps that
 * begin from a held position, the one with the most connected steps is the run.
 */
export function detectOnset(signals: FrameSignal[], steps: SplitEvent[]): Onset {
  if (!steps.length) return onsetBefore(signals, null)
  let best = NO_ONSET
  let bestCount = 0
  for (let i = 0; i < steps.length; i++) {
    if (steps[i].contiguous) continue
    let end = i + 1
    while (end < steps.length && steps[end].contiguous) end++
    const onset = onsetBefore(signals, steps[i])
    if (onset.onsetS !== null && end - i > bestCount) {
      best = onset
      bestCount = end - i
    }
  }
  return best
}

/**
 * The end of the last held position before `first` (or before the last movement
 * when no steps were found). Earlier movement, such as rising from "on your
 * marks" into "set", ends in stillness again and is not mistaken for the start.
 */
function onsetBefore(signals: FrameSignal[], first: SplitEvent | null): Onset {
  const speeds = signals.filter((s) => s.limbSpeed !== null)
  const still = (i: number) => (speeds[i].limbSpeed as number) <= STILL_LIMB_SPEED

  let last = speeds.length - 1
  if (first) {
    // Limbs slow down at the widest split, so search back from the feet passing each other before it.
    const before = signals.filter((s) => s.timeS >= first.timeS - MAX_STEP_S / 2 && s.timeS < first.timeS && s.footSpread !== null)
    const passing = before.length ? before.reduce((a, b) => ((b.footSpread as number) <= (a.footSpread as number) ? b : a)).timeS : first.timeS
    while (last >= 0 && speeds[last].timeS > passing) last--
  } else {
    // No steps: only movement that is still going on counts, so trailing stillness is skipped.
    while (last >= 0 && still(last)) last--
  }

  for (let end = last; end >= 1; end--) {
    // One slow sample can occur mid-stride, so a held position needs at least two in a row.
    if (!still(end) || !still(end - 1) || end + 1 >= speeds.length) continue
    const onsetS = speeds[end + 1].timeS
    if (first && first.timeS - onsetS > MAX_PUSH_TO_STEP_S) return NO_ONSET
    if (!first && speeds[last].timeS - onsetS < SUSTAINED_MOTION_S) continue
    const start = heldSince(speeds, end)
    if (onsetS - speeds[start].timeS >= MIN_STATIC_START_S) {
      return { onsetS, staticStart: { startS: start === 0 ? signals[0].timeS : speeds[start].timeS, endS: onsetS } }
    }
  }
  return NO_ONSET
}

/** First index of the position held until `end`: limbs still (single jittery samples allowed) and the torso at the same angle. */
function heldSince(speeds: FrameSignal[], end: number): number {
  const still = (i: number) => (speeds[i].limbSpeed as number) <= STILL_LIMB_SPEED
  const finalLeans = speeds.slice(Math.max(0, end - 4), end + 1).flatMap((s) => (s.torsoLean === null ? [] : [s.torsoLean]))
  const finalLean = finalLeans.length ? median(finalLeans) : null
  let start = end
  while (start > 0) {
    const lean = speeds[start - 1].torsoLean
    const settled = still(start - 1) || (start >= 2 && still(start - 2) && still(start))
    const sameAngle = finalLean === null || lean === null || Math.abs(lean - finalLean) <= SET_LEAN_DRIFT
    if (!settled || !sameAngle) break
    start--
  }
  return start
}

/** Drops steps taken before the push (such as walking to the blocks) and numbers the rest from the start. */
export function stepsFrom(steps: SplitEvent[], onsetS: number | null): SplitEvent[] {
  const run = onsetS === null ? steps : steps.filter((s) => s.timeS > onsetS)
  return run.map((s, i) => ({ ...s, step: i + 1, contiguous: i > 0 && s.contiguous }))
}

/**
 * Finds each step at its widest horizontal foot separation, which occurs once
 * per step at a similar point, so steps can be compared with each other.
 *
 * Detection uses the distance between the feet and not which foot is ahead:
 * pose models often mix up the legs of a sprinter, but the feet still pass each
 * other between two steps. The leading leg is then assigned to the whole run at
 * once, because left and right must alternate.
 */
export function detectSplitEvents(
  signals: FrameSignal[],
  measurements: FrameMeasurements[],
  analysis: AnalysisResult,
): SplitEvent[] {
  const maxGapS = Math.max((analysis.sampleIntervalMs * MAX_GAP_INTERVALS) / 1000, 0.1)
  const known = signals.filter((s) => s.footSpread !== null)

  // Split into stretches in which the feet are tracked without a gap.
  const segments: FrameSignal[][] = []
  for (const s of known) {
    const current = segments[segments.length - 1]
    const prev = current?.[current.length - 1]
    if (prev && s.timeS - prev.timeS <= maxGapS) current.push(s)
    else segments.push([s])
  }

  const peaks = segments.flatMap((seg) => spreadPeaks(seg).map((i, k) => ({ seg, i, first: k === 0 })))
  const durations = peaks.flatMap((p, k) => (p.first || k === 0 ? [] : [timeOf(p) - timeOf(peaks[k - 1])]))
  const typical = durations.length ? median(durations) : MAX_STEP_S
  const contiguous = peaks.map((p, k) => {
    if (p.first || k === 0) return false
    const d = timeOf(p) - timeOf(peaks[k - 1])
    return d <= MAX_STEP_S && d <= MISSED_STEP_RATIO * typical
  })
  const legs = assignLegs(peaks.map(leftAhead), contiguous)

  return peaks.map((p, k) => {
    const s = p.seg[p.i]
    const m = measurements[s.frameIndex]
    // Knees belong to whichever leg the model shows in front in this frame, even if its left/right label is wrong.
    const [lead, rear] = (s.footSplit as number) > 0 ? [m.leftKnee, m.rightKnee] : [m.rightKnee, m.leftKnee]
    const near = p.seg.slice(Math.max(0, p.i - 1), p.i + 2)
    const leans = near.flatMap((x) => (x.torsoLean === null ? [] : [x.torsoLean]))
    return {
      step: k + 1,
      timeS: s.timeS,
      frameIndex: s.frameIndex,
      leadLeg: legs[k],
      split: s.footSpread as number,
      leadKnee: lead.level === 'unavailable' ? null : lead.value,
      rearKnee: rear.level === 'unavailable' ? null : rear.value,
      torsoLean: leans.length && (s.cameraYaw ?? 0) <= USABLE_MAX_YAW ? median(leans) : null,
      cameraYaw: s.cameraYaw,
      reliable: lead.level === 'reliable' && rear.level === 'reliable' && s.torsoReliable,
      contiguous: contiguous[k],
    }
  })
}

const timeOf = (p: { seg: FrameSignal[]; i: number }) => p.seg[p.i].timeS

/** Evidence that the left foot leads around a peak: positive for left, negative for right. */
function leftAhead({ seg, i }: { seg: FrameSignal[]; i: number }): number {
  return seg.slice(Math.max(0, i - 1), i + 2).reduce((sum, s) => sum + (s.footSplit ?? 0), 0)
}

/** Gives every connected run of steps the alternating left/right order that best fits the evidence. */
function assignLegs(evidence: number[], contiguous: boolean[]): ('left' | 'right')[] {
  const legs: ('left' | 'right')[] = []
  let start = 0
  while (start < evidence.length) {
    let end = start + 1
    while (end < evidence.length && contiguous[end]) end++
    let leftFirst = 0
    for (let k = start; k < end; k++) leftFirst += (k - start) % 2 === 0 ? evidence[k] : -evidence[k]
    for (let k = start; k < end; k++) legs.push(((k - start) % 2 === 0) === leftFirst >= 0 ? 'left' : 'right')
    start = end
  }
  return legs
}

/** Indices where the feet are furthest apart, with a clear closing of the feet before and after. */
function spreadPeaks(seg: FrameSignal[]): number[] {
  const v = seg.map((s) => s.footSpread as number)
  const peaks: number[] = []
  let low = v[0]
  let best = -1
  for (let i = 0; i < v.length; i++) {
    if (best < 0) {
      low = Math.min(low, v[i])
      if (v[i] >= MIN_SPLIT && v[i] - low >= MIN_SPREAD_DROP) best = i
    } else if (v[i] > v[best]) {
      best = i
    } else if (v[best] - v[i] >= MIN_SPREAD_DROP) {
      const prev = peaks[peaks.length - 1]
      // Two peaks too close together are one step with a tracking glitch in it: keep the wider one.
      if (prev !== undefined && seg[best].timeS - seg[prev].timeS < MIN_STEP_S) {
        if (v[best] > v[prev]) peaks[peaks.length - 1] = best
      } else {
        peaks.push(best)
      }
      low = v[i]
      best = -1
    }
  }
  return peaks
}

/** The unbroken run of steps that begins with the first one. */
export function openingRun(steps: SplitEvent[]): SplitEvent[] {
  const end = steps.findIndex((s, i) => i > 0 && !s.contiguous)
  return end < 0 ? steps : steps.slice(0, end)
}

/**
 * Whether detected steps form a plausible, connected rhythm. Real sprint steps
 * follow each other with fairly regular durations; fragmented or erratic
 * sequences mean the foot tracking is not trustworthy (missed steps, or
 * left/right leg swaps by the pose model).
 */
export function stepRhythmConsistent(steps: SplitEvent[]): boolean {
  if (steps.length < 2) return true
  const connected = steps.slice(1).filter((s) => s.contiguous).length
  if (steps.length >= 3 && connected / (steps.length - 1) < MIN_CONTIGUOUS_SHARE) return false
  const durations: number[] = []
  for (let i = 1; i < steps.length; i++) if (steps[i].contiguous) durations.push(steps[i].timeS - steps[i - 1].timeS)
  if (durations.length < 2) return true
  const sorted = [...durations].sort((x, y) => x - y)
  const med = sorted[sorted.length >> 1]
  const outliers = durations.filter((d) => Math.abs(d - med) > 0.4 * med).length
  return outliers / durations.length <= 0.25
}

export function buildPhases(onset: Onset, steps: SplitEvent[], clipStartS: number, clipEndS: number): Phase[] {
  const phases: Phase[] = []
  if (onset.staticStart) phases.push({ kind: 'set', label: 'Start position', ...onset.staticStart })
  if (onset.onsetS !== null) {
    const firstStep = steps[0]?.timeS
    phases.push({ kind: 'push-off', label: 'First movement / push-off', startS: onset.onsetS, endS: firstStep ?? Math.min(clipEndS, onset.onsetS + 0.5) })
  } else {
    phases.push({ kind: 'in-motion', label: 'Already moving (no start visible)', startS: clipStartS, endS: steps[0]?.timeS ?? clipEndS })
  }
  if (steps.length > 0) {
    const early = steps.slice(0, EARLY_STEP_COUNT)
    phases.push({ kind: 'early-steps', label: `Steps 1–${early.length}`, startS: early[0].timeS, endS: early[early.length - 1].timeS })
    if (steps.length > EARLY_STEP_COUNT) {
      phases.push({ kind: 'later-steps', label: `Steps ${EARLY_STEP_COUNT + 1}–${steps.length}`, startS: steps[EARLY_STEP_COUNT].timeS, endS: clipEndS })
    }
  }
  return phases
}
