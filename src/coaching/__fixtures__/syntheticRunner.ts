import { LANDMARK as L } from '../../pose/landmarks'
import type { AnalysisResult, AnalyzedFrame, PoseLandmark } from '../../types'

/**
 * Generates BlazePose-style landmarks for a stylized sprinter, for testing the
 * coaching analysis without video. Coordinates are normalized to a square frame.
 */
export interface RunnerOptions {
  fps?: number
  durationS?: number
  /** Stationary set position until this time; 0 = already running at clip start. */
  onsetS?: number
  /** Steps per second once running. */
  stepRate?: number
  /** Torso lean (degrees forward) as a function of time since onset. */
  lean?: (tSinceOnset: number) => number
  /** Lean during the set position. */
  setLean?: number
  /** 0 = even rhythm; 0.3 = steps ending with the left foot ahead take 30% longer, right ones 30% shorter. */
  timingAsymmetry?: number
  /** Forward knee offset per leg (larger = more bent). */
  kneeBend?: { left: number; right: number }
  /** Visibility of near (left) and far (right) side landmarks. */
  visibility?: { left: number; right: number }
  /** Hip travel speed in frame widths per second (0 = camera pans with athlete). */
  travelSpeed?: number
  /** 'front' places the athlete facing the camera. */
  view?: 'side' | 'front'
  /** Time ranges (seconds) in which ankles are not detected. */
  ankleGaps?: [number, number][]
  /** Time ranges (seconds) in which no pose is detected. */
  poseGaps?: [number, number][]
  /** Extra random noise on ankle x positions (normalized units), like real pose jitter. */
  ankleNoise?: number
  /** Time ranges (seconds) in which the pose model swaps the left/right ankle labels. */
  legSwaps?: [number, number][]
  /** Running direction in the image. */
  direction?: 1 | -1
}

const TORSO = 0.2
const STRIDE_AMPLITUDE = 0.15

function rand(seed: number) {
  // Deterministic jitter.
  const x = Math.sin(seed * 12.9898) * 43758.5453
  return x - Math.floor(x)
}

