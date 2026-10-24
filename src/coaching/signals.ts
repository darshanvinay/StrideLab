import { median } from '../analysis/summarizeAnalysis'
import { midpoint, toPixels, type Point2D } from '../metrics/geometry'
import { landmarkConfidence, MIN_VISIBILITY, RELIABLE_VISIBILITY } from '../metrics/reliability'
import { LANDMARK } from '../pose/landmarks'
import type { AnalysisResult, PoseLandmark } from '../types'
import type { Direction, FrameSignal } from './types'

const L = LANDMARK
/** Positions of occluded points are still estimated by the model; only off-frame/undetected points are skipped for position signals. */
const POSITION_MIN_CONFIDENCE = 0.1
/** Hips must travel at least this many torso lengths across the clip to infer direction from travel. */
const MIN_TRAVEL_TORSO_LENGTHS = 1
/** Consecutive pose frames further apart than this many sample intervals are treated as a tracking gap. */
export const MAX_GAP_INTERVALS = 2.5

const LIMB_POINTS = [L.LEFT_ANKLE, L.RIGHT_ANKLE, L.LEFT_KNEE, L.RIGHT_KNEE, L.LEFT_WRIST, L.RIGHT_WRIST]

function px(lm: PoseLandmark, w: number, h: number) {
  return toPixels(lm, w, h)
}

function ok(lm: PoseLandmark | undefined, min: number) {
  return landmarkConfidence(lm) >= min
}

/** Midpoint of a left/right pair, or the better visible side, or null. */
function pairPoint(lms: PoseLandmark[], left: number, right: number, min: number, w: number, h: number): Point2D | null {
  const a = ok(lms[left], min)
  const b = ok(lms[right], min)
  if (a && b) return midpoint(px(lms[left], w, h), px(lms[right], w, h))
  if (a) return px(lms[left], w, h)
  if (b) return px(lms[right], w, h)
  return null
}

export interface ClipGeometry {
  /** Median torso length in pixels, used to normalize distances. */
  scale: number
  direction: Direction | null
  directionSource: 'travel' | 'facing' | null
  /** Horizontal hip travel across the clip, in torso lengths. */
  travel: number
}

/** Estimates body scale and travel/facing direction for the whole clip. */
export function clipGeometry(analysis: AnalysisResult): ClipGeometry | null {
  const { videoWidth: w, videoHeight: h } = analysis
  const torsoLengths: number[] = []
  const hips: { t: number; x: number }[] = []
  const facing: number[] = []
  for (const f of analysis.frames) {
    const lm = f.landmarks
    if (!lm) continue
    const sh = pairPoint(lm, L.LEFT_SHOULDER, L.RIGHT_SHOULDER, POSITION_MIN_CONFIDENCE, w, h)
    const hip = pairPoint(lm, L.LEFT_HIP, L.RIGHT_HIP, POSITION_MIN_CONFIDENCE, w, h)
    if (sh && hip) torsoLengths.push(Math.hypot(sh.x - hip.x, sh.y - hip.y))
    if (hip) hips.push({ t: f.timeMs, x: hip.x })
    const ear = pairPoint(lm, L.LEFT_EAR, L.RIGHT_EAR, POSITION_MIN_CONFIDENCE, w, h)
    if (ear && ok(lm[L.NOSE], POSITION_MIN_CONFIDENCE)) facing.push(px(lm[L.NOSE], w, h).x - ear.x)
  }
  if (torsoLengths.length < 3 || hips.length < 3) return null
  const scale = median(torsoLengths)
  if (scale < 1) return null

  const n = Math.max(1, Math.floor(hips.length * 0.2))
  const startX = median(hips.slice(0, n).map((p) => p.x))
  const endX = median(hips.slice(-n).map((p) => p.x))
  const travel = (endX - startX) / scale
  if (Math.abs(travel) >= MIN_TRAVEL_TORSO_LENGTHS) return { scale, direction: travel > 0 ? 1 : -1, directionSource: 'travel', travel: Math.abs(travel) }

  // Camera may be panning with the athlete: fall back to where the nose points relative to the ears.
  if (facing.length >= 3) {
    const m = median(facing) / scale
    if (Math.abs(m) >= 0.05) return { scale, direction: m > 0 ? 1 : -1, directionSource: 'facing', travel: Math.abs(travel) }
  }
  return { scale, direction: null, directionSource: null, travel: Math.abs(travel) }
}

function smooth(values: (number | null)[]): (number | null)[] {
  // 3-point median filter; leaves gaps (null) untouched.
  return values.map((v, i) => {
    if (v === null) return null
    const window = [values[i - 1], v, values[i + 1]].filter((x): x is number => x !== null && x !== undefined)
    return window.length === 3 ? median(window) : v
  })
}

