import type { AnalysisSummary } from '../analysis/types'
import type { CoachingAnalysis, Confidence } from '../coaching/types'
import type { AnalysisResult, FrameMeasurements } from '../types'

export const ANNOTATION_KINDS = ['set', 'first-movement', 'toe-off', 'foot-contact', 'max-foot-split', 'finding', 'other'] as const
export type AnnotationKind = (typeof ANNOTATION_KINDS)[number]
export type DatasetSource = 'athlete-consent' | 'self-recorded' | 'licensed' | 'research-dataset'

export interface ReviewerAnnotation {
  id: string
  kind: AnnotationKind
  frameIndex: number
  timeMs: number
  endTimeMs?: number
  label: string
  confidence: Confidence
  notes: string
}

export interface ExportMetadata {
  recordId: string
  source: DatasetSource
  sourceReference: string
  reviewer: string
  consentConfirmed: boolean
  event: string
  raceTimeSeconds?: number
  windMetersPerSecond?: number
}

export function buildTrainingRecord(
  analysis: AnalysisResult,
  measurements: FrameMeasurements[],
  summary: AnalysisSummary,
  coaching: CoachingAnalysis,
  annotations: ReviewerAnnotation[],
  metadata: ExportMetadata,
) {
  if (!metadata.consentConfirmed) throw new Error('Rights or athlete consent must be confirmed before export.')
  if (metadata.raceTimeSeconds !== undefined && (!Number.isFinite(metadata.raceTimeSeconds) || metadata.raceTimeSeconds < 8 || metadata.raceTimeSeconds > 40)) {
    throw new Error('Official 100 m time must be between 8 and 40 seconds.')
  }
  if (metadata.windMetersPerSecond !== undefined && (!Number.isFinite(metadata.windMetersPerSecond) || Math.abs(metadata.windMetersPerSecond) > 10)) {
    throw new Error('Wind must be between -10 and 10 m/s.')
  }
  for (const annotation of annotations) {
    const frame = analysis.frames[annotation.frameIndex]
    if (!frame || frame.timeMs !== annotation.timeMs) throw new Error(`Annotation ${annotation.id} is not aligned to an analyzed frame.`)
  }
  const finiteOrNull = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
  return {
    schemaVersion: 'stridelab-training-record/1.0',
    exportedAt: new Date().toISOString(),
    record: {
      id: metadata.recordId,
      event: metadata.event,
      source: {
        type: metadata.source,
        reference: metadata.sourceReference.trim() || null,
        reviewer: metadata.reviewer.trim() || null,
        rightsConfirmed: true,
      },
      labels: {
        raceTimeSeconds: finiteOrNull(metadata.raceTimeSeconds),
        windMetersPerSecond: finiteOrNull(metadata.windMetersPerSecond),
      },
      capture: {
        durationMs: analysis.durationMs,
        width: analysis.videoWidth,
        height: analysis.videoHeight,
        sampleIntervalMs: analysis.sampleIntervalMs,
        viewpoint: summary.viewpoint,
        framesWithPose: analysis.framesWithPose,
      },
      frames: analysis.frames.map((frame, frameIndex) => ({
        frameIndex,
        timeMs: frame.timeMs,
        landmarks: frame.landmarks?.map((point, landmarkIndex) => ({ landmarkIndex, ...point })) ?? null,
        measurements: Object.fromEntries(
          Object.entries(measurements[frameIndex] ?? {}).map(([id, measurement]) => [id, {
            value: finiteOrNull(measurement.value),
            confidence: measurement.confidence,
            level: measurement.level,
          }]),
        ),
      })),
      detected: {
        assessability: coaching.assessability,
        phases: coaching.phases,
        steps: coaching.steps,
        observations: coaching.observations.map(({ id, category, title, measured, interval, confidence, limitations, interpretation, actionable }) => ({
          id, category, title, measured, interval, confidence, limitations, interpretation, actionable,
        })),
      },
      annotations: [...annotations].sort((a, b) => a.timeMs - b.timeMs),
    },
  }
}

export function downloadTrainingRecord(record: ReturnType<typeof buildTrainingRecord>) {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${record.record.id}.stridelab.json`
  anchor.click()
  URL.revokeObjectURL(url)
}
