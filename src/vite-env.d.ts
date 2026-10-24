/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `gemini`, `ollama`, or `none`. Defaults to `gemini`. */
  readonly VITE_AI_PROVIDER?: string
  /** Model tag served by the provider, e.g. `qwen3:4b`. */
  readonly VITE_AI_MODEL?: string
  readonly VITE_GEMINI_MODEL?: string
  /** Base URL of the provider's HTTP API. Defaults to the `/ollama` dev proxy. */
  readonly VITE_AI_BASE_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
