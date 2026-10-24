import { ProviderError, type CoachProvider, type GenerateProgress, type GenerateRequest, type ProviderStatus } from '../types'

export interface OllamaOptions {
  baseUrl: string
  model: string
  temperature: number
  contextTokens: number
  maxOutputTokens: number
}

const STATUS_TIMEOUT_MS = 4000

/** `qwen3` and `qwen3:latest` refer to the same model in Ollama. */
function normalizeTag(name: string) {
  return name.includes(':') ? name : `${name}:latest`
}

function isAbort(err: unknown) {
  return err instanceof DOMException && err.name === 'AbortError'
}

async function readError(res: Response): Promise<string> {
  const text = await res.text().catch(() => '')
  try {
    const parsed = JSON.parse(text) as { error?: unknown }
    if (typeof parsed.error === 'string') return parsed.error
  } catch {
    /* not JSON */
  }
  return text.slice(0, 300) || `HTTP ${res.status}`
}

/**
 * Talks to an Ollama server over its HTTP API (/api/version, /api/tags, /api/chat).
 * https://docs.ollama.com/api
 */
export function createOllamaProvider(opts: OllamaOptions): CoachProvider {
  const url = (path: string) => `${opts.baseUrl}${path}`

  async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
    const timeout = AbortSignal.timeout(STATUS_TIMEOUT_MS)
    const res = await fetch(url(path), { signal: signal ? AbortSignal.any([signal, timeout]) : timeout })
    // When Ollama is down, the dev proxy answers with a 5xx text/plain error page.
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) {
      throw new ProviderError('unreachable', await readError(res))
    }
    return (await res.json()) as T
  }

  return {
    id: 'ollama',
    label: 'Ollama (local)',
    model: opts.model,

    async checkStatus(signal): Promise<ProviderStatus> {
      try {
        const { version } = await getJson<{ version?: string }>('/api/version', signal)
        const { models = [] } = await getJson<{ models?: { name: string }[] }>('/api/tags', signal)
        const installed = models.map((m) => m.name)
        const wanted = normalizeTag(opts.model)
        if (!installed.some((name) => normalizeTag(name) === wanted)) return { state: 'model-missing', installedModels: installed }
        return { state: 'ready', detail: version ? `Ollama ${version}` : undefined }
      } catch (err) {
        if (isAbort(err) && signal?.aborted) throw err
        return { state: 'unreachable', detail: err instanceof Error ? err.message : String(err) }
      }
    },

    async generate(request: GenerateRequest, { signal, onProgress }): Promise<string> {
      let res: Response
      try {
        res = await fetch(url('/api/chat'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            model: opts.model,
            messages: request.messages,
            format: request.schema,
            stream: true,
            // Qwen3 is a hybrid reasoning model; thinking is disabled so the
            // output is only the JSON report (and generation is much faster).
            think: false,
            keep_alive: '10m',
            options: {
              temperature: opts.temperature,
              num_ctx: opts.contextTokens,
              num_predict: opts.maxOutputTokens,
            },
          }),
        })
      } catch (err) {
        if (isAbort(err)) throw err
        throw new ProviderError('unreachable', 'Could not connect to Ollama.')
      }

      if (!res.ok) {
        const message = await readError(res)
        if (res.status === 404 || /not found/i.test(message)) throw new ProviderError('model-missing', message)
        if (res.status >= 500 && !(res.headers.get('content-type') ?? '').includes('application/json')) {
          throw new ProviderError('unreachable', message)
        }
        throw new ProviderError('request-failed', message)
      }
      if (!res.body) throw new ProviderError('invalid-response', 'Ollama returned an empty response.')

      // Streamed NDJSON: one JSON object per line.
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
      let buffer = ''
      let content = ''
      let tokens = 0
      let doneReason: string | undefined
      const handleLine = (line: string) => {
        if (!line.trim()) return
        let chunk: { message?: { content?: string }; done?: boolean; done_reason?: string; error?: string }
        try {
          chunk = JSON.parse(line)
        } catch {
          throw new ProviderError('invalid-response', 'Ollama sent a malformed stream chunk.')
        }
        if (chunk.error) throw new ProviderError('request-failed', chunk.error)
        if (chunk.message?.content) {
          content += chunk.message.content
          tokens++
          onProgress?.({ tokens } satisfies GenerateProgress)
        }
        if (chunk.done) doneReason = chunk.done_reason
      }
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += value
        let newline: number
        while ((newline = buffer.indexOf('\n')) >= 0) {
          handleLine(buffer.slice(0, newline))
          buffer = buffer.slice(newline + 1)
        }
      }
      handleLine(buffer)

      if (doneReason === 'length') {
        throw new ProviderError('truncated', `The model hit the ${opts.maxOutputTokens}-token output limit before finishing the report.`)
      }
      return content
    },
  }
}
