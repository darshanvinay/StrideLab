import type { CoachingAnalysis } from '../coaching/types'
import { generateChecked } from './generateChecked'
import { buildCoachMessages, type CoachContext } from './prompt'
import { REPORT_JSON_SCHEMA } from './reportSchema'
import type { CoachProvider, CoachVideo, GenerateProgress } from './types'
import { parseRawReport, validateReport, type ValidatedReport } from './validateReport'

export interface CoachReportProgress extends GenerateProgress {
  attempt: number
}

/** Asks the model to explain the coaching plan in plain words, and checks every sentence against the evidence. */
export function generateCoachReport(
  provider: CoachProvider,
  coaching: CoachingAnalysis,
  context: CoachContext,
  { video, ...options }: { signal: AbortSignal; onProgress?: (p: CoachReportProgress) => void; video?: CoachVideo },
): Promise<ValidatedReport> {
  const messages = buildCoachMessages(coaching, context, video !== undefined)
  return generateChecked(provider, { messages, schema: REPORT_JSON_SCHEMA, video }, (text) => validateReport(parseRawReport(text), coaching), options)
}
