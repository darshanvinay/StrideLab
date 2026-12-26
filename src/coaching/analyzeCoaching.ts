import { USABLE_MAX_YAW } from '../metrics/cameraAngle'
import { estimateViewpoint } from '../analysis/summarizeAnalysis'
import type { AnalysisResult, FrameMeasurements } from '../types'
import {
  legSymmetryObservation,
  pushOffObservation,
  startPositionObservation,
  stepTimingObservation,
  torsoProgressionObservation,
  type ObservationContext,
} from './observations'
import { buildPhases, detectOnset, detectSplitEvents, stepsFrom, stepRhythmConsistent } from './segmentation'
import { clipGeometry, computeSignals, rejectImplausibleLean } from './signals'
import { buildStartPlan } from './startPlan'
import type { Assessability, CoachingAnalysis, ContextPhase } from './types'

/** Steps needed before step-level analysis is attempted. */
const MIN_STEPS_FOR_PHASES = 3

/** Within this time of the first movement, the torso has come above horizontal. */
const PUSH_DURATION_S = 0.2

/**
 * Deterministic coaching analysis: segments the clip into movement phases,
 * compares equivalent moments of each step, and produces a small set of
 * observations with explicit confidence and limitations.
 */
export function analyzeCoaching(analysis: AnalysisResult, measurements: FrameMeasurements[], reportedPhase: ContextPhase): CoachingAnalysis {
  const sampleFps = Math.round((1000 / analysis.sampleIntervalMs) * 10) / 10
  const posePct = analysis.framesWithPose / Math.max(1, analysis.frames.length)
  const viewpoint = estimateViewpoint(analysis).viewpoint
  const geo = clipGeometry(analysis)
  const clipStartS = 0
  const clipEndS = analysis.durationMs / 1000

  const canAssess: string[] = []
  const cannotAssess: string[] = []
  const advice = new Set<string>()

  if (!geo) {
    cannotAssess.push('Body position could not be tracked reliably enough to analyze movement.')
    advice.add('Make sure your whole body (head to feet) is visible, well lit, and fills a good part of the frame.')
    return {
      assessability: {
        viewpoint,
        direction: null,
        directionSource: null,
        cameraFollowsAthlete: false,
        staticStartVisible: false,
        movementOnsetS: null,
        stepsDetected: 0,
        stepTrackingConsistent: false,
        sampleFps,
        canSegmentPhases: false,
        canCompareSides: false,
        canAssess,
        cannotAssess,
        recordingAdvice: [...advice],
      },
      phases: [],
      steps: [],
      observations: [],
      plan: null,
      personalizedCoachingPossible: false,
    }
  }

  const rawSignals = computeSignals(analysis, geo)
  const allSteps = geo.direction === null ? [] : detectSplitEvents(rawSignals, measurements, analysis)
  const onset = detectOnset(rawSignals, allSteps)
  const signals = rejectImplausibleLean(rawSignals, onset.onsetS === null ? clipStartS : onset.onsetS + PUSH_DURATION_S)
  const steps = geo.direction === null ? [] : stepsFrom(detectSplitEvents(signals, measurements, analysis), onset.onsetS)
  const cameraFollowsAthlete = geo.travel < 1 && steps.length >= 2

  const context: ContextPhase = onset.staticStart ? 'acceleration' : reportedPhase
  const contextSource = onset.staticStart ? 'detected-start' : reportedPhase === 'unsure' ? 'unknown' : 'athlete'
  const stepTrackingConsistent = stepRhythmConsistent(steps)
  // Step phases are only meaningful when the step sequence itself is trustworthy.
  const phases = buildPhases(onset, stepTrackingConsistent ? steps : [], signals[0]?.timeS ?? clipStartS, clipEndS)
  const canSegmentPhases = steps.length >= MIN_STEPS_FOR_PHASES && viewpoint !== 'front-or-back' && stepTrackingConsistent
  const perSide = (leg: 'left' | 'right') => steps.filter((s) => s.leadLeg === leg).length
  const canCompareSides = canSegmentPhases && perSide('left') >= 2 && perSide('right') >= 2

  // What the video allows us to assess.
  // The view can change as the athlete runs past or away, so the whole-clip view alone would claim too much.
  const angled = steps.filter((s) => s.cameraYaw !== null && s.cameraYaw > USABLE_MAX_YAW)
  if (viewpoint === 'side-on') {
    canAssess.push(angled.length ? 'The camera is side-on for part of the clip, which suits 2D angle estimates.' : 'The camera is side-on, which suits 2D angle estimates.')
    if (angled.length) {
      const which = angled.length === 1 ? `step ${angled[0].step}` : `${angled.length} of ${steps.length} steps`
      cannotAssess.push(`At ${which} the camera no longer saw you from the side, so body angles there are not judged.`)
    }
  }
  else if (viewpoint === 'oblique') cannotAssess.push('The camera is at an angle to the lane, so angles are less accurate.')
  else if (viewpoint === 'front-or-back') cannotAssess.push('The camera faces you from the front or back, so knee, hip and torso angles can’t be judged.')
  if (viewpoint !== 'side-on') advice.add('Film from the side: camera perpendicular to the lane, at hip height, about 8–12 m away.')

  if (geo.direction === null) {
    cannotAssess.push('StrideLab could not tell which way you are running, so lean direction and steps can’t be analyzed.')
    advice.add('Make sure you travel across the frame (or the camera pans smoothly) with your head clearly visible.')
  }
  if (onset.staticStart) canAssess.push('Your start position and first movement are visible.')
  else if (reportedPhase !== 'max-velocity') {
    cannotAssess.push('No stationary start is visible, so the start position and first push can’t be analyzed.')
    advice.add('To analyze your start, begin recording 1–2 seconds before you move.')
  }
  if (canSegmentPhases) canAssess.push(`${steps.length} steps were identified, so each step can be compared at the same moment.`)
  else if (!stepTrackingConsistent) {
    cannotAssess.push('Step detection was inconsistent — the pose model may have mixed up your left and right legs or lost your feet — so step-by-step comparisons are not shown.')
    advice.add('Keep both feet clearly visible (contrasting shoes help) and film side-on; a higher frame rate also helps the pose model tell your legs apart.')
  } else if (geo.direction !== null) {
    cannotAssess.push(
      steps.length === 0
        ? 'No complete alternating foot cycles could be identified, so step-by-step movement cannot be assessed.'
        : `Only ${steps.length} step(s) could be identified, which is not enough to follow how your movement changes step by step.`,
    )
    advice.add('Keep both feet visible and in frame for at least 4–6 steps.')
  }
  if (canCompareSides) canAssess.push('Left and right legs can be compared at equivalent moments of the step.')
  if ((onset.onsetS !== null || steps.length > 0) && sampleFps < 25) {
    if (steps.length >= 2) cannotAssess.push(`Step timing is only accurate to about ${Math.round(1000 / sampleFps)} ms at ${sampleFps} analyzed frames per second.`)
    advice.add('Record at 60 frames per second or more if your phone allows.')
  }
  if (posePct < 0.7) {
    // Say when tracking was lost, and don't guess why: most often the athlete has run too far away.
    const lastS = analysis.frames.findLast((f) => f.landmarks)?.timeMs ?? 0
    const lostEarly = lastS / 1000 < clipEndS - 1
    if (lostEarly) cannotAssess.push(`You were tracked until ${(lastS / 1000).toFixed(1)} s. Nothing after that is judged.`)
    advice.add(lostEarly ? 'To judge more steps, stay large in the frame until the end of the clip.' : 'You were not detected in many frames. Keep your whole body large and clearly visible in the frame.')
  }
  if (cameraFollowsAthlete) canAssess.push('The camera follows you, so movement is measured relative to your body rather than the track.')

  const ctx: ObservationContext = { analysis, measurements, signals, onset, steps, viewpoint, context, contextSource }
  const drafts = [
    startPositionObservation(ctx),
    pushOffObservation(ctx),
    canSegmentPhases ? torsoProgressionObservation(ctx) : null,
    canCompareSides ? stepTimingObservation(ctx) : null,
    canCompareSides ? legSymmetryObservation(ctx) : null,
  ].filter((d) => d !== null)

  const observations = drafts.sort((a, b) => b.priority - a.priority).map((d, i) => ({ id: `O${i + 1}`, ...d }))

  const accelerating = context === 'acceleration' || context === 'block-start'
  const plan =
    viewpoint === 'front-or-back' && !onset.staticStart
      ? null
      : buildStartPlan({ signals, measurements, onset, steps: stepTrackingConsistent ? steps : [], accelerating })

  const assessability: Assessability = {
    viewpoint,
    direction: geo.direction,
    directionSource: geo.directionSource,
    cameraFollowsAthlete,
    staticStartVisible: !!onset.staticStart,
    movementOnsetS: onset.onsetS,
    stepsDetected: steps.length,
    stepTrackingConsistent,
    sampleFps,
    canSegmentPhases,
    canCompareSides,
    canAssess,
    cannotAssess,
    recordingAdvice: [...advice],
  }
  return {
    assessability,
    phases,
    steps,
    observations,
    plan,
    personalizedCoachingPossible: observations.some((o) => o.interpretation.justified) || (plan !== null && plan.kind !== 'build'),
  }
}
