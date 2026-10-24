import { describe, expect, it } from 'vitest'
import { buildTrainingRecord, type ExportMetadata } from './trainingExport'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import { computeAllMeasurements } from '../metrics/measurements'
import { summarizeAnalysis } from '../analysis/summarizeAnalysis'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import { getSportEvent } from '../events'

const metadata: ExportMetadata = {
  recordId: 'stride-example', source: 'self-recorded', sourceReference: '', reviewer: 'Coach', consentConfirmed: true, event: '100m',
}

describe('training record export', () => {
  it('exports aligned frames, measurements, detection output, and reviewer labels', () => {
    const analysis = syntheticRunner()
    const measurements = computeAllMeasurements(analysis.frames, analysis.videoWidth, analysis.videoHeight)
    const event = getSportEvent('100m')
    const summary = summarizeAnalysis(analysis, measurements, event)
    const coaching = analyzeCoaching(analysis, measurements, 'acceleration')
    const record = buildTrainingRecord(analysis, measurements, summary, coaching, [{
      id: 'a1', kind: 'foot-contact', frameIndex: 4, timeMs: analysis.frames[4].timeMs, label: 'Left contact', confidence: 'high', notes: '',
    }], metadata)
    expect(record.schemaVersion).toBe('stridelab-training-record/1.0')
    expect(record.record.frames).toHaveLength(analysis.frames.length)
    expect(record.record.frames[4].measurements).toHaveProperty('leftKnee')
    expect(record.record.annotations[0].frameIndex).toBe(4)
    expect(record.record.source.rightsConfirmed).toBe(true)
  })

  it('refuses to export without confirmed rights or consent', () => {
    const analysis = syntheticRunner()
    const measurements = computeAllMeasurements(analysis.frames, analysis.videoWidth, analysis.videoHeight)
    const event = getSportEvent('100m')
    expect(() => buildTrainingRecord(analysis, measurements, summarizeAnalysis(analysis, measurements, event), analyzeCoaching(analysis, measurements, 'unsure'), [], {
      ...metadata, consentConfirmed: false,
    })).toThrow(/consent/i)
  })

  it('rejects labels that are not aligned to the analyzed clip', () => {
    const analysis = syntheticRunner()
    const measurements = computeAllMeasurements(analysis.frames, analysis.videoWidth, analysis.videoHeight)
    const event = getSportEvent('100m')
    expect(() => buildTrainingRecord(analysis, measurements, summarizeAnalysis(analysis, measurements, event), analyzeCoaching(analysis, measurements, 'unsure'), [{
      id: 'bad', kind: 'toe-off', frameIndex: 999, timeMs: 123, label: 'Bad marker', confidence: 'low', notes: '',
    }], metadata)).toThrow(/aligned/i)
  })
})
