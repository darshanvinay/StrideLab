import { describe, expect, it } from 'vitest'
import type { CoachingAnalysis, CoachingObservation } from '../coaching/types'
import { buildCoachChatMessages, validateCoachAnswer } from './coachChat'

const observation: CoachingObservation = {
  id: 'O1', category: 'torso-progression', title: 'Torso progression', measured: 'Torso lean changed from 39° to 17°.',
  interval: { startS: 2, endS: 4.13 }, keyTimesS: [2, 4.13], whyItMatters: 'Body angle changes shape push direction.',
  confidence: 'medium', limitations: ['Camera was oblique.'], interpretation: { justified: true, text: 'Progressive rise.' },
  neededEvidence: [], actionable: false, priority: 60, degrees: [39, 17], seconds: [2, 4.13],
}
const coaching = { observations: [observation], assessability: { canAssess: [], cannotAssess: [], stepsDetected: 6, sampleFps: 25, recordingAdvice: ['To analyze your start, begin recording 1–2 seconds before you move.'] } } as unknown as CoachingAnalysis

describe('AI coach follow-up chat', () => {
  it('includes structured evidence and recent conversation', () => {
    const messages = buildCoachChatMessages(coaching, { racePhase: 'acceleration', notes: '' }, [{ role: 'user', content: 'Earlier question' }], 'What changed?')
    expect(messages.at(-1)?.content).toBe('What changed?')
    expect(messages.map((m) => m.content).join(' ')).toContain('O1')
  })

  it('accepts answers grounded in cited observations', () => {
    const result = validateCoachAnswer({ answer: 'Your measured torso lean changed from 39° to 17°.', citedObservationIds: ['o1'], limitations: ['Camera was oblique.'] }, coaching)
    expect(result.citedObservationIds).toEqual(['O1'])
  })

  it('rejects unknown citations and invented numbers', () => {
    expect(() => validateCoachAnswer({ answer: 'This is supported by the clip.', citedObservationIds: ['O9'], limitations: [] }, coaching)).toThrow(/unknown/)
    expect(() => validateCoachAnswer({ answer: 'Your torso reached 25°.', citedObservationIds: ['O1'], limitations: [] }, coaching)).toThrow(/25°/)
  })

  it('lets the coach explain the plan and its numbers only when it cites the plan', () => {
    const plan = {
      title: 'Test your back knee', observed: 'Your back knee was at about 155°.', likelyCause: null, whyItMatters: '', cue: 'Push both blocks away.', nextCheck: '', notJudged: [], filmAgain: null,
      degrees: [155, 121], keyTimesS: [1.97], strengths: [], drill: { name: 'Rear-block spacing test', how: 'Hold for 3 seconds.', dose: '3 starts' },
    }
    const withPlan = { ...coaching, plan } as unknown as CoachingAnalysis
    const answer = 'Try the drill from your plan: your back knee was at 155° at 1.97 s, so hold for 3 seconds.'
    expect(validateCoachAnswer({ answer, citedObservationIds: ['PLAN'], limitations: [] }, withPlan).citedObservationIds).toEqual(['PLAN'])
    expect(() => validateCoachAnswer({ answer, citedObservationIds: ['O1'], limitations: [] }, withPlan)).toThrow(/155°/)
    expect(() => validateCoachAnswer({ answer, citedObservationIds: ['PLAN'], limitations: [] }, coaching)).toThrow(/unknown/)
  })

  it('keeps a good answer that lists too many limitations', () => {
    const r = validateCoachAnswer({ answer: 'Begin recording 1–2 seconds before you move.', citedObservationIds: [], limitations: ['One.', 'Two.', 'Three.', 'Four.'] }, coaching)
    expect(r.answer).toMatch(/1–2 seconds/)
    expect(r.limitations).toHaveLength(3)
  })

  it('removes only the unsupported sentence and reports it', () => {
    const r = validateCoachAnswer({ answer: 'Your torso lean changed from 39° to 17°. Your left hamstring is weak.', citedObservationIds: ['O1'], limitations: [] }, coaching)
    expect(r.answer).toBe('Your torso lean changed from 39° to 17°.')
    expect(r.removed).toEqual([expect.stringMatching(/strength/)])
  })
})
