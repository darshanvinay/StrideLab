import { mimeTypeOf } from '../../lib/validateVideo'
import { ProviderError, type CoachProvider, type CoachVideo, type GenerateRequest, type ProviderStatus } from '../types'

const MAX_GEMINI_VIDEO_BYTES = 12 * 1024 * 1024

const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg']

/** Highest frame rate Gemini accepts. */
const MAX_FPS = 24
/** Limits the cost of long clips. At about 70 tokens a frame, this is about 34,000 tokens. */
const MAX_FRAMES = 480

/** Frames per second Gemini should look at: as many as it accepts, fewer for long clips. */
export function videoFps(durationS: number): number {
  if (!(durationS > 0)) return MAX_FPS
  return Math.min(MAX_FPS, Math.max(1, Math.floor(MAX_FRAMES / durationS)))
}

function videoMime(file: File): string | null {
  const type = mimeTypeOf(file).toLowerCase()
  if (type === 'video/x-m4v') return 'video/mp4'
  return VIDEO_TYPES.includes(type) ? type : null
}

/** Why this clip can't be sent to Gemini, or null if it can. */
export function geminiVideoIssue(file: File): string | null {
  if (!videoMime(file)) return 'Gemini accepts MP4, MOV, WebM or MPEG clips. Re-export this video in one of those formats to use the AI coach. Your measurements remain available.'
  if (file.size > MAX_GEMINI_VIDEO_BYTES) return 'This clip is over the 12 MB AI upload limit. Trim or compress it to use the AI coach. Your measurements remain available.'
  return null
}

async function encodeVideo({ file, durationS }: CoachVideo, signal: AbortSignal): Promise<{ mimeType: string; data: string; fps: number }> {
  const mimeType = videoMime(file)
  const issue = geminiVideoIssue(file)
  if (!mimeType || issue) throw new ProviderError('request-failed', issue ?? 'Unsupported video format.')
  if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mimeType, data: btoa(binary), fps: videoFps(durationS) }
}

async function readResponse(res: Response): Promise<{ text?: string; model?: string; detail?: string; error?: string; kind?: string }> {
  try { return await res.json() as { text?: string; model?: string; detail?: string; error?: string; kind?: string } }
  catch { throw new ProviderError('invalid-response', 'The AI server returned an invalid response.') }
}

export function createGeminiProvider({ model }: { model: string }): CoachProvider {
  return {
    id: 'gemini', label: 'Gemini', model, acceptsVideo: true,
    async checkStatus(signal): Promise<ProviderStatus> {
      try {
        const res = await fetch('/api/coach', { signal })
        const body = await readResponse(res)
        if (!res.ok) return { state: 'unreachable', detail: body.error ?? 'AI server unavailable.' }
        if (!body.model) return { state: 'disabled', detail: body.detail ?? 'Add GEMINI_API_KEY to the server environment.' }
        return { state: 'ready', detail: `Gemini ${body.model}` }
      } catch (err) {
        if (signal?.aborted) throw err
        return { state: 'unreachable', detail: err instanceof Error ? err.message : 'AI server unavailable.' }
      }
    },
    async generate(request: GenerateRequest, { signal }): Promise<string> {
      const video = request.video ? await encodeVideo(request.video, signal) : undefined
      let res: Response
      try {
        res = await fetch('/api/coach', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, signal,
          body: JSON.stringify({ messages: request.messages, schema: request.schema, video }),
        })
      } catch (err) {
        if (signal.aborted) throw err
        throw new ProviderError('unreachable', 'Could not reach the StrideLab AI server.')
      }
      const body = await readResponse(res)
      if (body.kind === 'truncated') throw new ProviderError('truncated', body.error ?? 'The AI answer was cut off.')
      if (body.kind === 'declined') throw new ProviderError('request-failed', body.error ?? 'Gemini did not answer this request.')
      if (!res.ok) throw new ProviderError(res.status === 429 ? 'request-failed' : res.status >= 500 ? 'unreachable' : 'request-failed', body.error ?? `AI request failed (HTTP ${res.status}).`)
      if (!body.text) throw new ProviderError('invalid-response', 'Gemini returned an empty response.')
      return body.text
    },
  }
}
