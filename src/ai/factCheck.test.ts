import { describe, expect, it } from 'vitest'
import { syntheticRunner, type RunnerOptions } from '../coaching/__fixtures__/syntheticRunner'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import { LIBRARY } from '../coaching/library'
import { computeAllMeasurements } from '../metrics/measurements'
import type { ContextPhase } from '../coaching/types'
import { clipEvidence, observationEvidence, planEvidence, type Evidence } from './evidence'
import { checkText, keepSupported, quantities, sentences } from './factCheck'

function coachingFor(opts: RunnerOptions, phase: ContextPhase = 'unsure') {
  const a = syntheticRunner({ durationS: 4, ...opts })
  return analyzeCoaching(a, computeAllMeasurements(a.frames, 1000, 1000), phase)
}
const measured: Evidence = {
  texts: ['Your torso lean was: step 1 45°, step 3 22°. The first 0.3 s of movement. To analyze your start, begin recording 1–2 seconds before you move.', '14 steps'],
  degrees: [45, 22],
  seconds: [2.27],
}

describe('reading numbers', () => {
  it('finds each number with its unit, including both ends of a range', () => {
    const read = (t: string) => quantities(t).map((q) => [q.value, q.unit])
    expect(read('62° and 140 degrees at 1.47 s, 250 ms')).toEqual([[62, 'deg'], [140, 'deg'], [1.47, 's'], [0.25, 's']])
    expect(read('9.4 m/s, 2.1 meters, 4.6 steps per second, 60 fps, 20%')).toEqual([[9.4, 'speed'], [2.1, 'm'], [4.6, 'per-s'], [60, 'fps'], [20, 'percent']])
    expect(read('1–2 seconds or 8 to 12 m')).toEqual([[1, 's'], [2, 's'], [8, 'm'], [12, 'm']])
    expect(read('O1 shows a 2D view of a 3-point start')).toEqual([])
  })

  it('keeps a list number with its sentence', () => {
    expect(sentences('Do this: 1. Set up. 2. Go.')).toEqual(['Do this: 1. Set up.', '2. Go.'])
  })

  it('does not split decimals into sentences', () => {
    expect(sentences('At 1.47 s you rose. Then you ran.')).toEqual(['At 1.47 s you rose.', 'Then you ran.'])
  })
})

describe('invented claims are caught', () => {
  it.each([
    ['Your top speed was about 9.4 m/s and your stride length was 2.1 meters.', /9.4 m\/s/],
    ['Your top speed was very high.', /speed/],
    ['Your stride length was too long.', /stride length/],
    ['Your left hamstring is weak.', /strength/],
    ['You were overstriding on step 3.', /overstriding/],
    ['You took 4.6 steps per second across 14 steps.', /4.6 steps per second/],
    ['Add wall drives and A-skips three times a week.', /not in the coaching plan/],
    ['You will knock 0.2 off your 100m.', /performance/],
    ['This will help you run faster.', /performance/],
    ['You will be faster.', /performance/],
    ['Practicing a left-foot lead will help.', /coaching plan/],
    ['Try this drill before training.', /coaching plan/],
    ['Aim for the ideal torso angle.', /ideal/],
    ['Overall technique score: 7/10.', /score/],
    ['Your lean reached 30°.', /30°/],
    ['Your stride length was not good from step 3.', /stride length/],
    ['We cannot measure speed, but your stride length was long.', /stride length/],
  ])('%s', (text, reason) => {
    expect(checkText(text, [measured])).toMatch(reason)
  })
})

describe('correct statements pass', () => {
  it.each([
    'Begin recording 1–2 seconds before you move.',
    'In the first 0.3 s of movement your torso came up.',
    'Your lean changed from 45° to 22°.',
    'You first moved at about 2.3 s.',
    'StrideLab cannot measure your top speed or stride length.',
    'Your ground contact time was not measured.',
    'The clip does not show your reaction time.',
    'This clip shows part of a 100 m sprint.',
    '1. Look at step 3 again.',
  ])('%s', (text) => {
    expect(checkText(text, [measured])).toBeNull()
  })

  it('accepts everything StrideLab itself says', () => {
    const clips = [
      coachingFor({ onsetS: 0.8, setLean: 109, lean: (t) => Math.max(20, 52 - 16 * t) }),
      coachingFor({ onsetS: 0.8, setLean: 86, lean: (t) => (t < 0.9 ? 45 : 20) }),
      coachingFor({ timingAsymmetry: 0.3, kneeBend: { left: 0.07, right: 0.03 }, lean: () => 15 }, 'max-velocity'),
      coachingFor({ fps: 15 }),
    ]
    for (const c of clips) {
      const all = [...c.observations.map(observationEvidence), ...(c.plan ? [planEvidence(c.plan)] : [])]
      expect(all.length).toBeGreaterThan(0)
      for (const e of [...all, clipEvidence(c)]) for (const t of e.texts) expect(keepSupported(t, [e]).removed).toEqual([])
    }
  })

  it('accepts every library entry when the plan is cited, and its drill only then', () => {
    const base = coachingFor({ onsetS: 0.8, setLean: 109 }).plan!
    for (const entry of Object.values(LIBRARY)) {
      const e = planEvidence({ ...base, ...entry })
      for (const t of e.texts) expect(keepSupported(t, [e]).removed).toEqual([])
      expect(checkText(`Your drill is ${entry.drill.name}: do ${entry.drill.dose}.`, [e])).toBeNull()
      expect(checkText(`Your drill is ${entry.drill.name}: do ${entry.drill.dose}.`, [measured])).not.toBeNull()
    }
  })
})
