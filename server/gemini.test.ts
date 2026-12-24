import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildGeminiRequest } from './gemini.ts'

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
    const body = buildGeminiRequest({ ...base, video: { mimeType: 'video/mp4', data: Buffer.from('short clip').toString('base64') } })
    expect(body.systemInstruction?.parts[0].text).toContain('supplied evidence')
    expect(body.contents[0].parts[0]).toMatchObject({ inlineData: { mimeType: 'video/mp4' } })
    expect(body.contents[0].parts[1]).toEqual({ text: 'Explain O1.' })
    expect(body.generationConfig.responseFormat.text).toEqual({ mimeType: 'APPLICATION_JSON', schema: base.schema })
    expect(body.generationConfig).not.toHaveProperty('responseSchema')
  })

  it('accepts iPhone MOV clips under the type Google lists', () => {
    const body = buildGeminiRequest({ ...base, video: { mimeType: 'video/quicktime', data: 'abcd' } })
    expect(body.contents[0].parts[0]).toMatchObject({ inlineData: { mimeType: 'video/quicktime' } })
  })

  it('rejects malformed media and oversized context before calling Gemini', () => {
    expect(() => buildGeminiRequest({ ...base, video: { mimeType: 'image/jpeg', data: 'abcd' } })).toThrow(/Unsupported/)
    expect(() => buildGeminiRequest({ ...base, messages: [{ role: 'user', content: 'x'.repeat(40001) }] })).toThrow(/too large/)
  })
})
