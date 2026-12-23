import { angleFromVertical, midpoint, type Point2D } from '../metrics/geometry'
import type { AnalyzedFrame, PoseLandmark } from '../types'
import { LANDMARK as L } from './landmarks'

/** Image region in source pixels. */
export interface Region {
  x: number
  y: number
  width: number
  height: number
}

/** Where the athlete was last seen, used to keep following the same person. */
export interface TrackedBody {
  timeMs: number
  hip: Point2D
  /** Hip-to-shoulder length in pixels. */
  torso: number
  /** Bounding box of the landmarks inside the image. */
  box: Region
}

/** Space kept around the last known body, as a multiple of its larger side. Leaves room for a stride and a panning camera. */
const REGION_SCALE = 1.7
/** The region never shrinks below this many torso lengths, so a crouched athlete can stand up inside it. */
const MIN_REGION_TORSOS = 5
/** Fastest plausible hip movement in the image, in torso lengths per second: a sprinter plus a moving camera. */
const MAX_HIP_SPEED = 20
/** Allowance for landmark noise on top of the speed limit, in torso lengths. */
const HIP_NOISE = 0.5
/** A person can't double or halve in size between neighbouring frames. */
const MAX_SIZE_CHANGE = 1.8
/** Longest movement accepted after losing sight of the athlete, in torso lengths. */
const MAX_REACQUIRE_MOVE = 4

const px = (p: PoseLandmark, w: number, h: number): Point2D => ({ x: p.x * w, y: p.y * h })

export function bodyFrom(landmarks: PoseLandmark[], timeMs: number, w: number, h: number): TrackedBody | null {
  const hip = midpoint(px(landmarks[L.LEFT_HIP], w, h), px(landmarks[L.RIGHT_HIP], w, h))
  const shoulder = midpoint(px(landmarks[L.LEFT_SHOULDER], w, h), px(landmarks[L.RIGHT_SHOULDER], w, h))
  const torso = Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y)
  if (torso < 1) return null
  const xs = landmarks.map((p) => Math.min(1, Math.max(0, p.x)) * w)
  const ys = landmarks.map((p) => Math.min(1, Math.max(0, p.y)) * h)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return { timeMs, hip, torso, box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } }
}

/** Square region around the athlete, clipped to the image. */
export function regionAround(body: TrackedBody, w: number, h: number): Region {
  const side = Math.max(body.box.width, body.box.height, (MIN_REGION_TORSOS * body.torso) / REGION_SCALE) * REGION_SCALE
  const cx = body.box.x + body.box.width / 2
  const cy = body.box.y + body.box.height / 2
  const x = Math.max(0, cx - side / 2)
  const y = Math.max(0, cy - side / 2)
  return { x, y, width: Math.min(w, cx + side / 2) - x, height: Math.min(h, cy + side / 2) - y }
}

/** Converts landmarks normalized to a region into landmarks normalized to the whole image. */
export function toImageLandmarks(landmarks: PoseLandmark[], region: Region, w: number, h: number): PoseLandmark[] {
  return landmarks.map((p) => ({ ...p, x: (region.x + p.x * region.width) / w, y: (region.y + p.y * region.height) / h }))
}

/**
 * How much a pose looks like sprinting or crouching in blocks rather than
 * standing: torso lean plus the angle between the thighs, in degrees.
 */
export function activityScore(landmarks: PoseLandmark[], w: number, h: number): number {
  const at = (i: number) => px(landmarks[i], w, h)
  const hip = midpoint(at(L.LEFT_HIP), at(L.RIGHT_HIP))
  const lean = angleFromVertical(hip, midpoint(at(L.LEFT_SHOULDER), at(L.RIGHT_SHOULDER))) ?? 0
  const left = angleFromVertical(at(L.LEFT_KNEE), at(L.LEFT_HIP)) ?? 0
  const right = angleFromVertical(at(L.RIGHT_KNEE), at(L.RIGHT_HIP)) ?? 0
  const between = Math.abs(((left - right + 540) % 360) - 180)
  return Math.abs(lean) + between
}

/** Picks the athlete when several people are visible: officials and spectators stand, the athlete crouches or runs. */
export function chooseAthlete(poses: PoseLandmark[][], w: number, h: number): PoseLandmark[] | null {
  let best: PoseLandmark[] | null = null
  let bestScore = -1
  for (const pose of poses) {
    const score = activityScore(pose, w, h)
    if (score > bestScore) {
      best = pose
      bestScore = score
    }
  }
  return best
}

/** Finds the pose that continues the tracked athlete, or null when none plausibly does. */
export function followAthlete(poses: PoseLandmark[][], previous: TrackedBody, timeMs: number, w: number, h: number): PoseLandmark[] | null {
  const maxMove = Math.min(MAX_REACQUIRE_MOVE, ((timeMs - previous.timeMs) / 1000) * MAX_HIP_SPEED + HIP_NOISE)
  let best: PoseLandmark[] | null = null
  let bestMove = Infinity
  for (const pose of poses) {
    const body = bodyFrom(pose, timeMs, w, h)
    if (!body) continue
    const move = Math.hypot(body.hip.x - previous.hip.x, body.hip.y - previous.hip.y) / previous.torso
    const size = body.torso / previous.torso
    if (move > maxMove || size > MAX_SIZE_CHANGE || size < 1 / MAX_SIZE_CHANGE) continue
    if (move < bestMove) {
      best = pose
      bestMove = move
    }
  }
  return best
}

/** Detections further apart than this belong to separate stretches of tracking. */
const STRETCH_GAP_MS = 200
/** A stretch shorter than this, after or before a gap, is too short to confirm that it shows the athlete. */
const MIN_STRETCH_MS = 100

/**
 * Drops brief detections that are cut off from the rest, such as a "person"
 * found for one frame in the background after the athlete has left.
 */
export function dropIsolatedPoses(frames: AnalyzedFrame[]): AnalyzedFrame[] {
  const stretches: AnalyzedFrame[][] = []
  for (const f of frames) {
    if (!f.landmarks) continue
    const current = stretches[stretches.length - 1]
    if (current && f.timeMs - current[current.length - 1].timeMs <= STRETCH_GAP_MS) current.push(f)
    else stretches.push([f])
  }
  if (stretches.length < 2) return frames
  const dropped = new Set(stretches.filter((s) => s[s.length - 1].timeMs - s[0].timeMs < MIN_STRETCH_MS).flat())
  // When every stretch is this short there is nothing to compare them with.
  if (dropped.size === stretches.flat().length) return frames
  return frames.map((f) => (dropped.has(f) ? { ...f, landmarks: null } : f))
}
