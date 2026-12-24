import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGeminiProvider, geminiVideoIssue, videoFps } from './gemini'

afterEach(() => vi.unstubAllGlobals())

describe('Gemini browser provider', () => {
  it('reports missing server configuration without blocking the analysis page', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ detail: 'Add GEMINI_API_KEY.' }), { status: 200, headers: { 'Content-Type': 'application/json' } })))
    const provider = createGeminiProvider({ model: 'gemini-test' })
    expect(await provider.checkStatus()).toEqual({ state: 'disabled', detail: 'Add GEMINI_API_KEY.' })
  })

  it('surfaces provider rate limits as a recoverable error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Gemini rate limit reached.' }), { status: 429 })))
    const provider = createGeminiProvider({ model: 'gemini-test' })
    await expect(provider.generate({ messages: [{ role: 'user', content: 'Explain O1' }], schema: { type: 'object' } }, { signal: new AbortController().signal })).rejects.toThrow(/rate limit/)
  })

  it('sends an iPhone MOV with its real type and enough frames to see each step', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ text: '{}' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    const video = { file: new File(['clip'], 'start.mov', { type: 'video/quicktime' }), durationS: 4.4 }
    await createGeminiProvider({ model: 'gemini-test' }).generate({ messages: [], schema: {}, video }, { signal: new AbortController().signal })
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).video).toMatchObject({ mimeType: 'video/quicktime', fps: 24 })
  })

  it('looks at fewer frames per second in long clips', () => {
    expect(videoFps(7)).toBe(24)
    expect(videoFps(60)).toBe(8)
    expect(videoFps(3600)).toBe(1)
    expect(videoFps(Number.NaN)).toBe(24)
  })

  it('explains why a clip cannot be sent', () => {
    expect(geminiVideoIssue(new File(['x'], 'clip.m4v', { type: 'video/x-m4v' }))).toBeNull()
    expect(geminiVideoIssue(new File(['x'], 'clip.mov'))).toBeNull()
    expect(geminiVideoIssue(new File(['x'], 'clip.ogv', { type: 'video/ogg' }))).toMatch(/MP4, MOV/)
    expect(geminiVideoIssue(new File([new Uint8Array(12 * 1024 * 1024 + 1)], 'clip.mp4', { type: 'video/mp4' }))).toMatch(/12 MB/)
  })

  it('names a cut-off answer as such', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'Cut off.', kind: 'truncated' }), { status: 502 })))
    const request = createGeminiProvider({ model: 'gemini-test' }).generate({ messages: [], schema: {} }, { signal: new AbortController().signal })
    await expect(request).rejects.toMatchObject({ kind: 'truncated' })
  })
})
