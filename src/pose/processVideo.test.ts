import { describe, expect, it } from 'vitest'
import { buildSampleTimes, frameIntervalFrom } from './processVideo'

describe('frame timing', () => {
  it('finds the frame interval from repeated and missing readings', () => {
    expect(frameIntervalFrom([0, 0, 0.04, 0.04, 0.08, null, 0.12, 0.16])).toBeCloseTo(0.04)
    expect(frameIntervalFrom([null, null, null])).toBeNull()
  })

  it('samples the middle of every source frame up to 60 fps', () => {
    const { times, intervalMs } = buildSampleTimes(4400, 40)
    expect(times).toHaveLength(110)
    expect(times[0]).toBe(20)
    expect(intervalMs).toBe(40)
    expect(buildSampleTimes(2000, 1000 / 59.94).intervalMs).toBeCloseTo(1000 / 59.94)
  })

  it('thins high frame rates and long clips evenly', () => {
    expect(buildSampleTimes(2000, 1000 / 240).intervalMs).toBeCloseTo(1000 / 60)
    const long = buildSampleTimes(60_000, 1000 / 30)
    expect(long.times.length).toBeLessThanOrEqual(600)
    expect(long.times[1] - long.times[0]).toBeCloseTo(long.intervalMs)
  })
})
