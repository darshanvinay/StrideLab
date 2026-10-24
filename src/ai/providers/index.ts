import { AI_CONFIG } from '../config'
import type { CoachProvider } from '../types'
import { createOllamaProvider } from './ollama'
import { createGeminiProvider } from './gemini'

let cached: CoachProvider | null | undefined

/**
 * Returns the configured coach provider, or null when AI reports are disabled.
 * Add future providers (self-hosted server, in-browser model) here.
 */
export function getCoachProvider(): CoachProvider | null {
  if (cached !== undefined) return cached
  switch (AI_CONFIG.provider) {
    case 'gemini':
      cached = createGeminiProvider({ model: AI_CONFIG.geminiModel })
      break
    case 'ollama':
      cached = createOllamaProvider(AI_CONFIG)
      break
    case 'none':
      cached = null
      break
  }
  return cached
}
