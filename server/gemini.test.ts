import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildGeminiRequest, readGeminiReply } from './gemini.ts'

afterEach(() => vi.restoreAllMocks())

const base = {
  messages: [
    { role: 'system' as const, content: 'Use only supplied evidence.' },
    { role: 'user' as const, content: 'Explain O1.' },
  ],
  schema: { type: 'object', properties: { answer: { type: 'string' } } },
}

describe('Gemini server request', () => {
  it('puts the video before the evidence text and keeps the system instruction separate', () => {
    const body = buildGeminiRequest({ ...base, video: { mimeType: 'video/mp4', data: Buffer.from('short clip').toString('base64'), fps: 24 } })
    expect(body.systemInstruction?.parts[0].text).toContain('supplied evidence')
    expect(body.contents[0].parts[0]).toMatchObject({ inlineData: { mimeType: 'video/mp4' }, videoMetadata: { fps: 24 } })
    expect(body.contents[0].parts[1]).toEqual({ text: 'Explain O1.' })
    expect(body.generationConfig.responseFormat.text).toEqual({ mimeType: 'APPLICATION_JSON', schema: base.schema })
    expect(body.generationConfig).not.toHaveProperty('responseSchema')
  })

  it('accepts iPhone MOV clips under the type Google lists', () => {
    const body = buildGeminiRequest({ ...base, video: { mimeType: 'video/quicktime', data: 'abcd', fps: 24 } })
    expect(body.contents[0].parts[0]).toMatchObject({ inlineData: { mimeType: 'video/quicktime' } })
  })

  it('rejects malformed media and oversized context before calling Gemini', () => {
    expect(() => buildGeminiRequest({ ...base, video: { mimeType: 'image/jpeg', data: 'abcd', fps: 24 } })).toThrow(/Unsupported/)
    for (const fps of [0, 25, Number.NaN]) {
      expect(() => buildGeminiRequest({ ...base, video: { mimeType: 'video/quicktime', data: 'abcd', fps } })).toThrow(/frame rate/)
    }
    expect(() => buildGeminiRequest({ ...base, messages: [{ role: 'user', content: 'x'.repeat(40001) }] })).toThrow(/too large/)
  })
})

describe('Gemini reply', () => {
  const reply = (text: string, finishReason?: string) => ({ candidates: [{ content: { parts: [{ text }] }, finishReason }] })

  it('returns only a finished answer, without the model’s thoughts', () => {
    expect(readGeminiReply(200, reply('{"a":1}', 'STOP'))).toEqual({ text: '{"a":1}' })
    expect(readGeminiReply(200, { candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: '{}' }] }, finishReason: 'STOP' }] })).toEqual({ text: '{}' })
  })

  it('does not pass on an answer that was cut off or blocked', () => {
    expect(readGeminiReply(200, reply('{"a":', 'MAX_TOKENS'))).toMatchObject({ kind: 'truncated' })
    expect(readGeminiReply(200, reply('{"a":', 'SAFETY'))).toMatchObject({ kind: 'declined' })
    expect(readGeminiReply(200, { promptFeedback: { blockReason: 'OTHER' } })).toMatchObject({ kind: 'declined' })
    expect(readGeminiReply(200, {})).toMatchObject({ status: 502 })
  })

  it('reports a wrong key as a setup problem, although Google answers with 400', () => {
    const wrongKey = { error: { message: 'API key not valid.', details: [{ reason: 'API_KEY_INVALID' }] } }
    expect(readGeminiReply(400, wrongKey)).toMatchObject({ status: 503, error: expect.stringContaining('key') })
    expect(readGeminiReply(400, { error: { message: 'Bad field.' } })).toMatchObject({ status: 502 })
    expect(readGeminiReply(404, {})).toMatchObject({ status: 503, error: expect.stringContaining('model') })
    expect(readGeminiReply(429, {})).toMatchObject({ status: 429 })
  })
})
