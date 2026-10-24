import { describe, expect, it } from 'vitest'
import type { CoachingObservation } from '../coaching/types'
import type { RawReport } from './reportSchema'
import { checkText, extractJson, mentionedDegrees, mentionedSeconds, parseRawReport, ReportFormatError, validateReport } from './validateReport'

function obs(partial: Partial<CoachingObservation> & { id: string }): CoachingObservation {
  return {
    category: 'torso-progression',
    title: 'Torso',
    measured: 'measured',
    interval: { startS: 1, endS: 2 },
    keyTimesS: [1.2, 1.47],
    whyItMatters: 'Matters.',
    confidence: 'medium',
    limitations: [],
    interpretation: { justified: true, text: 'Sudden rise.' },
    neededEvidence: [],
    actionable: true,
    priority: 90,
    degrees: [45, 22, 23],
    seconds: [1.2, 1.47],
    ...partial,
  }
}

const observations = [
  obs({ id: 'O1' }),
  obs({ id: 'O2', category: 'start-position', actionable: false, interpretation: { justified: false, text: 'No reference.' }, degrees: [50], seconds: [0, 0.6] }),
]

const base: RawReport = {
  assessmentSummary: 'This side-on clip shows your start and six steps.',
  explanations: [
    { observationId: 'O1', headline: 'Your torso rose suddenly', explanation: 'Your lean went from 45° to 22° in one step at 1.47 s.', whyItMatters: 'It shapes how you push.' },
    { observationId: 'o2', headline: 'Start position', explanation: 'You started at about 50° of lean.', whyItMatters: 'Context for your first push.' },
  ],
  nextStep: { observationId: 'O1', focus: 'Rise gradually over your first steps.', cue: 'Push, push, rise', drill: 'Wall drill: lean into a wall and march.' },
  limitations: ['Single 2D camera.'],
}

describe('text parsing helpers', () => {
  it('finds angles and times', () => {
    expect(mentionedDegrees('about 62° and 140 degrees, not 5 m')).toEqual([62, 140])
    expect(mentionedSeconds('at 1.47 s and 250 ms, over 6 steps')).toEqual([1.47, 0.25])
  })
  it('extracts JSON from think blocks and code fences', () => {
    expect(extractJson('<think>hmm {x}</think>\n```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(() => extractJson('no json here')).toThrow(ReportFormatError)
  })
  it('rejects reports missing required fields', () => {
    expect(() => parseRawReport(JSON.stringify({ assessmentSummary: 'Only a summary here.' }))).toThrow(ReportFormatError)
    expect(parseRawReport(JSON.stringify(base)).explanations).toHaveLength(2)
  })
})

describe('checkText (prohibited claims)', () => {
  const o = [observations[0]]
  it.each([
    ['This will help you run faster.', /performance/],
    ['Aim for the ideal torso angle.', /ideal/],
    ['Your knee should be around 90° here.', /target|angle/],
    ['Overall technique score: 7/10.', /score/],
  ])('rejects "%s"', (text, reason) => {
    expect(checkText(text, o)).toMatch(reason)
  })
  it('allows training durations in drills but still checks angles there', () => {
    expect(checkText('Wall drill: 3 x 20 s.', o, { prescriptive: true })).toBeNull()
    expect(checkText('Hold your knee at 90°.', o, { prescriptive: true })).toMatch(/90°/)
    expect(checkText('Do this and you will run faster.', o, { prescriptive: true })).toMatch(/performance/)
  })
  it('accepts cautious, supported text', () => {
    expect(checkText('Your lean changed from 45° to 22°, which may be worth reviewing at 1.47 s.', o)).toBeNull()
  })
})

describe('validateReport', () => {
  it('keeps supported explanations, matching ids case-insensitively', () => {
    const r = validateReport(base, observations)
    expect(Object.keys(r.explanations)).toEqual(['O1', 'O2'])
    expect(r.nextStep).toEqual({ observationId: 'O1', focus: base.nextStep.focus, cue: 'Push, push, rise', drill: base.nextStep.drill })
    expect(r.removed).toHaveLength(0)
  })

  it('drops explanations for unknown observations or with invented numbers', () => {
    const r = validateReport(
      {
        ...base,
        explanations: [
          { observationId: 'O9', headline: 'Ghost', explanation: 'Something we never measured.', whyItMatters: 'It does not.' },
          { observationId: 'O1', headline: 'Lean', explanation: 'Your lean reached 30° at step 2.', whyItMatters: 'It shapes how you push.' },
          { observationId: 'O2', headline: 'Start', explanation: 'You moved at 0.9 s.', whyItMatters: 'Context for the push.' },
        ],
      },
      observations,
    )
    expect(r.explanations).toEqual({})
    expect(r.removed.map((x) => x.reason)).toEqual([expect.stringMatching(/unknown/), expect.stringMatching(/30°/), expect.stringMatching(/0.9 s/)])
  })

  it('does not accept a number that only appears in a different observation', () => {
    const r = validateReport(
      { ...base, explanations: [{ observationId: 'O1', headline: 'Lean', explanation: 'You started at 50°.', whyItMatters: 'It shapes how you push.' }] },
      observations,
    )
    expect(r.explanations.O1).toBeUndefined()
  })

  it('strips a cue/drill attached to a non-actionable observation but keeps the focus', () => {
    const r = validateReport({ ...base, explanations: [], nextStep: { ...base.nextStep, observationId: 'O2' } }, [observations[1]])
    expect(r.nextStep).toEqual({ observationId: 'O2', focus: base.nextStep.focus, cue: null, drill: null })
    expect(r.removed[0].section).toBe('cue/drill')
  })

  it('drops a next step that promises speed', () => {
    const r = validateReport({ ...base, nextStep: { ...base.nextStep, focus: 'Fix this and you will run faster.' } }, observations)
    expect(r.nextStep).toBeNull()
  })

  it('drops internal schema field names leaked as user-facing text', () => {
    const r = validateReport({ ...base, nextStep: { ...base.nextStep, focus: 'neededEvidence' } }, observations)
    expect(r.nextStep).toBeNull()
    expect(r.removed[0].reason).toMatch(/internal report field name/)
  })

  it('requires the next step to use the highest-priority eligible observation', () => {
    const r = validateReport({ ...base, nextStep: { ...base.nextStep, observationId: 'O2' } }, observations)
    expect(r.nextStep).toBeNull()
    expect(r.removed[0].reason).toMatch(/highest-priority eligible observation/)
  })

  it('removes a summary with an unsupported number and bad limitations', () => {
    const r = validateReport({ ...base, assessmentSummary: 'Your knee reached 15° which is unusual.', limitations: ['Fine.', 'Your score is 6/10.'] }, observations)
    expect(r.assessmentSummary).toBeNull()
    expect(r.limitations).toEqual(['Fine.'])
  })
})
