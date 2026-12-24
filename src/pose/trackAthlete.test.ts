import { describe, expect, it } from 'vitest'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import type { PoseLandmark } from '../types'
import { bodyFrom, chooseAthlete, dropIsolatedPoses, followAthlete, regionAround, toImageLandmarks } from './trackAthlete'

const W = 1000
const H = 1000
const crouched = syntheticRunner({ onsetS: 10, durationS: 0.1, setLean: 110 }).frames[0].landmarks!
const shifted = (pose: PoseLandmark[], dx: number) => pose.map((p) => ({ ...p, x: p.x + dx }))
/** Someone standing still: upright torso, both legs straight down. */
const standing = shifted(
  syntheticRunner({ onsetS: 10, durationS: 0.1, setLean: 0 }).frames[0].landmarks!.map((p, i) => (i >= 25 ? { ...p, x: 0.25 } : p)),
  0.4,
)

describe('choosing and following the athlete', () => {
  it('picks the crouched athlete over a standing official, whatever the order', () => {
    expect(chooseAthlete([standing, crouched], W, H)).toBe(crouched)
    expect(chooseAthlete([crouched, standing], W, H)).toBe(crouched)
    expect(chooseAthlete([], W, H)).toBeNull()
  })

  it('keeps following the same person', () => {
    const body = bodyFrom(crouched, 0, W, H)!
    const next = shifted(crouched, 0.02)
    expect(followAthlete([standing, next], body, 33, W, H)).toBe(next)
  })

  it('returns nobody instead of jumping to someone else when the athlete is lost', () => {
    const body = bodyFrom(crouched, 0, W, H)!
    expect(followAthlete([standing], body, 33, W, H)).toBeNull()
  })

  it('rejects a detection of a very different size', () => {
    const body = bodyFrom(crouched, 0, W, H)!
    const tiny = crouched.map((p) => ({ ...p, x: 0.25 + (p.x - 0.25) * 0.3, y: 0.5 + (p.y - 0.5) * 0.3 }))
    expect(followAthlete([tiny], body, 33, W, H)).toBeNull()
  })

  it('crops inside the image and maps landmarks back', () => {
    const region = regionAround(bodyFrom(crouched, 0, W, H)!, W, H)
    expect(region.x).toBeGreaterThanOrEqual(0)
    expect(region.x + region.width).toBeLessThanOrEqual(W)
    const [p] = toImageLandmarks([{ x: 0.5, y: 0.5, z: 0, visibility: 1 }], { x: 100, y: 200, width: 400, height: 600 }, W, H)
    expect(p).toMatchObject({ x: 0.3, y: 0.5 })
  })

  it('drops a detection that appears briefly long after the athlete has left', () => {
    const at = (ms: number, seen: boolean) => ({ timeMs: ms, landmarks: seen ? crouched : null })
    const run = Array.from({ length: 10 }, (_, i) => at(i * 33, i !== 4))
    const frames = [...run, at(1000, false), at(2000, true), at(2033, false)]
    expect(dropIsolatedPoses(frames).map((f) => !!f.landmarks)).toEqual([...run.map((f) => !!f.landmarks), false, false, false])
    expect(dropIsolatedPoses([at(0, true), at(1000, true)]).every((f) => f.landmarks)).toBe(true)
  })
})
