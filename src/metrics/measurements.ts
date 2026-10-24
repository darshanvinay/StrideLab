import { LANDMARK } from '../pose/landmarks'
import type { AnalyzedFrame, FrameMeasurements, Measurement, MeasurementId, PoseLandmark } from '../types'
import { angleAt, angleFromVertical, midpoint, toPixels } from './geometry'
import { combinedConfidence, levelFor, MIN_VISIBILITY, RELIABLE_VISIBILITY } from './reliability'

export interface MeasurementDefinition {
  id: MeasurementId
  label: string
  side: 'left' | 'right' | 'center'
  /** Human-readable description of which landmarks define the measurement. */
  definition: string
  /** Landmarks used (highlighted on the overlay). */
  landmarks: readonly number[]
}

const L = LANDMARK

const JOINT_DEFS: Record<Exclude<MeasurementId, 'torso'>, MeasurementDefinition & { triple: [number, number, number] }> = {
  leftKnee: {
    id: 'leftKnee',
    label: 'Left knee',
    side: 'left',
    definition: 'Angle at the knee between hip→knee and knee→ankle. 180° = fully straight.',
    landmarks: [L.LEFT_HIP, L.LEFT_KNEE, L.LEFT_ANKLE],
    triple: [L.LEFT_HIP, L.LEFT_KNEE, L.LEFT_ANKLE],
  },
  rightKnee: {
    id: 'rightKnee',
    label: 'Right knee',
    side: 'right',
    definition: 'Angle at the knee between hip→knee and knee→ankle. 180° = fully straight.',
    landmarks: [L.RIGHT_HIP, L.RIGHT_KNEE, L.RIGHT_ANKLE],
    triple: [L.RIGHT_HIP, L.RIGHT_KNEE, L.RIGHT_ANKLE],
  },
  leftHip: {
    id: 'leftHip',
    label: 'Left hip',
    side: 'left',
    definition: 'Angle at the hip between shoulder→hip and hip→knee. 180° = thigh in line with torso.',
    landmarks: [L.LEFT_SHOULDER, L.LEFT_HIP, L.LEFT_KNEE],
    triple: [L.LEFT_SHOULDER, L.LEFT_HIP, L.LEFT_KNEE],
  },
  rightHip: {
    id: 'rightHip',
    label: 'Right hip',
    side: 'right',
    definition: 'Angle at the hip between shoulder→hip and hip→knee. 180° = thigh in line with torso.',
    landmarks: [L.RIGHT_SHOULDER, L.RIGHT_HIP, L.RIGHT_KNEE],
    triple: [L.RIGHT_SHOULDER, L.RIGHT_HIP, L.RIGHT_KNEE],
  },
  leftElbow: {
    id: 'leftElbow',
    label: 'Left elbow',
    side: 'left',
    definition: 'Angle at the elbow between shoulder→elbow and elbow→wrist. 180° = arm straight.',
    landmarks: [L.LEFT_SHOULDER, L.LEFT_ELBOW, L.LEFT_WRIST],
    triple: [L.LEFT_SHOULDER, L.LEFT_ELBOW, L.LEFT_WRIST],
  },
  rightElbow: {
    id: 'rightElbow',
    label: 'Right elbow',
    side: 'right',
    definition: 'Angle at the elbow between shoulder→elbow and elbow→wrist. 180° = arm straight.',
    landmarks: [L.RIGHT_SHOULDER, L.RIGHT_ELBOW, L.RIGHT_WRIST],
    triple: [L.RIGHT_SHOULDER, L.RIGHT_ELBOW, L.RIGHT_WRIST],
  },
}

const TORSO_LANDMARKS = [L.LEFT_SHOULDER, L.RIGHT_SHOULDER, L.LEFT_HIP, L.RIGHT_HIP] as const

export const MEASUREMENT_DEFS: Record<MeasurementId, MeasurementDefinition> = {
  ...JOINT_DEFS,
  torso: {
    id: 'torso',
    label: 'Torso lean',
    side: 'center',
    definition:
      'Angle of the hip-midpoint→shoulder-midpoint line from image vertical. 0° = upright. Uses one side’s shoulder and hip if the other side is occluded.',
    landmarks: TORSO_LANDMARKS,
  },
}

