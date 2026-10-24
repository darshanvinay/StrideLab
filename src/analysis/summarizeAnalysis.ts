import type { SportEvent } from '../events'
import { midpoint, toPixels } from '../metrics/geometry'
import { MEASUREMENT_DEFS } from '../metrics/measurements'
import { landmarkConfidence } from '../metrics/reliability'
import { LANDMARK } from '../pose/landmarks'
import type { AnalysisResult, FrameMeasurements, MeasurementId } from '../types'
import type { AnalysisSummary, MetricSummary, Viewpoint } from './types'

/** A metric needs at least this many reliable frames (and this share of pose frames) to be described. */
const MIN_RELIABLE_FRAMES = 5
const MIN_RELIABLE_SHARE = 0.15
const VIEWPOINT_MIN_CONFIDENCE = 0.1

const round = (n: number) => Math.round(n)
const sec = (ms: number) => Math.round(ms / 10) / 100

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length >> 1
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function summarizeMetric(id: MeasurementId, analysis: AnalysisResult, measurements: FrameMeasurements[]): MetricSummary {
  const reliable: { value: number; timeMs: number }[] = []
  let low = 0
  let unavailable = 0
  measurements.forEach((m, i) => {
    const entry = m[id]
    if (entry.level === 'reliable' && entry.value !== null) reliable.push({ value: entry.value, timeMs: analysis.frames[i].timeMs })
    else if (entry.level === 'low') low++
    else unavailable++
  })
  const needed = Math.max(MIN_RELIABLE_FRAMES, Math.ceil(analysis.framesWithPose * MIN_RELIABLE_SHARE))
  const summary: MetricSummary = {
    id,
    label: MEASUREMENT_DEFS[id].label,
    reliableFrames: reliable.length,
    lowConfidenceFrames: low,
    unavailableFrames: unavailable,
    sufficient: reliable.length >= needed,
  }
  if (!summary.sufficient) return summary
  let min = reliable[0]
  let max = reliable[0]
  for (const r of reliable) {
    if (r.value < min.value) min = r
    if (r.value > max.value) max = r
  }
  const values = reliable.map((r) => r.value)
  summary.min = { value: round(min.value), timeS: sec(min.timeMs) }
  summary.max = { value: round(max.value), timeS: sec(max.timeMs) }
  summary.median = round(median(values))
  summary.mean = round(values.reduce((a, b) => a + b, 0) / values.length)
  return summary
}

/**
 * Heuristic camera viewpoint from the ratio of shoulder width to torso length
 * in the image: narrow shoulders relative to the torso suggest a side-on view.
 */
export function estimateViewpoint(analysis: AnalysisResult): { viewpoint: Viewpoint; ratio: number | null; travelPct: number | null } {
  const ratios: number[] = []
  const hipXs: number[] = []
  const { videoWidth: w, videoHeight: h } = analysis
  for (const frame of analysis.frames) {
    const lm = frame.landmarks
    if (!lm) continue
    const idx = [LANDMARK.LEFT_SHOULDER, LANDMARK.RIGHT_SHOULDER, LANDMARK.LEFT_HIP, LANDMARK.RIGHT_HIP]
    // Occluded far-side points still have usable estimated positions for this coarse check;
    // only skip points that are off-frame or essentially undetected.
    if (idx.some((i) => landmarkConfidence(lm[i]) < VIEWPOINT_MIN_CONFIDENCE)) continue
    const ls = toPixels(lm[LANDMARK.LEFT_SHOULDER], w, h)
    const rs = toPixels(lm[LANDMARK.RIGHT_SHOULDER], w, h)
    const hipMid = midpoint(toPixels(lm[LANDMARK.LEFT_HIP], w, h), toPixels(lm[LANDMARK.RIGHT_HIP], w, h))
    const torso = Math.hypot(midpoint(ls, rs).x - hipMid.x, midpoint(ls, rs).y - hipMid.y)
    if (torso < 1) continue
    ratios.push(Math.hypot(ls.x - rs.x, ls.y - rs.y) / torso)
    hipXs.push(hipMid.x)
  }
  if (ratios.length < MIN_RELIABLE_FRAMES) return { viewpoint: 'unknown', ratio: null, travelPct: null }
  const ratio = median(ratios)
  const travelPct = Math.round(((Math.max(...hipXs) - Math.min(...hipXs)) / w) * 100)
  const viewpoint: Viewpoint = ratio < 0.35 ? 'side-on' : ratio > 0.65 ? 'front-or-back' : 'oblique'
  return { viewpoint, ratio: Math.round(ratio * 100) / 100, travelPct }
}

/**
 * Per-measurement statistics over the whole clip, shown as reference data in
 * the detailed section. These are deliberately NOT used as coaching evidence:
 * whole-clip medians and ranges mix different parts of the stride.
 */
export function summarizeAnalysis(analysis: AnalysisResult, measurements: FrameMeasurements[], event: SportEvent): AnalysisSummary {
  const durationS = Math.round(analysis.durationMs / 10) / 100
  const sampleFps = Math.round((1000 / analysis.sampleIntervalMs) * 10) / 10
  const posePct = Math.round((analysis.framesWithPose / Math.max(1, analysis.frames.length)) * 100)
  return {
    event: event.name,
    clip: {
      durationS,
      analyzedFrames: analysis.frames.length,
      sampleFps,
      framesWithPose: analysis.framesWithPose,
      framesWithPosePct: posePct,
      videoWidth: analysis.videoWidth,
      videoHeight: analysis.videoHeight,
    },
    viewpoint: estimateViewpoint(analysis).viewpoint,
    metrics: event.measurements.map((id) => summarizeMetric(id, analysis, measurements)),
  }
}
