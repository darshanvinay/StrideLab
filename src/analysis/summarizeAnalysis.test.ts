import { describe, expect, it } from 'vitest'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import { getSportEvent } from '../events'
import { computeAllMeasurements } from '../metrics/measurements'
import { median, summarizeAnalysis } from './summarizeAnalysis'

describe('summarizeAnalysis (reference statistics)', () => {
  const analysis = syntheticRunner({ durationS: 3, visibility: { left: 0.95, right: 0.3 } })
  const summary = summarizeAnalysis(analysis, computeAllMeasurements(analysis.frames, 1000, 1000), getSportEvent('100m'))

  it('computes median', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
  })

  it('describes the clip and viewpoint', () => {
    expect(summary.clip.framesWithPosePct).toBe(100)
    expect(summary.viewpoint).toBe('side-on')
  })

  it('summarizes reliable metrics and marks occluded ones insufficient', () => {
    const left = summary.metrics.find((m) => m.id === 'leftKnee')!
    const right = summary.metrics.find((m) => m.id === 'rightKnee')!
    expect(left.sufficient).toBe(true)
    expect(left.min!.value).toBeLessThanOrEqual(left.max!.value)
    expect(right.sufficient).toBe(false)
  })

  it('records extreme timestamps that exist in the analyzed frames', () => {
    const times = new Set(analysis.frames.map((f) => Math.round(f.timeMs / 10) / 100))
    for (const m of summary.metrics.filter((x) => x.sufficient)) {
      expect(times.has(m.min!.timeS)).toBe(true)
      expect(times.has(m.max!.timeS)).toBe(true)
    }
  })
})
