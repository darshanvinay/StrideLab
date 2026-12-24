import { z } from 'zod'
import type { CoachingAnalysis } from '../coaching/types'
import { clipEvidence, observationEvidence, planEvidence, type Evidence } from './evidence'
import { keepSupported, type RemovedSentence } from './factCheck'
import { PLAN_ID, plainIds } from './plainIds'
import { generateChecked } from './generateChecked'
import { buildCoachPayload, VIDEO_RULES, WRITING_RULES, type CoachContext } from './prompt'
import type { ChatMessage, CoachProvider, CoachVideo, GenerateProgress } from './types'
import { extractJson, ReportFormatError } from './validateReport'

const MIN_ANSWER_CHARS = 10

const AnswerSchema = z.object({
  answer: z.string().trim().min(10).max(1800),
  citedObservationIds: z.array(z.string().trim()),
})

const ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    citedObservationIds: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'citedObservationIds'],
  additionalProperties: false,
}

export interface CoachAnswer {
  answer: string
  citedObservationIds: string[]
  /** Sentences the fact check took out, with the reason. */
  removed: RemovedSentence[]
}

export interface ConversationTurn {
  role: 'user' | 'assistant'
  content: string
}

const CHAT_SYSTEM = `You are a friendly, careful sprint coach answering an athlete's follow-up question about their StrideLab analysis.

- Answer the question itself, completely enough to act on. If they ask how to do the drill, explain how to set up, what to do on each start or run, how many, how far, how long to rest, what to think about, and how to compare the results.
- Use at most 8 short sentences. For instructions, put each step on its own line.
- For what to work on, use the "coachingPlan". Do not recommend anything that contradicts it. If there is no plan, do not suggest a drill.
- If the footage cannot answer the question, say so in one sentence and say what to film instead. Do not list other limits.
- In "citedObservationIds", list the ids of the observations you used, or "${PLAN_ID}" for the plan. Do not write ids in the answer.

${WRITING_RULES}

Respond with JSON only, matching the provided schema.`

export function buildCoachChatMessages(
  coaching: CoachingAnalysis,
  context: CoachContext,
  history: ConversationTurn[],
  question: string,
  withVideo = false,
): ChatMessage[] {
  const recent = history.slice(-8).map((turn) => ({ role: turn.role, content: turn.content }) satisfies ChatMessage)
  return [
    { role: 'system', content: withVideo ? `${CHAT_SYSTEM}\n\n${VIDEO_RULES}` : CHAT_SYSTEM },
    { role: 'user', content: `Structured StrideLab analysis:\n${JSON.stringify(buildCoachPayload(coaching, context), null, 2)}` },
    { role: 'assistant', content: 'I will answer only from this analysis.' },
    ...recent,
    { role: 'user', content: question.trim().slice(0, 600) },
  ]
}

/**
 * Checks an answer against the evidence it cites. Unsupported sentences are
 * removed; the answer is rejected only when nothing useful is left.
 */
export function validateCoachAnswer(raw: unknown, coaching: CoachingAnalysis): CoachAnswer {
  const parsed = AnswerSchema.safeParse(raw)
  if (!parsed.success) throw new ReportFormatError('The coach response did not match the chat format.')
  const byId = new Map<string, Evidence>(coaching.observations.map((o) => [o.id.toUpperCase(), observationEvidence(o)]))
  if (coaching.plan) byId.set(PLAN_ID, planEvidence(coaching.plan))
  const cited = [...new Set(parsed.data.citedObservationIds.map((id) => id.toUpperCase()))]
  const unknown = cited.filter((id) => !byId.has(id))
  if (unknown.length) throw new ReportFormatError(`The coach cited unknown observation(s): ${unknown.join(', ')}.`)

  // The athlete always sees the plan, so an answer may use it without citing it.
  const plan = coaching.plan ? [planEvidence(coaching.plan)] : []
  const observations = cited.filter((id) => id !== PLAN_ID).map((id) => byId.get(id) as Evidence)
  const answer = keepSupported(plainIds(parsed.data.answer, coaching), [...observations, ...plan, clipEvidence(coaching)])
  if (answer.text.length < MIN_ANSWER_CHARS) throw new ReportFormatError(`The coach response was removed because it ${answer.removed[0]?.reason ?? 'was empty'}.`)
  return { answer: answer.text, citedObservationIds: cited, removed: answer.removed }
}

export async function generateCoachAnswer(
  provider: CoachProvider,
  coaching: CoachingAnalysis,
  context: CoachContext,
  history: ConversationTurn[],
  question: string,
  options: { signal: AbortSignal; onProgress?: (progress: GenerateProgress) => void; video?: CoachVideo },
): Promise<CoachAnswer> {
  const { video, ...rest } = options
  const messages = buildCoachChatMessages(coaching, context, history, question, video !== undefined)
  return generateChecked(provider, { messages, schema: ANSWER_JSON_SCHEMA, video }, (text) => validateCoachAnswer(extractJson(text), coaching), rest)
}
