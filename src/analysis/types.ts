import type { MeasurementId } from '../types'

export interface StatPoint {
  value: number
  timeS: number
}

export interface MetricSummary {
  id: MeasurementId
  label: string
  reliableFrames: number
  lowConfidenceFrames: number
  unavailableFrames: number
  /** True when there are enough reliable frames to describe the metric. */
  sufficient: boolean
  min?: StatPoint
  max?: StatPoint
  median?: number
  mean?: number
}

export type Viewpoint = 'side-on' | 'oblique' | 'front-or-back' | 'unknown'

export interface AnalysisSummary {
  event: string
  clip: {
    durationS: number
    analyzedFrames: number
    sampleFps: number
    framesWithPose: number
    framesWithPosePct: number
    videoWidth: number
    videoHeight: number
  }
  viewpoint: Viewpoint
  metrics: MetricSummary[]
}
