import { describe, expect, it } from 'vitest'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import { computeAllMeasurements } from '../metrics/measurements'
import type { RawReport } from './reportSchema'
import { extractJson, parseRawReport, ReportFormatError, validateReport } from './validateReport'

const analysis = syntheticRunner({ onsetS: 0.8, durationS: 4, setLean: 86, lean: (t) => (t < 0.9 ? 45 : 20) })
const coaching = analyzeCoaching(analysis, computeAllMeasurements(analysis.frames, 1000, 1000), 'unsure')
const plan = coaching.plan!

const base: RawReport = {
  message: 'You start from a steady position. The one thing to work on comes next.',
  steps: [`1. Set up for the ${plan.drill.name}.`, `Do this: ${plan.drill.dose}.`],
  check: 'Film it from the side and compare the two clips.',
}

describe('text parsing helpers', () => {
  it('extracts JSON from think blocks and code fences', () => {
    expect(extractJson('<think>hmm {x}</think>\n```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(() => extractJson('no json here')).toThrow(ReportFormatError)
  })
  it('rejects reports missing required fields', () => {
    expect(() => parseRawReport(JSON.stringify({ message: 'Only a message here.' }))).toThrow(ReportFormatError)
    expect(parseRawReport(JSON.stringify(base)).steps).toHaveLength(2)
  })
})

describe('validateReport', () => {
  it('keeps an explanation of the plan and drops the model’s own numbering', () => {
    const r = validateReport(base, coaching)
    expect(r).toMatchObject({ message: base.message, check: base.check, removed: [] })
    expect(r.steps[0]).toBe(`Set up for the ${plan.drill.name}.`)
  })

  it('removes only the unsupported sentences and steps', () => {
    const r = validateReport({ message: `${base.message} Your top speed was 9.4 m/s.`, steps: [...base.steps, 'Add wall drives every day.'], check: 'You will run faster.' }, coaching)
    expect(r.message).toBe(base.message)
    expect(r.steps).toHaveLength(2)
    expect(r.check).toBeNull()
    expect(r.removed.map((x) => x.reason)).toEqual([expect.stringMatching(/9.4/), expect.stringMatching(/not in the coaching plan/), expect.stringMatching(/performance/)])
  })

  it('rejects a report whose message has nothing supported in it', () => {
    expect(() => validateReport({ ...base, message: 'Your score is 6/10.' }, coaching)).toThrow(/score/)
  })

  it('does not let the model prescribe a drill when there is no plan', () => {
    const r = validateReport({ message: 'StrideLab measured your movement.', steps: ['Film from the side.', 'Do falling starts.'], check: 'Compare the clips.' }, { ...coaching, plan: null })
    expect(r.steps).toEqual(['Film from the side.'])
  })

  it('never shows internal ids', () => {
    const r = validateReport({ ...base, message: 'To work on this, follow plan PLAN: keep it simple (PLAN, O1).' }, coaching)
    expect(r.message).toBe('To work on this, follow your plan: keep it simple.')
  })
})
