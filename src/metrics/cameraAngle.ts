import type { Viewpoint } from '../analysis/types'

/**
 * Shoulder width divided by torso length, as measured between pose landmarks
 * on a person facing the camera.
 */
const SHOULDER_TO_TORSO = 0.75

/** Up to this many degrees off side-on, angles are close enough to use directly. */
export const SIDE_ON_MAX_YAW = 25
/** Beyond this, corrected angles are no longer trusted for coaching. */
export const USABLE_MAX_YAW = 35
/** Beyond this, the camera sees mostly the front or back of the athlete. */
const OBLIQUE_MAX_YAW = 50

const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/**
 * Estimates how far the camera is from a true side view, in degrees
 * (0 = perpendicular to the lane, 90 = straight in front or behind).
 *
 * Seen from the side, the shoulders overlap; as the camera turns, they spread
 * apart while the horizontal part of the torso shortens. `ratio` is the
 * apparent shoulder width over the apparent torso length, and `lean` the
 * apparent torso lean from vertical.
 */
export function estimateCameraYaw(ratio: number, lean: number): number {
  const horizontal = Math.sin(rad(lean))
  const vertical = Math.cos(rad(lean))
  const ratioAt = (yaw: number) => SHOULDER_TO_TORSO * Math.hypot(horizontal * Math.tan(rad(yaw)), vertical * Math.sin(rad(yaw)))
  let lo = 0
  let hi = 89
  if (ratio >= ratioAt(hi)) return hi
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (ratioAt(mid) < ratio) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Torso lean from vertical as a side-on camera would have seen it. Works past horizontal (> 90°). */
export function correctLean(lean: number, yaw: number): number {
  return deg(Math.atan2(Math.sin(rad(lean)), Math.cos(rad(lean)) * Math.cos(rad(yaw))))
}

export function viewpointFromYaw(yaw: number): Viewpoint {
  if (yaw <= SIDE_ON_MAX_YAW) return 'side-on'
  return yaw <= OBLIQUE_MAX_YAW ? 'oblique' : 'front-or-back'
}
