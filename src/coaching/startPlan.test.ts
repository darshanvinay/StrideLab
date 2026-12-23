import { describe, expect, it } from 'vitest'
import { LANDMARK as L } from '../pose/landmarks'
import { computeAllMeasurements } from '../metrics/measurements'
import type { AnalysisResult } from '../types'
import { syntheticRunner, type RunnerOptions } from './__fixtures__/syntheticRunner'
import { analyzeCoaching } from './analyzeCoaching'
import { FINALISTS, LIBRARY } from './library'
import type { ContextPhase } from './types'

const ONSET = 0.8

/** Puts the knees of the held position at the given angles by moving each knee off the hip-ankle line. */
function withSetKnees(a: AnalysisResult, front: number, rear: number): AnalysisResult {
  for (const f of a.frames) {
    if (!f.landmarks || f.timeMs / 1000 >= ONSET) continue
    const legs = [
      [L.LEFT_HIP, L.LEFT_KNEE, L.LEFT_ANKLE, front],
      [L.RIGHT_HIP, L.RIGHT_KNEE, L.RIGHT_ANKLE, rear],
    ] as const
    for (const [h, k, an, angle] of legs) {
      const hip = f.landmarks[h]
      const ankle = f.landmarks[an]
      const dx = ankle.x - hip.x
      const dy = ankle.y - hip.y
      const off = 0.5 / Math.tan((angle * Math.PI) / 360)
      f.landmarks[k] = { ...f.landmarks[k], x: hip.x + dx / 2 + dy * off, y: hip.y + dy / 2 - dx * off }
    }
  }
  return a
}

function plan(opts: RunnerOptions = {}, knees: [number, number] = [93, 121], phase: ContextPhase = 'unsure', edit?: (a: AnalysisResult) => void) {
  const a = withSetKnees(syntheticRunner({ onsetS: ONSET, durationS: 3, setLean: 109, lean: (t) => Math.max(20, 52 - 16 * t), ...opts }), ...knees)
  edit?.(a)
  return analyzeCoaching(a, computeAllMeasurements(a.frames, a.videoWidth, a.videoHeight), phase).plan
}

describe('start plan', () => {
  it('gives a practice session and strengths, not a fault, when the start matches the reference', () => {
    const p = plan()!
    expect(p.kind).toBe('build')
    expect(p.entryId).toBe('build-start')
    expect(p.strengths.map((s) => s.title)).toEqual(expect.arrayContaining(['Hip height in “set”', 'Front knee ready to push']))
    expect(p.notJudged).toEqual([])
  })

  it.each<[string, RunnerOptions, [number, number], string]>([
    ['low hips', { setLean: 86 }, [93, 121], 'hips-low'],
    ['very high hips', { setLean: 132 }, [93, 121], 'hips-high'],
    ['a straight front knee', {}, [130, 121], 'front-knee-open'],
    ['a folded front knee', {}, [62, 121], 'front-knee-closed'],
    ['a straight back knee', {}, [93, 160], 'rear-knee-open'],
    ['standing up at once', { lean: () => 15 }, [93, 121], 'stands-up-early'],
    ['a sudden rise', { lean: (t) => (t < 0.6 ? 50 : 25) }, [93, 121], 'sudden-rise'],
  ])('finds %s', (_, opts, knees, id) => {
    expect(plan(opts, knees)!.entryId).toBe(id)
  })

  it('treats the back knee as a test, because studies disagree', () => {
    const p = plan({}, [93, 160])!
    expect(p.kind).toBe('experiment')
    expect(p.confidence).toBe('low')
  })

  it('does not judge the set position when the camera is far from side-on', () => {
    // Low hips would be a finding from the side; here the shoulders are spread as if seen from about 50° off.
    const p = plan({ setLean: 86 }, [130, 160], 'unsure', (a) => {
      for (const f of a.frames) {
        if (!f.landmarks) continue
        f.landmarks[L.LEFT_SHOULDER].x -= 0.09
        f.landmarks[L.RIGHT_SHOULDER].x += 0.09
      }
    })!
    expect(p.kind).toBe('build')
    expect(p.strengths).toEqual([])
    expect(p.notJudged.join(' ')).toMatch(/side view/)
    expect(p.filmAgain).toMatch(/from the side/)
  })

  it('works from the first steps when the athlete says the clip is an acceleration', () => {
    expect(plan({ onsetS: 0 }, undefined, 'acceleration')!.entryId).toBe('build-acceleration')
  })

  it('gives no plan for a phase the library does not cover', () => {
    expect(plan({ onsetS: 0 }, undefined, 'max-velocity')).toBeNull()
  })

  it('ignores steps taken before the held position', () => {
    const walk = syntheticRunner({ onsetS: 0, durationS: 1.2, stepRate: 2, lean: () => 5, travelSpeed: 0 })
    const start = syntheticRunner({ onsetS: ONSET, durationS: 3, setLean: 109, lean: (t) => Math.max(20, 52 - 16 * t) })
    const frames = [...walk.frames, ...start.frames.map((f) => ({ ...f, timeMs: f.timeMs + 1200 }))]
    const a = { ...start, frames, durationMs: 4200, framesWithPose: frames.length }
    const r = analyzeCoaching(a, computeAllMeasurements(frames, 1000, 1000), 'unsure')
    expect(r.assessability.movementOnsetS).toBeGreaterThan(1.9)
    expect(r.assessability.movementOnsetS).toBeLessThan(2.15)
    expect(r.steps[0]).toMatchObject({ step: 1, contiguous: false })
    expect(r.steps[0].timeS).toBeGreaterThan(2)
  })
})

describe('coaching library', () => {
  it('has a cue, a drill, a next check and a source for every entry', () => {
    for (const e of Object.values(LIBRARY)) {
      for (const text of [e.title, e.whyItMatters, e.cue, e.drill.name, e.drill.how, e.drill.dose, e.nextCheck]) expect(text.length).toBeGreaterThan(5)
      expect(e.sources.length).toBeGreaterThan(0)
      expect(e.sources.every((s) => s.url.startsWith('https://'))).toBe(true)
    }
  })

  it('keeps the published finalist values', () => {
    expect(FINALISTS).toMatchObject({ setHipsAboveShoulders: { mean: 19 }, setFrontKnee: { mean: 93 }, setRearKnee: { mean: 121 }, firstStepTorso: { mean: 43 } })
  })
})
