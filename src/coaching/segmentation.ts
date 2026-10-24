import type { AnalysisResult, FrameMeasurements } from '../types'
import { MAX_GAP_INTERVALS } from './signals'
import type { FrameSignal, Phase, SplitEvent } from './types'

/**
 * Limb speed relative to the hip (torso lengths per second) above which the
 * athlete is considered to be moving. Pose jitter on a still athlete stays well
 * below this; sprinting limbs move several times faster.
 */
export const ONSET_LIMB_SPEED = 1.5
/** Motion must persist for this many consecutive samples to count as onset. */
const ONSET_SUSTAIN_SAMPLES = 3
/** A stationary start must last at least this long to be treated as a visible set position. */
const MIN_STATIC_START_S = 0.3
/** Minimum foot separation (torso lengths) for a split to count as a step. */
export const MIN_SPLIT = 0.4
/** Hysteresis band (torso lengths): a foot only counts as "ahead" beyond this, so jitter around a crossing is ignored. */
const HYSTERESIS = 0.3
/** Two steps closer than this are physically implausible for sprinting and indicate tracking glitches (e.g. left/right swaps). */
export const MIN_STEP_S = 0.15
/** A gap longer than this between alternating splits means at least one step was missed (running steps are well under this). */
export const MAX_STEP_S = 0.6
/** Share of consecutive detected steps that must be directly connected for step-by-step analysis. */
const MIN_CONTIGUOUS_SHARE = 0.6
/** Steps 1..EARLY_STEP_COUNT are labelled "early steps". */
const EARLY_STEP_COUNT = 4

export interface Onset {
  /** Time of first sustained movement, or null if the athlete is already moving at the start of the clip. */
  onsetS: number | null
  staticStart: { startS: number; endS: number } | null
}

export function detectOnset(signals: FrameSignal[]): Onset {
  const speeds = signals.filter((s) => s.limbSpeed !== null)
  if (speeds.length < ONSET_SUSTAIN_SAMPLES + 2) return { onsetS: null, staticStart: null }
  for (let i = 0; i + ONSET_SUSTAIN_SAMPLES <= speeds.length; i++) {
    const run = speeds.slice(i, i + ONSET_SUSTAIN_SAMPLES)
    if (run.every((s) => (s.limbSpeed as number) >= ONSET_LIMB_SPEED)) {
      const onsetS = speeds[i].timeS
      const startS = signals[0].timeS
      // Already moving from (nearly) the first sample: no visible set position.
      if (onsetS - startS < MIN_STATIC_START_S) return { onsetS: null, staticStart: null }
      return { onsetS, staticStart: { startS, endS: onsetS } }
    }
  }
  // Never moved enough: athlete stationary throughout (or tracking too poor to tell).
  return { onsetS: null, staticStart: null }
}

/**
 * Finds moments of maximum horizontal foot separation. Between two crossings
 * of the feet, the separation peaks once per step, at a similar point of every
 * step — so events with the same lead leg are comparable ("equivalent phase").
 */
export function detectSplitEvents(
  signals: FrameSignal[],
  measurements: FrameMeasurements[],
  analysis: AnalysisResult,
  fromS: number,
): SplitEvent[] {
  const maxGapS = (analysis.sampleIntervalMs * MAX_GAP_INTERVALS) / 1000
  const usable = signals.filter((s) => s.timeS >= fromS)

  // Split into contiguous tracking segments where foot separation is known.
  const segments: FrameSignal[][] = []
  let current: FrameSignal[] = []
  for (const s of usable) {
    const prev = current[current.length - 1]
    if (s.footSplit === null || (prev && s.timeS - prev.timeS > maxGapS)) {
      if (current.length) segments.push(current)
      current = s.footSplit === null ? [] : [s]
      continue
    }
    current.push(s)
  }
  if (current.length) segments.push(current)

  const events: SplitEvent[] = []
  for (const seg of segments) {
    const peaks = segmentPeaks(seg)
    let segmentFirst = true
    for (const p of peaks) {
      const leadLeg = (p.footSplit as number) > 0 ? 'left' : 'right'
      const m = measurements[p.frameIndex]
      const lead = leadLeg === 'left' ? m.leftKnee : m.rightKnee
      const rear = leadLeg === 'left' ? m.rightKnee : m.leftKnee
      const prev = events[events.length - 1]
      events.push({
        step: events.length + 1,
        timeS: p.timeS,
        frameIndex: p.frameIndex,
        leadLeg,
        split: Math.abs(p.footSplit as number),
        leadKnee: lead.level === 'unavailable' ? null : lead.value,
        rearKnee: rear.level === 'unavailable' ? null : rear.value,
        torsoLean: p.torsoLean,
        reliable: lead.level === 'reliable' && rear.level === 'reliable' && p.torsoReliable,
        contiguous: !segmentFirst && !!prev && prev.leadLeg !== leadLeg && !p.afterDiscard && p.timeS - prev.timeS <= MAX_STEP_S,
      })
      segmentFirst = false
    }
  }
  return events
}

/**
 * Peaks of |foot split| between hysteresis-confirmed crossings in one
 * contiguous segment. Only halves bounded by real crossings on both sides are
 * kept (so peaks aren't truncated), and implausibly short steps are discarded.
 */
function segmentPeaks(seg: FrameSignal[]): (FrameSignal & { afterDiscard: boolean })[] {
  type Half = { side: 1 | -1; start: number; end: number }
  const halves: Half[] = []
  let side: 0 | 1 | -1 = 0
  for (let i = 0; i < seg.length; i++) {
    const v = seg[i].footSplit as number
    const next: 0 | 1 | -1 = v > HYSTERESIS ? 1 : v < -HYSTERESIS ? -1 : side
    if (next !== side && next !== 0) {
      if (halves.length) halves[halves.length - 1].end = i - 1
      halves.push({ side: next, start: i, end: seg.length - 1 })
      side = next
    }
  }
  // Drop the first and last halves: they may be cut off by the segment boundary.
  const bounded = halves.slice(1, -1)
  const peaks: (FrameSignal & { afterDiscard: boolean })[] = []
  for (const h of bounded) {
    let best = h.start
    for (let k = h.start; k <= h.end; k++) if (Math.abs(seg[k].footSplit as number) > Math.abs(seg[best].footSplit as number)) best = k
    if (Math.abs(seg[best].footSplit as number) >= MIN_SPLIT) peaks.push({ ...seg[best], afterDiscard: false })
  }
  // Remove pairs of steps that are implausibly close together; the next step is then not contiguous.
  const kept: (FrameSignal & { afterDiscard: boolean })[] = []
  let discardPending = false
  for (let i = 0; i < peaks.length; i++) {
    const p = peaks[i]
    const nextP = peaks[i + 1]
    if (nextP && nextP.timeS - p.timeS < MIN_STEP_S) {
      i++ // skip both
      discardPending = true
      continue
    }
    const prevKept = kept[kept.length - 1]
    if (prevKept && p.timeS - prevKept.timeS < MIN_STEP_S) {
      discardPending = true
      continue
    }
    kept.push({ ...p, afterDiscard: discardPending })
    discardPending = false
  }
  return kept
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
