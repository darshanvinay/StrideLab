import type { Viewpoint } from '../analysis/types'

/** Which way the athlete is moving/facing in the image. +1 = toward image right. */
export type Direction = 1 | -1

/** Per-frame signals derived from landmarks, in pixel space normalized where noted. */
export interface FrameSignal {
  /** Index into AnalysisResult.frames. */
  frameIndex: number
  timeS: number
  hip: { x: number; y: number } | null
  /** Torso lean in degrees, positive = leaning toward the travel direction. Null if unreliable or direction unknown. */
  torsoLean: number | null
  /** True when the torso landmarks used were reliable (not just low confidence). */
  torsoReliable: boolean
  /** Horizontal left-minus-right ankle separation along the travel direction, in torso lengths. Positive = left foot ahead. */
  footSplit: number | null
  /** Mean speed of distal limb points relative to the hip, in torso lengths per second (motion despite camera panning). */
  limbSpeed: number | null
}

export type PhaseKind = 'set' | 'push-off' | 'early-steps' | 'later-steps' | 'in-motion'

export interface Phase {
  kind: PhaseKind
  label: string
  startS: number
  endS: number
}

/** Moment of maximum horizontal foot separation — a repeatable, same-phase point within every step. */
export interface SplitEvent {
  /** 1-based step number in the clip. */
  step: number
  timeS: number
  frameIndex: number
  leadLeg: 'left' | 'right'
  /** Foot separation in torso lengths (absolute). */
  split: number
  leadKnee: number | null
  rearKnee: number | null
  torsoLean: number | null
  /** True when all knee/torso values at this event came from reliable landmarks. */
  reliable: boolean
  /** True when this event directly follows the previous one with no tracking gap (alternating legs). */
  contiguous: boolean
}

export type ObservationCategory = 'start-position' | 'push-off' | 'torso-progression' | 'step-timing' | 'leg-symmetry' | 'data'
export type Confidence = 'high' | 'medium' | 'low'

/**
 * A deterministic coaching observation. Facts (`measured`) are computed;
 * `whyItMatters` and `interpretation` come from fixed, documented rules.
 */
export interface CoachingObservation {
  id: string
  category: ObservationCategory
  title: string
  /** Plain statement of what was measured, including every number. */
  measured: string
  interval: { startS: number; endS: number }
  /** Seekable moments, in seconds. */
  keyTimesS: number[]
  whyItMatters: string
  confidence: Confidence
  limitations: string[]
  interpretation: {
    /** Whether the rules consider a coaching interpretation justified by the data. */
    justified: boolean
    /** The hypothesis if justified, otherwise why it is not. */
    text: string
  }
  /** What would be needed to confirm or interpret the observation. */
  neededEvidence: string[]
  /** True when a practical cue/drill is appropriate for this observation. */
  actionable: boolean
  /** Higher = more important. Used to pick the strongest observation. */
  priority: number
  /** Angle values (degrees) asserted in `measured`; angles the AI repeats must match these. */
  degrees: number[]
  /** Durations/timestamps (seconds) asserted in `measured` or the interval; seconds the AI repeats must match these. */
  seconds: number[]
}

export type ContextPhase = 'block-start' | 'acceleration' | 'max-velocity' | 'unsure'

export interface Assessability {
  viewpoint: Viewpoint
  direction: Direction | null
  directionSource: 'travel' | 'facing' | null
  cameraFollowsAthlete: boolean
  staticStartVisible: boolean
  movementOnsetS: number | null
  stepsDetected: number
  /** False when detected step durations are erratic, i.e. foot tracking can't be trusted. */
  stepTrackingConsistent: boolean
  sampleFps: number
  canSegmentPhases: boolean
  canCompareSides: boolean
  /** One-line plain-language statements of what can and can't be assessed. */
  canAssess: string[]
  cannotAssess: string[]
  recordingAdvice: string[]
}

export interface CoachingAnalysis {
  assessability: Assessability
  phases: Phase[]
  steps: SplitEvent[]
  /** Sorted by priority, most important first. */
  observations: CoachingObservation[]
  /** True when at least one observation carries a justified interpretation. */
  personalizedCoachingPossible: boolean
}
