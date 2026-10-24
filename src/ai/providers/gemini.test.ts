import { afterEach, describe, expect, it, vi } from 'vitest'
import { createGeminiProvider } from './gemini'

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
})
