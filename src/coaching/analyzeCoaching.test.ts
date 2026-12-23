import { describe, expect, it } from 'vitest'
import { computeAllMeasurements } from '../metrics/measurements'
import type { AnalysisResult } from '../types'
import { syntheticRunner, type RunnerOptions } from './__fixtures__/syntheticRunner'
import { analyzeCoaching } from './analyzeCoaching'
import { isProgressiveTorsoRise } from './observations'
import { stepRhythmConsistent } from './segmentation'
import type { ContextPhase, SplitEvent } from './types'

function run(opts: RunnerOptions, phase: ContextPhase = 'unsure') {
  const analysis: AnalysisResult = syntheticRunner(opts)
  return analyzeCoaching(analysis, computeAllMeasurements(analysis.frames, analysis.videoWidth, analysis.videoHeight), phase)
}
const obs = (r: ReturnType<typeof run>, cat: string) => r.observations.find((o) => o.category === cat)

describe('start and phase segmentation', () => {
  const r = run({ onsetS: 0.6, durationS: 3, lean: (t) => Math.max(20, 50 - 15 * t) })

  it('detects a stationary start and the first movement', () => {
    expect(r.assessability.staticStartVisible).toBe(true)
    expect(r.assessability.movementOnsetS).toBeGreaterThanOrEqual(0.55)
    expect(r.assessability.movementOnsetS).toBeLessThanOrEqual(0.7)
    expect(r.phases.map((p) => p.kind)).toEqual(['set', 'push-off', 'early-steps', 'later-steps'])
  })

  it('finds alternating steps after the start', () => {
    expect(r.steps.length).toBeGreaterThanOrEqual(6)
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i].leadLeg).not.toBe(r.steps[i - 1].leadLeg)
    expect(r.steps[0].timeS).toBeGreaterThan(0.6)
  })

  it('describes the start position as facts only', () => {
    const start = obs(r, 'start-position')!
    expect(start.measured).toMatch(/about 50° from vertical/)
    expect(start.interpretation.justified).toBe(false)
    expect(start.actionable).toBe(false)
  })

  it('recognizes a gradual torso rise in acceleration as a supported observation', () => {
    const torso = obs(r, 'torso-progression')!
    expect(torso.interpretation.justified).toBe(true)
    expect(torso.interpretation.text).toMatch(/gradual/)
    expect(torso.actionable).toBe(false)
    expect(r.personalizedCoachingPossible).toBe(true)
  })

  it('never reports whole-clip medians or ranges as findings', () => {
    for (const o of r.observations) expect(o.measured).not.toMatch(/median|range of motion/i)
  })
})

describe('torso progression rules', () => {
  it('flags an abrupt rise as the top, actionable observation', () => {
    const r = run({ onsetS: 0.5, durationS: 3, lean: (t) => (t < 0.9 ? 45 : 20) })
    const top = r.observations[0]
    expect(top.category).toBe('torso-progression')
    expect(top.interpretation.justified).toBe(true)
    expect(top.actionable).toBe(true)
    expect(top.keyTimesS).toHaveLength(2)
  })

  it('does not interpret torso changes when the race phase is unknown and no start is visible', () => {
    const r = run({ onsetS: 0, durationS: 3, lean: (t) => 40 - 8 * t })
    expect(r.assessability.staticStartVisible).toBe(false)
    const torso = obs(r, 'torso-progression')!
    expect(torso.interpretation.justified).toBe(false)
    expect(torso.neededEvidence.join(' ')).toMatch(/start/i)
    expect(r.assessability.recordingAdvice.join(' ')).toMatch(/1–2 seconds before/)
  })

  it('uses the athlete-reported phase but says so', () => {
    const r = run({ onsetS: 0, durationS: 3, lean: (t) => 40 - 8 * t }, 'acceleration')
    const torso = obs(r, 'torso-progression')!
    expect(torso.interpretation.justified).toBe(true)
    expect(torso.limitations.join(' ')).toMatch(/what you selected/)
  })

  it('does not judge torso angle at max velocity', () => {
    const r = run({ onsetS: 0, durationS: 3, lean: () => 12 }, 'max-velocity')
    expect(obs(r, 'torso-progression')!.interpretation.justified).toBe(false)
    expect(r.assessability.recordingAdvice.join(' ')).not.toMatch(/before you move/)
  })

  it('supports a progressive overall rise when individual changes fall between the gradual and abrupt thresholds', () => {
    const changes = [9, -1, 3, -4, 10, -2, 3, 4]
    const risingShare = changes.filter((change) => change >= 0).length / changes.length
    expect(isProgressiveTorsoRise(22, 10, risingShare)).toBe(true)
  })
})

