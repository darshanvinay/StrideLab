import { describe, expect, it } from 'vitest'
import { correctLean, estimateCameraYaw } from './cameraAngle'

const rad = (d: number) => (d * Math.PI) / 180

/** What a camera turned by `yaw` sees of a torso leaning by `lean`. */
function seen(lean: number, yaw: number) {
  const x = Math.sin(rad(lean)) * Math.cos(rad(yaw))
  const y = Math.cos(rad(lean))
  return { lean: (Math.atan2(x, y) * 180) / Math.PI, ratio: (0.75 * Math.sin(rad(yaw))) / Math.hypot(x, y) }
}

describe('camera angle', () => {
  it.each([
    [40, 0],
    [40, 30],
    [110, 20],
    [110, 55],
    [15, 45],
  ])('recovers a %i° lean seen from %i° off side-on', (lean, yaw) => {
    const view = seen(lean, yaw)
    const estimated = estimateCameraYaw(view.ratio, view.lean)
    expect(estimated).toBeCloseTo(yaw, 0)
    expect(correctLean(view.lean, estimated)).toBeCloseTo(lean, 0)
  })

  it('leaves side-on angles unchanged, including past horizontal', () => {
    expect(correctLean(112, 0)).toBeCloseTo(112)
    expect(correctLean(-5, 0)).toBeCloseTo(-5)
  })
})
