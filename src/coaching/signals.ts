import { median } from '../analysis/summarizeAnalysis'
import { correctLean, estimateCameraYaw, USABLE_MAX_YAW } from '../metrics/cameraAngle'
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

/** A torso shorter than this many pixels is too small in the image for usable angles. */
const MIN_TORSO_PX = 40
/** Body size and camera angle change slowly; averaging over about two steps removes arm swing and shoulder rotation. */
const SLOW_WINDOW_S = 0.25
/** Below about 30 fps the feet pass each other within a single sample, which a median filter would erase. */
const MAX_FILTER_SPACING_S = 0.035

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

/** 3-point median filter that removes single-frame glitches; leaves gaps (null) and sparse samples untouched. */
function smooth(times: number[], values: (number | null)[]): (number | null)[] {
  return values.map((v, i) => {
    const before = values[i - 1]
    const after = values[i + 1]
    if (v === null || before == null || after == null) return v
    if (times[i] - times[i - 1] > MAX_FILTER_SPACING_S || times[i + 1] - times[i] > MAX_FILTER_SPACING_S) return v
    return median([before, v, after])
  })
}

/** Median of the known values within `SLOW_WINDOW_S` of each sample. */
function slowMedian(times: number[], values: (number | null)[]): (number | null)[] {
  return times.map((t) => {
    const near = values.filter((v, i): v is number => v !== null && Math.abs(times[i] - t) <= SLOW_WINDOW_S)
    return near.length ? median(near) : null
  })
}

/** Computes per-frame movement signals for frames with a detected pose. */
export function computeSignals(analysis: AnalysisResult, geo: ClipGeometry): FrameSignal[] {
  const { videoWidth: w, videoHeight: h } = analysis
  const maxGapS = (analysis.sampleIntervalMs * MAX_GAP_INTERVALS) / 1000
  const raw: (FrameSignal & { rel: Map<number, Point2D>; torsoPx: number | null; hip: Point2D | null })[] = []

  analysis.frames.forEach((f, frameIndex) => {
    const lm = f.landmarks
    if (!lm) return
    const timeS = f.timeMs / 1000
    const hip = pairPoint(lm, L.LEFT_HIP, L.RIGHT_HIP, POSITION_MIN_CONFIDENCE, w, h)
    const shoulder = pairPoint(lm, L.LEFT_SHOULDER, L.RIGHT_SHOULDER, POSITION_MIN_CONFIDENCE, w, h)
    const torsoPx = hip && shoulder ? Math.hypot(shoulder.x - hip.x, shoulder.y - hip.y) : null
    if (torsoPx !== null && torsoPx < MIN_TORSO_PX) return

    let cameraYaw: number | null = null
    if (hip && shoulder && torsoPx && [L.LEFT_SHOULDER, L.RIGHT_SHOULDER].every((i) => ok(lm[i], POSITION_MIN_CONFIDENCE))) {
      const left = px(lm[L.LEFT_SHOULDER], w, h)
      const right = px(lm[L.RIGHT_SHOULDER], w, h)
      const lean = (Math.atan2(shoulder.x - hip.x, hip.y - shoulder.y) * 180) / Math.PI
      cameraYaw = estimateCameraYaw(Math.hypot(left.x - right.x, left.y - right.y) / torsoPx, lean)
    }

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
        torsoLean = (Math.atan2(dx, -dy) * 180) / Math.PI
        torsoReliable = used >= RELIABLE_VISIBILITY
      }
    }

    let footSplit: number | null = null
    if (geo.direction !== null && ok(lm[L.LEFT_ANKLE], MIN_VISIBILITY) && ok(lm[L.RIGHT_ANKLE], MIN_VISIBILITY)) {
      footSplit = (px(lm[L.LEFT_ANKLE], w, h).x - px(lm[L.RIGHT_ANKLE], w, h).x) * geo.direction
    }

    const rel = new Map<number, Point2D>()
    if (hip) {
      for (const i of LIMB_POINTS) {
        if (!ok(lm[i], 0.3)) continue
        const p = px(lm[i], w, h)
        rel.set(i, { x: p.x - hip.x, y: p.y - hip.y })
      }
    }
    raw.push({ frameIndex, timeS, hip, torsoLean, torsoReliable, footSplit, footSpread: null, cameraYaw, limbSpeed: null, rel, torsoPx })
  })

  const times = raw.map((r) => r.timeS)
  // A panning or zooming camera changes how large the athlete appears, so distances use the size around each moment.
  const scales = slowMedian(times, raw.map((r) => r.torsoPx)).map((s) => s ?? geo.scale)
  const yaws = slowMedian(times, raw.map((r) => r.cameraYaw))

  // Limb speed relative to the hip (robust to a panning camera).
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1]
    const b = raw[i]
    const dt = b.timeS - a.timeS
    if (dt <= 0 || dt > maxGapS) continue
    const speeds: number[] = []
    for (const [idx, p] of b.rel) {
      const q = a.rel.get(idx)
      if (q) speeds.push(Math.hypot(p.x - q.x, p.y - q.y) / scales[i] / dt)
    }
    if (speeds.length >= 2) b.limbSpeed = speeds.reduce((x, y) => x + y, 0) / speeds.length
  }

  const footSplits = raw.map((r, i) => (r.footSplit === null ? null : r.footSplit / scales[i]))
  const footSpreads = smooth(times, footSplits.map((v) => (v === null ? null : Math.abs(v))))
  const limbSpeeds = smooth(times, raw.map((r) => r.limbSpeed))
  return raw.map((r, i) => {
    const yaw = yaws[i]
    return {
      frameIndex: r.frameIndex,
      timeS: r.timeS,
      hip: r.hip,
      torsoLean: r.torsoLean === null ? null : correctLean(r.torsoLean, yaw ?? 0),
      torsoReliable: r.torsoReliable && (yaw === null || yaw <= USABLE_MAX_YAW),
      footSplit: footSplits[i],
      footSpread: footSpreads[i],
      cameraYaw: yaw,
      limbSpeed: limbSpeeds[i],
    }
  })
}

/**
 * Removes torso angles past horizontal once the athlete is running. Hips above
 * shoulders is the normal "set" position, but mid-sprint it is a tracking error.
 */
export function rejectImplausibleLean(signals: FrameSignal[], runningFromS: number): FrameSignal[] {
  return signals.map((s) => (s.timeS >= runningFromS && s.torsoLean !== null && s.torsoLean > 90 ? { ...s, torsoLean: null, torsoReliable: false } : s))
}
