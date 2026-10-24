import { describe, expect, it } from 'vitest'
import type { CoachingAnalysis, CoachingObservation } from '../coaching/types'
import { buildCoachChatMessages, validateCoachAnswer } from './coachChat'

const observation: CoachingObservation = {
  id: 'O1', category: 'torso-progression', title: 'Torso progression', measured: 'Torso lean changed from 39° to 17°.',
  interval: { startS: 2, endS: 4.13 }, keyTimesS: [2, 4.13], whyItMatters: 'Body angle changes shape push direction.',
  confidence: 'medium', limitations: ['Camera was oblique.'], interpretation: { justified: true, text: 'Progressive rise.' },
  neededEvidence: [], actionable: false, priority: 60, degrees: [39, 17], seconds: [2, 4.13],
}
const coaching = { observations: [observation], assessability: { recordingAdvice: [] } } as unknown as CoachingAnalysis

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
})