describe('left/right comparisons at equivalent phases', () => {
  it('reports a consistent step-timing difference when it exceeds the sampling resolution', () => {
    const r = run({ onsetS: 0, durationS: 4, timingAsymmetry: 0.3, lean: () => 15 }, 'max-velocity')
    const timing = obs(r, 'step-timing')!
    expect(timing.interpretation.justified).toBe(true)
    expect(timing.interpretation.text).toMatch(/left foot in front took consistently longer/)
  })

  it('does not report even rhythm as a difference', () => {
    const r = run({ onsetS: 0, durationS: 4, lean: () => 15 }, 'max-velocity')
    expect(obs(r, 'step-timing')!.interpretation.justified).toBe(false)
  })

  it('treats a small timing difference as noise at low frame rates', () => {
    const r = run({ fps: 15, onsetS: 0, durationS: 4, timingAsymmetry: 0.08, lean: () => 15 }, 'max-velocity')
    const timing = obs(r, 'step-timing')
    if (timing) expect(timing.interpretation.justified).toBe(false)
    expect(r.assessability.cannotAssess.join(' ')).toMatch(/Step timing is only accurate/)
  })

  it('reports a consistent knee difference at the same point of the step', () => {
    const r = run({ onsetS: 0, durationS: 4, kneeBend: { left: 0.07, right: 0.03 }, lean: () => 15 }, 'max-velocity')
    const sym = obs(r, 'leg-symmetry')!
    expect(sym.interpretation.justified).toBe(true)
    expect(sym.limitations.join(' ')).toMatch(/farther from the camera/)
    expect(sym.actionable).toBe(false)
  })

  it('does not report symmetric legs as different', () => {
    const r = run({ onsetS: 0, durationS: 4, lean: () => 15 }, 'max-velocity')
    expect(obs(r, 'leg-symmetry')!.interpretation.justified).toBe(false)
  })
})

describe('robust step detection on noisy tracking', () => {
  it('ignores jitter around foot crossings', () => {
    const r = run({ onsetS: 0, durationS: 4, ankleNoise: 0.03, lean: () => 15 }, 'max-velocity')
    // 4 steps/s over ~4 s, minus the cut-off halves at the clip edges.
    expect(r.steps.length).toBeGreaterThanOrEqual(13)
    expect(r.steps.length).toBeLessThanOrEqual(16)
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i].timeS - r.steps[i - 1].timeS).toBeGreaterThanOrEqual(0.15)
    expect(r.assessability.stepTrackingConsistent).toBe(true)
  })

  it('does not count brief left/right label swaps as steps', () => {
    const swaps: [number, number][] = [[1.0, 1.07], [2.03, 2.1], [3.0, 3.07]]
    const r = run({ onsetS: 0, durationS: 4, legSwaps: swaps, lean: () => 15 }, 'max-velocity')
    for (let i = 1; i < r.steps.length; i++) expect(r.steps[i].timeS - r.steps[i - 1].timeS).toBeGreaterThanOrEqual(0.15)
  })

  const steps = (times: number[]): SplitEvent[] =>
    times.map((timeS, i) => ({
      step: i + 1,
      timeS,
      frameIndex: i,
      leadLeg: i % 2 ? 'right' : 'left',
      split: 1,
      leadKnee: 150,
      rearKnee: 140,
      torsoLean: 20,
      cameraYaw: 0,
      reliable: true,
      contiguous: i > 0,
    }))

  it('accepts a regular rhythm, including a left/right timing difference', () => {
    expect(stepRhythmConsistent(steps([0, 0.25, 0.5, 0.75, 1.0, 1.25]))).toBe(true)
    expect(stepRhythmConsistent(steps([0, 0.3, 0.5, 0.8, 1.0, 1.3, 1.5]))).toBe(true)
  })

  it('rejects a fragmented sequence where steps were missed', () => {
    // Only 2 of 6 consecutive pairs are directly connected; the rest had missed steps in between.
    const connected = [false, true, false, false, true, false, false]
    const fragmented = steps([0, 0.3, 1.07, 1.97, 2.43, 3.1, 3.7]).map((s, i) => ({ ...s, contiguous: connected[i] }))
    expect(stepRhythmConsistent(fragmented)).toBe(false)
  })

  it('rejects an erratic rhythm typical of left/right leg swaps', () => {
    expect(stepRhythmConsistent(steps([0, 0.25, 0.42, 0.95, 1.12, 1.6, 1.78, 2.4]))).toBe(false)
  })
})

