import type { CoachingAnalysis } from '../coaching/types'
import { clipEvidence } from './evidence'
import { buildCoachMessages, type CoachContext } from './prompt'
import { REPORT_JSON_SCHEMA } from './reportSchema'
import type { CoachProvider, CoachVideo, GenerateProgress } from './types'
import { parseRawReport, ReportFormatError, validateReport, type ValidatedReport } from './validateReport'

export interface CoachReportProgress extends GenerateProgress {
  attempt: number
}

/** Max generation attempts when the model returns malformed output. */
const MAX_ATTEMPTS = 2

/**
 * Asks the model to explain the deterministic coaching observations, then
 * validates the result. Malformed output is retried once with the validation
 * error fed back; unsupported content is removed (and reported) by validateReport.
 */
export async function generateCoachReport(
  provider: CoachProvider,
  coaching: CoachingAnalysis,
  context: CoachContext,
  { signal, onProgress, video }: { signal: AbortSignal; onProgress?: (p: CoachReportProgress) => void; video?: CoachVideo },
): Promise<ValidatedReport> {
  const messages = buildCoachMessages(coaching, context, video !== undefined)
  let lastError: ReportFormatError | null = null

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    onProgress?.({ tokens: 0, attempt })
    // A retry only corrects the format, so the clip is not sent a second time.
    const text = await provider.generate(
      { messages, schema: REPORT_JSON_SCHEMA, video: attempt === 1 ? video : undefined },
      { signal, onProgress: (p) => onProgress?.({ ...p, attempt }) },
    )
    try {
      return validateReport(parseRawReport(text), coaching.observations, clipEvidence(coaching))
    } catch (err) {
      if (!(err instanceof ReportFormatError)) throw err
      lastError = err
      console.warn(`[StrideLab] Coach report attempt ${attempt} was malformed:`, err.message)
      messages.push(
        { role: 'assistant', content: text.slice(0, 4000) },
        { role: 'user', content: `${err.message} Return only a JSON object that matches the schema.` },
      )
    }
  }
  throw lastError ?? new ReportFormatError('The model did not return a usable report.')
}