/** Computes per-frame movement signals for frames with a detected pose. */
export function computeSignals(analysis: AnalysisResult, geo: ClipGeometry): FrameSignal[] {
  const { videoWidth: w, videoHeight: h } = analysis
  const maxGapS = (analysis.sampleIntervalMs * MAX_GAP_INTERVALS) / 1000
  const raw: (FrameSignal & { rel: Map<number, Point2D> })[] = []

  analysis.frames.forEach((f, frameIndex) => {
    const lm = f.landmarks
    if (!lm) return
    const timeS = f.timeMs / 1000
    const hip = pairPoint(lm, L.LEFT_HIP, L.RIGHT_HIP, POSITION_MIN_CONFIDENCE, w, h)

    // Torso lean, signed toward the direction of travel. Same landmark rules as the torso measurement.
    let torsoLean: number | null = null
    let torsoReliable = false
    if (geo.direction !== null) {
      const torsoIdx = [L.LEFT_SHOULDER, L.RIGHT_SHOULDER, L.LEFT_HIP, L.RIGHT_HIP]
      const conf = Math.min(...torsoIdx.map((i) => landmarkConfidence(lm[i])))
      const sh = conf >= MIN_VISIBILITY ? pairPoint(lm, L.LEFT_SHOULDER, L.RIGHT_SHOULDER, MIN_VISIBILITY, w, h) : null
      const hp = conf >= MIN_VISIBILITY ? pairPoint(lm, L.LEFT_HIP, L.RIGHT_HIP, MIN_VISIBILITY, w, h) : null
      let used = conf
      let s = sh
      let p = hp
      if (!s || !p) {
        const sides = [
          [L.LEFT_SHOULDER, L.LEFT_HIP],
          [L.RIGHT_SHOULDER, L.RIGHT_HIP],
        ].map(([a, b]) => ({ a, b, c: Math.min(landmarkConfidence(lm[a]), landmarkConfidence(lm[b])) }))
        const best = sides[0].c >= sides[1].c ? sides[0] : sides[1]
        if (best.c >= MIN_VISIBILITY) {
          s = px(lm[best.a], w, h)
          p = px(lm[best.b], w, h)
          used = best.c
        }
      }
      if (s && p) {
        const dx = (s.x - p.x) * geo.direction
        const dy = s.y - p.y
        // A shoulder point at or below the hip produces a lean of 90° or
        // more. That is a pose-tracking failure, not a plausible torso
        // measurement, even when MediaPipe reports high visibility.
        if (dy < 0) {
          torsoLean = (Math.atan2(dx, -dy) * 180) / Math.PI
          torsoReliable = used >= RELIABLE_VISIBILITY
        }
      }
    }

    let footSplit: number | null = null
    if (geo.direction !== null && ok(lm[L.LEFT_ANKLE], MIN_VISIBILITY) && ok(lm[L.RIGHT_ANKLE], MIN_VISIBILITY)) {
      footSplit = ((px(lm[L.LEFT_ANKLE], w, h).x - px(lm[L.RIGHT_ANKLE], w, h).x) * geo.direction) / geo.scale
    }

    const rel = new Map<number, Point2D>()
    if (hip) {
      for (const i of LIMB_POINTS) {
        if (!ok(lm[i], 0.3)) continue
        const p = px(lm[i], w, h)
        rel.set(i, { x: (p.x - hip.x) / geo.scale, y: (p.y - hip.y) / geo.scale })
      }
    }
    raw.push({ frameIndex, timeS, hip, torsoLean, torsoReliable, footSplit, limbSpeed: null, rel })
  })

  // Limb speed relative to the hip (robust to a panning camera).
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1]
    const b = raw[i]
    const dt = b.timeS - a.timeS
    if (dt <= 0 || dt > maxGapS) continue
    const speeds: number[] = []
    for (const [idx, p] of b.rel) {
      const q = a.rel.get(idx)
      if (q) speeds.push(Math.hypot(p.x - q.x, p.y - q.y) / dt)
    }
    if (speeds.length >= 2) b.limbSpeed = speeds.reduce((x, y) => x + y, 0) / speeds.length
  }

  const footSplits = smooth(raw.map((r) => r.footSplit))
  const limbSpeeds = smooth(raw.map((r) => r.limbSpeed))
  return raw.map(({ rel: _rel, ...r }, i) => ({ ...r, footSplit: footSplits[i], limbSpeed: limbSpeeds[i] }))
}