export function syntheticRunner(o: RunnerOptions = {}): AnalysisResult {
  const fps = o.fps ?? 30
  const durationS = o.durationS ?? 3
  const onsetS = o.onsetS ?? 0
  const stepRate = o.stepRate ?? 4
  const lean = o.lean ?? (() => 30)
  const setLean = o.setLean ?? 50
  const a = o.timingAsymmetry ?? 0
  const bend = o.kneeBend ?? { left: 0.05, right: 0.05 }
  const vis = o.visibility ?? { left: 0.95, right: 0.75 }
  const travel = o.travelSpeed ?? 0.15
  const dir = o.direction ?? 1
  const inRange = (t: number, ranges?: [number, number][]) => !!ranges?.some(([s, e]) => t >= s && t < e)

  // Leg phase: sin(phase) > 0 => left foot ahead. Foot-split peaks sit at phase pi/2 + k*pi
  // (k even = left ahead). Each step is the interval between peaks; with timing asymmetry,
  // steps ending with the left foot ahead last (1 + a) times the base step, right ones (1 - a).
  const step = 1 / stepRate
  const phaseAt = (tRun: number) => {
    let t = tRun
    let k = 0
    for (;;) {
      const nextIsLeft = (k + 1) % 2 === 0
      const d = step * (nextIsLeft ? 1 + a : 1 - a)
      if (t < d) return Math.PI / 2 + k * Math.PI + (t / d) * Math.PI
      t -= d
      k++
    }
  }

  const frames: AnalyzedFrame[] = []
  const n = Math.floor(durationS * fps)
  for (let i = 0; i < n; i++) {
    const t = i / fps
    const timeMs = (i * 1000) / fps
    if (inRange(t, o.poseGaps)) {
      frames.push({ timeMs, landmarks: null })
      continue
    }
    const running = t >= onsetS
    const tRun = Math.max(0, t - onsetS)
    const phase = running ? phaseAt(tRun) : Math.PI / 2
    const leanDeg = running ? lean(tRun) : setLean
    const jitter = (k: number) => (rand(i * 31 + k) - 0.5) * 0.004

    const lm: PoseLandmark[] = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, z: 0, visibility: 0.9 }))
    const set = (idx: number, x: number, y: number, v: number) => (lm[idx] = { x: x + jitter(idx), y: y + jitter(idx + 100), z: 0, visibility: v })

    const hipX = 0.25 + (dir === 1 ? 0 : 0.5) + dir * travel * tRun
    const hipY = 0.5
    const rad = (leanDeg * Math.PI) / 180
    const shX = hipX + dir * Math.sin(rad) * TORSO
    const shY = hipY - Math.cos(rad) * TORSO
    const lateral = o.view === 'front' ? 0.1 : 0.01

    set(L.LEFT_SHOULDER, shX - lateral, shY, vis.left)
    set(L.RIGHT_SHOULDER, shX + lateral, shY, vis.right)
    set(L.LEFT_HIP, hipX - lateral * 0.8, hipY, vis.left)
    set(L.RIGHT_HIP, hipX + lateral * 0.8, hipY, vis.right)
    // Head: nose ahead of the ears in the facing direction.
    set(L.NOSE, shX + dir * 0.04, shY - 0.06, 0.95)
    set(L.LEFT_EAR, shX - (o.view === 'front' ? 0.05 : 0), shY - 0.065, vis.left)
    set(L.RIGHT_EAR, shX + (o.view === 'front' ? 0.05 : 0), shY - 0.065, vis.right)

    const ankleGap = inRange(t, o.ankleGaps)
    const swap = inRange(t, o.legSwaps)
    for (const leg of ['left', 'right'] as const) {
      const sign = leg === 'left' ? 1 : -1
      const v = vis[leg]
      const offset = o.view === 'front' ? 0 : dir * sign * STRIDE_AMPLITUDE * Math.sin(phase)
      const ankleX = hipX + offset + (o.view === 'front' ? (leg === 'left' ? -0.06 : 0.06) : 0)
      const ankleY = 0.88 - 0.04 * Math.max(0, Math.cos(phase) * sign)
      // Knee: midpoint of hip-ankle pushed forward (bent).
      const kneeX = (hipX + ankleX) / 2 + dir * bend[leg]
      const kneeY = (hipY + ankleY) / 2
      const noise = (o.ankleNoise ?? 0) * (rand(i * 7 + (leg === 'left' ? 1 : 2)) - 0.5) * 2
      const ai = (leg === 'left') !== swap ? L.LEFT_ANKLE : L.RIGHT_ANKLE
      set(leg === 'left' ? L.LEFT_KNEE : L.RIGHT_KNEE, kneeX, kneeY, v)
      set(ai, ankleX + noise, ankleY, ankleGap ? 0.05 : v)
      set(leg === 'left' ? L.LEFT_HEEL : L.RIGHT_HEEL, ankleX - dir * 0.02, ankleY + 0.01, v)
      set(leg === 'left' ? L.LEFT_FOOT_INDEX : L.RIGHT_FOOT_INDEX, ankleX + dir * 0.03, ankleY + 0.01, v)
      // Arms swing opposite to legs.
      const armX = shX - sign * dir * 0.08 * Math.sin(phase)
      set(leg === 'left' ? L.LEFT_ELBOW : L.RIGHT_ELBOW, armX, shY + 0.1, v)
      set(leg === 'left' ? L.LEFT_WRIST : L.RIGHT_WRIST, armX + dir * 0.03, shY + 0.18, v)
    }
    frames.push({ timeMs, landmarks: lm })
  }
  return {
    frames,
    sampleIntervalMs: 1000 / fps,
    durationMs: durationS * 1000,
    videoWidth: 1000,
    videoHeight: 1000,
    framesWithPose: frames.filter((f) => f.landmarks).length,
  }
}
