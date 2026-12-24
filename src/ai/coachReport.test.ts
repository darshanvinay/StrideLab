import { describe, expect, it } from 'vitest'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import { computeAllMeasurements } from '../metrics/measurements'
import { generateCoachReport } from './coachReport'
import { buildCoachPayload } from './prompt'
import type { CoachProvider, GenerateRequest } from './types'

function coachingFor(lean: (t: number) => number) {
  const analysis = syntheticRunner({ onsetS: 0.5, durationS: 3, lean })
  return analyzeCoaching(analysis, computeAllMeasurements(analysis.frames, 1000, 1000), 'unsure')
}

/** Provider that records requests and replays scripted model outputs. */
function fakeProvider(outputs: ((req: GenerateRequest) => string)[]): CoachProvider & { requests: GenerateRequest[] } {
  const requests: GenerateRequest[] = []
  return {
    id: 'fake',
    label: 'Fake',
    model: 'fake',
    requests,
    checkStatus: async () => ({ state: 'ready' }),
    generate: async (req) => {
      requests.push(structuredClone(req))
      return outputs[Math.min(requests.length - 1, outputs.length - 1)](req)
    },
  }
}

const ctx = { racePhase: 'unsure' as const, notes: 'High-school sprinter' }

describe('AI coach report pipeline', () => {
  const coaching = coachingFor((t) => (t < 0.9 ? 45 : 20)) // abrupt torso rise after a visible start
  const top = coaching.observations[0]

  it('sends structured observations and definitions — not raw frames or angle series', () => {
    const payload = buildCoachPayload(coaching, ctx)
    expect(payload.observations[0]).toMatchObject({ id: 'O1', interpretationJustified: true, actionable: true })
    expect(payload.definitions.widestFootSplit).toMatch(/feet are furthest apart/)
    const json = JSON.stringify(payload)
    expect(json).not.toMatch(/landmarks|visibility|"x":|frames"/)
    expect(json.length).toBeLessThan(8000)
  })

  it('keeps supported explanations and an actionable next step; removes unsupported content', async () => {
    const provider = fakeProvider([
      () =>
        JSON.stringify({
          assessmentSummary: 'The video shows your start and your first steps from the side.',
          explanations: [
            { observationId: top.id, headline: 'Your torso popped up in one step', explanation: 'Most of your rise happened in a single step.', whyItMatters: 'It shapes the direction of your push.' },
            { observationId: 'O2', headline: 'Ideal start', explanation: 'Your start was at the ideal angle.', whyItMatters: 'Good starts matter.' },
          ],
          nextStep: { observationId: top.id, focus: 'Rise a little with every step instead of all at once.' },
          limitations: ['One camera angle only.', 'This will make you run faster.'],
        }),
    ])
    const report = await generateCoachReport(provider, coaching, ctx, { signal: new AbortController().signal })
    expect(Object.keys(report.explanations)).toEqual([top.id])
    expect(report.nextStep).toMatchObject({ observationId: top.id })
    expect(report.limitations).toEqual(['One camera angle only.'])
    expect(report.removed.map((r) => r.reason)).toEqual([expect.stringMatching(/ideal/), expect.stringMatching(/performance/)])
    expect(provider.requests[0].schema).toHaveProperty('properties.explanations')
  })

  it('retries once after malformed output, feeding the error back', async () => {
    const good = JSON.stringify({
      assessmentSummary: 'The video shows your start and first steps.',
      explanations: [],
      nextStep: { observationId: top.id, focus: 'Review your first steps with your coach.' },
      limitations: [],
    })
    const provider = fakeProvider([() => 'Sure! {"assessmentSummary": "oops"', () => good])
    const report = await generateCoachReport(provider, coaching, ctx, { signal: new AbortController().signal, video: { file: new File(['x'], 'a.mp4'), durationS: 3 } })
    // The retry only fixes the format, so the clip goes out once.
    expect(provider.requests.map((r) => r.video !== undefined)).toEqual([true, false])
    expect(provider.requests).toHaveLength(2)
    expect(provider.requests[1].messages.at(-1)?.content).toMatch(/did not contain a JSON object|not valid JSON|did not match/)
    expect(report.nextStep).not.toBeNull()
  })

  it('explains measured-only observations without turning them into coaching advice', async () => {
    const analysis = syntheticRunner({ onsetS: 0, durationS: 3, lean: (t) => 40 - 8 * t })
    const partial = analyzeCoaching(analysis, computeAllMeasurements(analysis.frames, 1000, 1000), 'unsure')
    expect(partial.observations.length).toBeGreaterThan(0)
    expect(partial.personalizedCoachingPossible).toBe(false)

    const first = partial.observations[0]
    const provider = fakeProvider([
      () =>
        JSON.stringify({
          assessmentSummary: 'The clip contains measurable movement, but the race phase is not known.',
          explanations: [
            {
              observationId: first.id,
              headline: 'A measurement with limits',
              explanation: 'StrideLab measured this movement, but the available evidence does not support a coaching conclusion.',
              whyItMatters: first.whyItMatters,
            },
          ],
          nextStep: { observationId: first.id, focus: first.neededEvidence[0] ?? 'Record a clearer clip for confirmation.' },
          limitations: [],
        }),
    ])

    const report = await generateCoachReport(provider, partial, ctx, { signal: new AbortController().signal })
    expect(report.explanations[first.id]).toBeDefined()
    expect(report.nextStep).not.toBeNull()
  })
})
