import type { ConfidenceLevel, PoseLandmark } from '../types'

/** At or above this visibility a landmark is treated as reliable. */
export const RELIABLE_VISIBILITY = 0.65
/** Below this visibility a landmark is not used at all. Between the two it is "low confidence". */
export const MIN_VISIBILITY = 0.4

/** Landmarks this far outside the image (normalized units) are treated as unavailable. */
const OUT_OF_FRAME_MARGIN = 0.02

/**
 * Effective confidence of a landmark: its visibility score, also capped by the
 * presence score when the model reports one. Off-image points score 0.
 */
export function landmarkConfidence(lm: PoseLandmark | undefined | null): number {
  if (!lm) return 0
  const outOfFrame =
    lm.x < -OUT_OF_FRAME_MARGIN || lm.x > 1 + OUT_OF_FRAME_MARGIN || lm.y < -OUT_OF_FRAME_MARGIN || lm.y > 1 + OUT_OF_FRAME_MARGIN
  if (outOfFrame) return 0
  const presence = lm.presence ?? 1
  return Math.min(lm.visibility, presence)
}

export function levelFor(confidence: number): ConfidenceLevel {
  if (confidence >= RELIABLE_VISIBILITY) return 'reliable'
  if (confidence >= MIN_VISIBILITY) return 'low'
  return 'unavailable'
}

export function landmarkLevel(lm: PoseLandmark | undefined | null): ConfidenceLevel {
  return levelFor(landmarkConfidence(lm))
}

/**
 * Confidence of a measurement that depends on several landmarks: the weakest
 * landmark determines it, since one bad point invalidates the whole angle.
 */
export function combinedConfidence(landmarks: PoseLandmark[] | null, indices: readonly number[]): number {
  if (!landmarks) return 0
  return Math.min(...indices.map((i) => landmarkConfidence(landmarks[i])))
}
