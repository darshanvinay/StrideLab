import { describe, expect, it } from 'vitest'
import { assessAcceleration } from './accelerationPlan'
import type { SplitEvent } from './types'

/** Steps with the given torso angles above horizontal (null = not usable). */
function steps(ups: (number | null)[], { interval = 0.21, gapsBefore = [] as number[] } = {}): SplitEvent[] {
  return ups.map((up, i) => ({
    step: i + 1,
    timeS: 1 + i * interval,
    frameIndex: i,
    leadLeg: i % 2 ? 'right' : 'left',
    split: 1.5,
    leadKnee: 100,
    rearKnee: 150,
    torsoLean: up === null ? null : 90 - up,
    cameraYaw: 0,
    reliable: true,
    contiguous: i > 0 && !gapsBefore.includes(i + 1),
  }))
}
const gradual = Array.from({ length: 20 }, (_, i) => Math.min(76, 42 + i * 2.3))
const ids = (s: SplitEvent[], fromStart = true) => assessAcceleration(s, fromStart).findings.map((f) => f.id)

describe('acceleration rules', () => {
  it('finds no fault in a gradual rise at a quick rhythm', () => {
    const r = assessAcceleration(steps(gradual), true)
    expect(r.findings).toEqual([])
    expect(r.strengths.map((s) => s.title)).toEqual(['Quick step rhythm'])
    expect(r.strengths[0].text).toMatch(/4\.8 steps per second from step 4 to step 20/)
  })

  it('finds a torso that is upright too soon', () => {
    expect(ids(steps([45, 55, 64, 73, 82, 84, 84, 85, 85]))).toEqual(['upright-too-soon'])
  })

  it('needs an unbroken count from a visible start to use step numbers', () => {
    const ups = [45, 55, 64, 73, 82, 84, 84, 85, 85]
    expect(ids(steps(ups), false)).toEqual([])
    expect(ids(steps(ups, { gapsBefore: [4] }))).toEqual([])
  })

  it('finds a torso that stays folded at speed', () => {
    expect(ids(steps(Array.from({ length: 22 }, (_, i) => Math.min(55, 42 + i))))).toEqual(['bent-too-long'])
  })

  it('finds a sudden rise that lasts, but not a single odd step', () => {
    expect(ids(steps([45, 48, 50, 52, 54, 68, 69, 70, 71]))).toEqual(['sudden-rise'])
    expect(ids(steps([45, 48, 50, 52, 54, 68, 56, 57, 58]))).toEqual([])
  })

  it('offers a slow rhythm as a test, and ignores slowed-down or impossible clips', () => {
    const slow = assessAcceleration(steps(gradual, { interval: 0.28 }), true).findings
    expect(slow).toMatchObject([{ id: 'slow-step-rate', experiment: true, confidence: 'low' }])
    for (const interval of [0.42, 0.16]) expect(assessAcceleration(steps(gradual, { interval }), true)).toEqual({ findings: [], strengths: [] })
  })

  it('does not time a rhythm from too few steps', () => {
    expect(assessAcceleration(steps(gradual.slice(0, 8)), true).strengths).toEqual([])
  })
})
