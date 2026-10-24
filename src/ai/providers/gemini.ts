import { ProviderError, type CoachProvider, type GenerateRequest, type ProviderStatus } from '../types'

export const MAX_GEMINI_VIDEO_BYTES = 12 * 1024 * 1024

function videoMime(file: File): string | null {
  const type = file.type.toLowerCase()
  if (['video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg'].includes(type)) return type === 'video/quicktime' ? 'video/mov' : type
  return null
}

async function encodeVideo(file: File, signal: AbortSignal): Promise<{ mimeType: string; data: string }> {
  const mimeType = videoMime(file)
  if (!mimeType) throw new ProviderError('request-failed', 'Gemini accepts MP4, MOV, WebM, or MPEG clips. Re-export this video in one of those formats.')
  if (file.size > MAX_GEMINI_VIDEO_BYTES) throw new ProviderError('request-failed', 'This clip exceeds the 12 MB AI upload limit. Trim or compress it; browser analysis can still use the original.')
  if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError')
  const bytes = new Uint8Array(await file.arrayBuffer())
  if (signal.aborted) throw new DOMException('Request cancelled', 'AbortError')
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mimeType, data: btoa(binary) }
}

async function readResponse(res: Response): Promise<{ text?: string; model?: string; detail?: string; error?: string }> {
  try { return await res.json() as { text?: string; model?: string; detail?: string; error?: string } }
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
      if (!res.ok) throw new ProviderError(res.status === 429 ? 'request-failed' : res.status >= 500 ? 'unreachable' : 'request-failed', body.error ?? `AI request failed (HTTP ${res.status}).`)
      if (!body.text) throw new ProviderError('invalid-response', 'Gemini returned an empty response.')
      return body.text
    },
  }
}
