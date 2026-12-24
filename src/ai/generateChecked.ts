import type { RemovedSentence } from './factCheck'
import { rewriteRequest } from './prompt'
import type { CoachProvider, GenerateProgress, GenerateRequest } from './types'
import { ReportFormatError } from './validateReport'

/** Max attempts when the output is malformed or fails part of the fact check. */
const MAX_ATTEMPTS = 2

/**
 * Generates text and checks it with `read`. When it is malformed or sentences
 * had to be removed, the model gets one chance to correct it, and the answer
 * that lost the least is used.
 */
export async function generateChecked<T extends { removed: RemovedSentence[] }>(
  provider: CoachProvider,
  request: GenerateRequest,
  read: (text: string) => T,
  { signal, onProgress }: { signal: AbortSignal; onProgress?: (p: GenerateProgress & { attempt: number }) => void },
): Promise<T> {
  const messages = [...request.messages]
  let best: T | null = null
  let lastError: ReportFormatError | null = null

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    onProgress?.({ tokens: 0, attempt })
    let text: string
    try {
      // The second attempt only corrects the text, so the clip is not sent again.
      const video = attempt === 1 ? request.video : undefined
      text = await provider.generate({ messages, schema: request.schema, video }, { signal, onProgress: (p) => onProgress?.({ ...p, attempt }) })
    } catch (err) {
      // A usable first answer is better than an error from the correction.
      if (best && !signal.aborted) return best
      throw err
    }
    let problem: string
    try {
      const result = read(text)
      if (!result.removed.length) return result
      if (!best || result.removed.length < best.removed.length) best = result
      problem = rewriteRequest(result.removed)
    } catch (err) {
      if (!(err instanceof ReportFormatError)) throw err
      lastError = err
      problem = err.message
    }
    console.warn(`[StrideLab] AI text, attempt ${attempt}, needs a correction: ${problem}`)
    messages.push({ role: 'assistant', content: text.slice(0, 4000) }, { role: 'user', content: `${problem} Return only a JSON object that matches the schema.` })
  }
  if (best) return best
  throw lastError ?? new ReportFormatError('The model did not return a usable answer.')
}