describe('poor or insufficient footage', () => {
  it('rejects torso geometry where the tracked shoulders fall below the hips', () => {
    const analysis = syntheticRunner({ onsetS: 0.6, durationS: 2 })
    const frame = analysis.frames.find((f) => f.timeMs >= 900 && f.landmarks)!
    frame.landmarks![11].y = frame.landmarks![23].y + 0.05
    frame.landmarks![12].y = frame.landmarks![24].y + 0.05
    const r = analyzeCoaching(analysis, computeAllMeasurements(analysis.frames, analysis.videoWidth, analysis.videoHeight), 'unsure')
    const push = obs(r, 'push-off')!
    expect(push.degrees.every((d) => d < 90)).toBe(true)
  })

  it('refuses step analysis from a front-on view', () => {
    const r = run({ onsetS: 0, durationS: 3, view: 'front', travelSpeed: 0 })
    expect(r.assessability.viewpoint).toBe('front-or-back')
    expect(r.assessability.canSegmentPhases).toBe(false)
    expect(r.personalizedCoachingPossible).toBe(false)
    expect(r.assessability.recordingAdvice.join(' ')).toMatch(/Film from the side/)
  })

  it('skips comparisons when landmarks are only low-confidence', () => {
    const r = run({ onsetS: 0, durationS: 4, visibility: { left: 0.5, right: 0.5 }, kneeBend: { left: 0.07, right: 0.03 } }, 'max-velocity')
    expect(obs(r, 'leg-symmetry')).toBeUndefined()
    expect(r.steps.every((s) => !s.reliable)).toBe(true)
  })

  it('handles missing ankles without treating the gap as a step', () => {
    const r = run({ onsetS: 0, durationS: 4, ankleGaps: [[1.5, 2.0]], lean: () => 15 }, 'max-velocity')
    expect(r.steps.some((s) => s.timeS >= 1.5 && s.timeS < 2.0)).toBe(false)
    const afterGap = r.steps.find((s) => s.timeS >= 2.0)!
    expect(afterGap.contiguous).toBe(false)
  })

  it('handles a camera that pans with the athlete', () => {
    const r = run({ onsetS: 0, durationS: 3, travelSpeed: 0, lean: () => 15 }, 'max-velocity')
    expect(r.assessability.directionSource).toBe('facing')
    expect(r.assessability.cameraFollowsAthlete).toBe(true)
    expect(r.steps.length).toBeGreaterThanOrEqual(4)
  })

  it('works for athletes running right-to-left', () => {
    const r = run({ onsetS: 0.6, durationS: 3, direction: -1, lean: (t) => Math.max(20, 50 - 15 * t) })
    expect(r.assessability.direction).toBe(-1)
    expect(obs(r, 'torso-progression')!.interpretation.justified).toBe(true)
  })

  it('returns honest advice when no pose is usable', () => {
    const r = run({ durationS: 2, poseGaps: [[0, 2]] })
    expect(r.observations).toHaveLength(0)
    expect(r.personalizedCoachingPossible).toBe(false)
    expect(r.assessability.recordingAdvice.length).toBeGreaterThan(0)
  })

  it('handles a stationary athlete (no movement) without inventing steps', () => {
    const r = run({ onsetS: 10, durationS: 2 })
    expect(r.steps).toHaveLength(0)
    expect(r.assessability.movementOnsetS).toBeNull()
  })

  it('describes movement without claiming a first step when none is detected', () => {
    const r = run({ fps: 15, onsetS: 0.6, durationS: 1.1, ankleGaps: [[0.6, 1.1]] })
    const push = obs(r, 'push-off')!
    expect(r.steps).toHaveLength(0)
    expect(push.title).toBe('First visible movement')
    expect(push.measured).not.toMatch(/first wide split/)
    expect(r.assessability.cannotAssess.join(' ')).toMatch(/No complete alternating foot cycles/)
    expect(r.assessability.recordingAdvice.join(' ')).toMatch(/60 frames per second/)
  })
})
