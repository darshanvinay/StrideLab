import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 17 * 1024 * 1024
const MAX_VIDEO_BYTES = 12 * 1024 * 1024
const MAX_TEXT_CHARS = 40000
const requestTimes = new Map<string, number[]>()
const MODEL = () => process.env.VITE_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'

interface RequestPayload {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  schema: Record<string, unknown>
  video?: { mimeType: string; data: string }
}

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } }

function send(res: ServerResponse, status: number, data: object) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' })
  res.end(JSON.stringify(data))
}

async function readBody(req: IncomingMessage): Promise<string> {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new Error('Request exceeds the AI upload limit.')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

export function buildGeminiRequest(payload: RequestPayload) {
  if (!Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > 12) throw new Error('Invalid message history.')
  if (!payload.schema || typeof payload.schema !== 'object' || Array.isArray(payload.schema)) throw new Error('Invalid response schema.')
  if (payload.messages.some((message) => !message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string')) throw new Error('Invalid message history.')
  const system = payload.messages.filter((message) => message.role === 'system').map((message) => message.content).join('\n')
  if (system.length > MAX_TEXT_CHARS) throw new Error('AI context is too large.')
  const contents = payload.messages.filter((message) => message.role !== 'system').map((message) => {
    if (typeof message.content !== 'string' || message.content.length > MAX_TEXT_CHARS) throw new Error('AI context is too large.')
    return { role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] as GeminiPart[] }
  })
  if (!contents.length) throw new Error('A user message is required.')
  if (payload.video) {
    if (!['video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg'].includes(payload.video.mimeType)) throw new Error('Unsupported video format.')
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload.video.data) || Buffer.byteLength(payload.video.data, 'base64') > MAX_VIDEO_BYTES) throw new Error('Video exceeds the AI upload limit or is malformed.')
    // Gemini's video guide recommends placing video before the accompanying text.
    contents[0].parts.unshift({ inlineData: { mimeType: payload.video.mimeType, data: payload.video.data } })
  }
  return {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents,
    // `responseFormat` takes standard JSON Schema. The older `responseSchema` rejects keywords such as additionalProperties.
    generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: payload.schema } }, maxOutputTokens: 4096 },
  }
}

export async function handleCoachRequest(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET') {
    send(res, 200, process.env.GEMINI_API_KEY ? { model: MODEL() } : { detail: 'Add GEMINI_API_KEY to the server environment.' })
    return
  }
  if (req.method !== 'POST') { send(res, 405, { error: 'Method not allowed.' }); return }
  const key = process.env.GEMINI_API_KEY
  if (!key) { send(res, 503, { error: 'Gemini is not configured on this server.' }); return }
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) { send(res, 415, { error: 'JSON request required.' }); return }
  const origin = req.headers.origin
  const host = req.headers['x-forwarded-host'] ?? req.headers.host
  if (origin && host) {
    let originHost: string
    try { originHost = new URL(origin).host } catch { send(res, 403, { error: 'Invalid request origin.' }); return }
    if (originHost !== host) { send(res, 403, { error: 'Cross-origin AI requests are not allowed.' }); return }
  }
  const ip = (req.socket.remoteAddress ?? 'unknown').slice(0, 100)
  const recent = (requestTimes.get(ip) ?? []).filter((time) => Date.now() - time < 60000)
  if (recent.length >= 8) { send(res, 429, { error: 'Too many AI requests. Try again in a minute.' }); return }
  recent.push(Date.now())
  requestTimes.set(ip, recent)
  try {
    const payload = JSON.parse(await readBody(req)) as RequestPayload
    const body = buildGeminiRequest(payload)
    const model = MODEL()
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error('Invalid Gemini model configuration.')
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(90000),
    })
    const result = await upstream.json() as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; error?: { message?: string } }
    if (!upstream.ok) {
      const status = upstream.status === 429 ? 429 : upstream.status === 401 || upstream.status === 403 ? 503 : 502
      send(res, status, { error: status === 429 ? 'Gemini rate limit reached. Try again later.' : status === 503 ? 'Gemini API key or model access is invalid.' : `Gemini request failed: ${result.error?.message?.slice(0, 180) ?? upstream.status}.` })
      return
    }
    const candidate = result.candidates?.[0]
    const text = candidate?.content?.parts?.map((part) => part.text ?? '').join('')
    if (!text) { send(res, 502, { error: `Gemini returned no text${candidate?.finishReason ? ` (${candidate.finishReason})` : ''}.` }); return }
    send(res, 200, { text })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed.'
    const inputError = /Invalid|Unsupported|exceeds|malformed|required|too large/.test(message)
    send(res, inputError ? 400 : 502, { error: inputError ? message : 'Gemini could not complete the request.' })
  }
}
