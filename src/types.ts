/** A single MediaPipe pose landmark in normalized image coordinates (0–1). */
export interface PoseLandmark {
  x: number
  y: number
  z: number
  /** Likelihood (0–1) that the landmark is visible (not occluded). */
  visibility: number
  /** Likelihood (0–1) that the landmark is inside the image bounds, if the model reports it. */
  presence?: number
}

/** Pose detection result for one sampled video frame. */
export interface AnalyzedFrame {
  /** Position in the source video, in milliseconds. */
  timeMs: number
  /** 33 BlazePose landmarks, or null when no person was detected in this frame. */
  landmarks: PoseLandmark[] | null
}

export interface AnalysisResult {
  frames: AnalyzedFrame[]
  /** Interval between sampled frames, in milliseconds. */
  sampleIntervalMs: number
  durationMs: number
  videoWidth: number
  videoHeight: number
  framesWithPose: number
}

export type ProcessingState =
  | { status: 'idle' }
  | { status: 'loading-model' }
  | { status: 'processing'; processed: number; total: number }
  | { status: 'done' }
  | { status: 'cancelled' }
  | { status: 'error'; message: string }

export type ConfidenceLevel = 'reliable' | 'low' | 'unavailable'

export type MeasurementId =
  | 'leftKnee'
  | 'rightKnee'
  | 'leftHip'
  | 'rightHip'
  | 'leftElbow'
  | 'rightElbow'
  | 'torso'

export interface Measurement {
  id: MeasurementId
  /** Angle in degrees, or null when it could not be calculated. */
  value: number | null
  /** Lowest visibility among the landmarks used, 0 when any are missing. */
  confidence: number
  level: ConfidenceLevel
  /** Extra context, e.g. lean direction or which landmarks were used. */
  detail?: string
}

export type FrameMeasurements = Record<MeasurementId, Measurement>

export type SportEventId = '100m'
