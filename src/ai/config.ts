/**
 * Central AI configuration, read from Vite env vars at build time (see .env.example).
 *
 * Gemini is the default. Its API key is read only by the server-side route.
 * Ollama remains available for local use.
 */
export type AiProviderId = 'gemini' | 'ollama' | 'none'

const KNOWN_PROVIDERS: readonly AiProviderId[] = ['gemini', 'ollama', 'none']

function resolveProvider(): AiProviderId {
  const raw = import.meta.env.VITE_AI_PROVIDER?.trim().toLowerCase()
  if (!raw) return 'gemini'
  if ((KNOWN_PROVIDERS as readonly string[]).includes(raw)) return raw as AiProviderId
  console.warn(`[StrideLab] Unknown VITE_AI_PROVIDER "${raw}". AI reports are disabled.`)
  return 'none'
}

export const AI_CONFIG = {
  provider: resolveProvider(),
  /** Ollama model tag. */
  model: import.meta.env.VITE_AI_MODEL?.trim() || 'qwen3:4b',
  /** Public Gemini model tag; the server uses the same VITE_GEMINI_MODEL setting. */
  geminiModel: import.meta.env.VITE_GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  /** Base URL of the Ollama HTTP API. `/ollama` is the dev-server proxy defined in vite.config.ts. */
  baseUrl: (import.meta.env.VITE_AI_BASE_URL?.trim() || '/ollama').replace(/\/+$/, ''),
  /** Sampling temperature: low, to keep the report close to the supplied evidence. */
  temperature: 0.2,
  /** Context window requested from Ollama; the prompt is ~2–3k tokens. */
  contextTokens: 8192,
  /** Upper bound on generated tokens. */
  maxOutputTokens: 2048,
} as const
