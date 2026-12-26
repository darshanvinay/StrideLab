import { describe, expect, it } from 'vitest'
import { syntheticRunner } from '../coaching/__fixtures__/syntheticRunner'
import { analyzeCoaching } from '../coaching/analyzeCoaching'
import { computeAllMeasurements } from '../metrics/measurements'
import { generateCoachReport } from './coachReport'
import { buildCoachMessages, buildCoachPayload } from './prompt'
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

  it('sends structured observations and definitions — not raw frames or angle series', () => {
    const payload = buildCoachPayload(coaching, ctx)
    expect(payload.observations[0]).toMatchObject({ id: 'O1', interpretationJustified: true, actionable: true })
    expect(payload.definitions.widestFootSplit).toMatch(/feet are furthest apart/)
    const json = JSON.stringify(payload)
    expect(json).not.toMatch(/landmarks|visibility|"x":|frames"/)
    expect(json.length).toBeLessThan(8000)
  })

  const good = { message: 'Your start position is steady. Your body then comes up all at once.', steps: ['Set up as usual.', 'Think about staying low.'], check: 'Compare two clips from the side.' }
  const signal = new AbortController().signal

  it('asks only about the plan, so the model has no measurements to repeat', async () => {
    const provider = fakeProvider([() => JSON.stringify(good)])
    const report = await generateCoachReport(provider, coaching, ctx, { signal })
    expect(report).toEqual({ ...good, removed: [] })
    const sent = provider.requests[0].messages[1].content
    expect(sent).toContain(coaching.plan!.drill.name)
    expect(sent).not.toContain('"observations"')
    expect(provider.requests).toHaveLength(1)
  })

  it('retries once after malformed output, without sending the clip again', async () => {
    const provider = fakeProvider([() => 'Sure! {"message": "oops"', () => JSON.stringify(good)])
    const report = await generateCoachReport(provider, coaching, ctx, { signal, video: { file: new File(['x'], 'a.mp4'), durationS: 3 } })
    expect(provider.requests.map((r) => r.video !== undefined)).toEqual([true, false])
    expect(provider.requests[1].messages.at(-1)?.content).toMatch(/did not contain a JSON object|not valid JSON|did not match/)
    expect(report.message).toBe(good.message)
  })

  it('gives the model one chance to replace unsupported sentences, and keeps the better answer', async () => {
    const bad = { ...good, steps: [...good.steps, 'Do wall drives.', 'Your hamstring is weak.'] }
    const provider = fakeProvider([() => JSON.stringify(bad), () => JSON.stringify(good)])
    expect((await generateCoachReport(provider, coaching, ctx, { signal })).removed).toEqual([])
    expect(provider.requests[1].messages.at(-1)?.content).toMatch(/"Do wall drives\."/)

    const stubborn = fakeProvider([() => JSON.stringify(bad), () => 'broken'])
    const kept = await generateCoachReport(stubborn, coaching, ctx, { signal })
    expect(kept.steps).toEqual(good.steps)
    expect(kept.removed).toHaveLength(2)
  })

  it('keeps the first answer when the correction cannot be reached', async () => {
    const provider = fakeProvider([
      () => JSON.stringify({ ...good, steps: ['Set up as usual.', 'Do wall drives.'] }),
      () => {
        throw new Error('offline')
      },
    ])
    expect((await generateCoachReport(provider, coaching, ctx, { signal })).steps).toEqual(['Set up as usual.'])
  })

  it('sends the measurements when the clip has no plan', () => {
    const [, user] = buildCoachMessages({ ...coaching, plan: null }, ctx)
    expect(user.content).toContain('"observations"')
  })
})
