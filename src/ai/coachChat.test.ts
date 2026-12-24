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
    const result = validateCoachAnswer({ answer: 'Your measured torso lean changed from 39° to 17°.', citedObservationIds: ['o1'] }, coaching)
    expect(result.citedObservationIds).toEqual(['O1'])
  })

  it('rejects unknown citations and invented numbers', () => {
    expect(() => validateCoachAnswer({ answer: 'This is supported by the clip.', citedObservationIds: ['O9'] }, coaching)).toThrow(/unknown/)
    expect(() => validateCoachAnswer({ answer: 'Your torso reached 25°.', citedObservationIds: ['O1'] }, coaching)).toThrow(/25°/)
  })

  const plan = {
    title: 'Test your back knee', observed: 'Your back knee was at about 155°.', likelyCause: null, whyItMatters: '', cue: 'Push both blocks away.', nextCheck: '', notJudged: [], filmAgain: null,
    degrees: [155, 121], keyTimesS: [1.97], strengths: [],
    drill: { name: 'Rear-block spacing test', how: 'Move the rear block one notch forward. Alternate between your usual setting and the new one, and time or film each 10 m start.', dose: '3 starts per setting over 10 m, with 3 minutes of rest' },
  }
  const withPlan = { ...coaching, plan } as unknown as CoachingAnalysis

  it('answers "how do I do this drill" as a list, whether or not the model cites the plan', () => {
    const answer = [
      'Follow plan PLAN:',
      '1. Do your normal warm-up, then set your blocks as usual.',
      '2. Do one start over 10 m. Have a friend film it from the side.',
      '3. Move the rear block 1 notch forward and do the next start.',
      '4. Take turns until you have done 3 block starts with each setting. Rest 3 minutes between them.',
      '5. Think about pushing both blocks away behind you.',
      'Keep the new setting only if it is at least as quick and feels as strong.',
    ].join('\n')
    for (const citedObservationIds of [['PLAN'], []]) {
      const r = validateCoachAnswer({ answer, citedObservationIds }, withPlan)
      expect(r.removed).toEqual([])
      expect(r.answer).toBe(answer.replace('Follow plan PLAN', 'Follow your plan'))
    }
    expect(() => validateCoachAnswer({ answer, citedObservationIds: ['PLAN'] }, coaching)).toThrow(/unknown/)
  })

  it('removes only the unsupported sentence and reports it', () => {
    const r = validateCoachAnswer({ answer: 'Your torso lean changed from 39° to 17°. Your left hamstring is weak.', citedObservationIds: ['O1'] }, coaching)
    expect(r.answer).toBe('Your torso lean changed from 39° to 17°.')
    expect(r.removed).toEqual([{ text: 'Your left hamstring is weak.', reason: expect.stringMatching(/strength/) }])
  })
})
