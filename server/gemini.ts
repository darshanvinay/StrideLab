import type { IncomingMessage, ServerResponse } from 'node:http'

const MAX_BODY_BYTES = 17 * 1024 * 1024
const MAX_VIDEO_BYTES = 12 * 1024 * 1024
const MAX_TEXT_CHARS = 40000
/** A chat sends up to 12 messages, and a correction adds 2. */
const MAX_MESSAGES = 14
/** Highest frame rate Gemini accepts. Its default of 1 per second would miss most sprint steps. */
const MAX_VIDEO_FPS = 24
/** Includes any thinking the model does before it answers. */
const MAX_OUTPUT_TOKENS = 8192
const requestTimes = new Map<string, number[]>()
const MODEL = () => process.env.VITE_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'

interface RequestPayload {
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[]
  schema: Record<string, unknown>
  video?: { mimeType: string; data: string; fps: number }
}

type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string }; videoMetadata: { fps: number } }

/** The parts of a generateContent reply that StrideLab reads. */
interface GeminiReply {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number }
  error?: { message?: string; details?: { reason?: string }[] }
}

/** What went wrong, for the browser. */
export interface CoachError {
  status: number
  error: string
  kind?: 'truncated' | 'declined'
}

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
  if (!Array.isArray(payload.messages) || payload.messages.length === 0 || payload.messages.length > MAX_MESSAGES) throw new Error('Invalid message history.')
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
    const { fps } = payload.video
    if (typeof fps !== 'number' || !(fps > 0 && fps <= MAX_VIDEO_FPS)) throw new Error('Invalid video frame rate.')
    // Gemini's video guide recommends placing video before the accompanying text.
    contents[0].parts.unshift({ inlineData: { mimeType: payload.video.mimeType, data: payload.video.data }, videoMetadata: { fps } })
  }
  return {
    systemInstruction: system ? { parts: [{ text: system }] } : undefined,
    contents,
    // `responseFormat` takes standard JSON Schema. The older `responseSchema` rejects keywords such as additionalProperties.
    generationConfig: { responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: payload.schema } }, maxOutputTokens: MAX_OUTPUT_TOKENS },
  }
}

/** Turns Gemini's reply into the answer text, or into an error when there is no complete answer. */
export function readGeminiReply(httpStatus: number, reply: GeminiReply): { text: string } | CoachError {
  if (httpStatus < 200 || httpStatus > 299) {
    // Google answers a wrong key with 400, not 401.
    const badKey = reply.error?.details?.some((detail) => detail.reason === 'API_KEY_INVALID')
    if (badKey || httpStatus === 401 || httpStatus === 403) return { status: 503, error: 'Gemini API key or model access is invalid.' }
    if (httpStatus === 404) return { status: 503, error: 'The configured Gemini model was not found.' }
    if (httpStatus === 429) return { status: 429, error: 'Gemini rate limit reached. Try again later.' }
    return { status: 502, error: `Gemini request failed: ${reply.error?.message?.slice(0, 180) ?? httpStatus}.` }
  }
  const candidate = reply.candidates?.[0]
  const reason = candidate?.finishReason
  if (reason === 'MAX_TOKENS') return { status: 502, kind: 'truncated', error: 'The AI answer was cut off before it was finished.' }
  if (reply.promptFeedback?.blockReason || (reason && reason !== 'STOP')) {
    return { status: 502, kind: 'declined', error: `Gemini did not answer this request (${reply.promptFeedback?.blockReason ?? reason}).` }
  }
  const text = candidate?.content?.parts?.filter((part) => !part.thought).map((part) => part.text ?? '').join('')
  return text ? { text } : { status: 502, error: 'Gemini returned no text.' }
}

export async function handleCoachRequest(req: IncomingMessage, res: ServerResponse) {
  if (req.method === 'GET') {
    send(res, 200, process.env.GEMINI_API_KEY?.trim() ? { model: MODEL() } : { detail: 'Add GEMINI_API_KEY to the server environment.' })
    return
  }
  if (req.method !== 'POST') { send(res, 405, { error: 'Method not allowed.' }); return }
  const key = process.env.GEMINI_API_KEY?.trim()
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
    const raw = await readBody(req)
    let payload: RequestPayload
    try { payload = JSON.parse(raw) as RequestPayload } catch { throw new Error('Invalid JSON request.') }
    const body = buildGeminiRequest(payload)
    const model = MODEL()
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error('Invalid Gemini model configuration.')
    const upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body), signal: AbortSignal.timeout(90000),
    })
    const reply = await upstream.json() as GeminiReply
    // Token counts are what Google bills, so whoever runs the server can see the cost of each request.
    const usage = reply.usageMetadata
    if (usage) console.info(`[StrideLab] Gemini ${model}: ${usage.promptTokenCount ?? 0} tokens in, ${(usage.candidatesTokenCount ?? 0) + (usage.thoughtsTokenCount ?? 0)} out`)
    const result = readGeminiReply(upstream.status, reply)
    if ('text' in result) { send(res, 200, result); return }
    console.warn(`[StrideLab] Gemini: ${result.error}`)
    send(res, result.status, { error: result.error, kind: result.kind })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI request failed.'
    const inputError = /Invalid|Unsupported|exceeds|malformed|required|too large/.test(message)
    send(res, inputError ? 400 : 502, { error: inputError ? message : 'Gemini could not complete the request.' })
  }
}
