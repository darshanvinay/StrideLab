import { AI_CONFIG, type AiProviderId } from './config'

const NOTES: Record<AiProviderId, string> = {
  gemini: 'Your clip is sent to Google Gemini only if you agree and press the AI button.',
  ollama: 'The optional AI explanation receives the findings, never your video.',
  none: 'Your video is never uploaded.',
}

/** What happens to the athlete's video in this build. Every privacy statement in the app uses this one sentence. */
export const VIDEO_PRIVACY_NOTE = NOTES[AI_CONFIG.provider]