function unavailable(id: MeasurementId, confidence = 0): Measurement {
  return { id, value: null, confidence, level: 'unavailable' }
}

function jointAngle(
  id: Exclude<MeasurementId, 'torso'>,
  landmarks: PoseLandmark[],
  width: number,
  height: number,
): Measurement {
  const [ia, ib, ic] = JOINT_DEFS[id].triple
  const confidence = combinedConfidence(landmarks, [ia, ib, ic])
  const level = levelFor(confidence)
  if (level === 'unavailable') return unavailable(id, confidence)
  const value = angleAt(
    toPixels(landmarks[ia], width, height),
    toPixels(landmarks[ib], width, height),
    toPixels(landmarks[ic], width, height),
  )
  if (value === null) return unavailable(id, confidence)
  return { id, value, confidence, level }
}

/**
 * Torso lean from vertical. Prefers the midpoints of both shoulders and both
 * hips; in a side-on sprint clip the far side is often occluded, so if that
 * makes the midpoints unreliable it falls back to the more visible side.
 */
function torsoLean(landmarks: PoseLandmark[], width: number, height: number): Measurement {
  const px = (i: number) => toPixels(landmarks[i], width, height)
  const bothConf = combinedConfidence(landmarks, TORSO_LANDMARKS)
  const leftConf = combinedConfidence(landmarks, [L.LEFT_SHOULDER, L.LEFT_HIP])
  const rightConf = combinedConfidence(landmarks, [L.RIGHT_SHOULDER, L.RIGHT_HIP])
  const bestSideConf = Math.max(leftConf, rightConf)

  let confidence: number
  let hip, shoulder
  let detail: string
  if (bothConf >= RELIABLE_VISIBILITY || (bothConf >= MIN_VISIBILITY && bothConf >= bestSideConf)) {
    confidence = bothConf
    shoulder = midpoint(px(L.LEFT_SHOULDER), px(L.RIGHT_SHOULDER))
    hip = midpoint(px(L.LEFT_HIP), px(L.RIGHT_HIP))
    detail = 'both sides'
  } else {
    const useLeft = leftConf >= rightConf
    confidence = bestSideConf
    shoulder = px(useLeft ? L.LEFT_SHOULDER : L.RIGHT_SHOULDER)
    hip = px(useLeft ? L.LEFT_HIP : L.RIGHT_HIP)
    detail = `${useLeft ? 'left' : 'right'} side only`
  }

  const level = levelFor(confidence)
  if (level === 'unavailable') return unavailable('torso', confidence)
  const signed = angleFromVertical(hip, shoulder)
  if (signed === null) return unavailable('torso', confidence)
  const direction = Math.abs(signed) < 0.5 ? 'upright' : signed > 0 ? 'toward frame right' : 'toward frame left'
  return { id: 'torso', value: Math.abs(signed), confidence, level, detail: `${direction} · ${detail}` }
}

/** Computes every supported measurement for one frame from its landmarks. */
export function computeMeasurements(
  landmarks: PoseLandmark[] | null,
  videoWidth: number,
  videoHeight: number,
): FrameMeasurements {
  const ids = Object.keys(MEASUREMENT_DEFS) as MeasurementId[]
  if (!landmarks) return Object.fromEntries(ids.map((id) => [id, unavailable(id)])) as FrameMeasurements
  return {
    leftKnee: jointAngle('leftKnee', landmarks, videoWidth, videoHeight),
    rightKnee: jointAngle('rightKnee', landmarks, videoWidth, videoHeight),
    leftHip: jointAngle('leftHip', landmarks, videoWidth, videoHeight),
    rightHip: jointAngle('rightHip', landmarks, videoWidth, videoHeight),
    leftElbow: jointAngle('leftElbow', landmarks, videoWidth, videoHeight),
    rightElbow: jointAngle('rightElbow', landmarks, videoWidth, videoHeight),
    torso: torsoLean(landmarks, videoWidth, videoHeight),
  }
}

export function computeAllMeasurements(frames: AnalyzedFrame[], videoWidth: number, videoHeight: number) {
  return frames.map((f) => computeMeasurements(f.landmarks, videoWidth, videoHeight))
}
