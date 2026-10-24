import { z } from 'zod'
import type { CoachingAnalysis } from '../coaching/types'
import { buildCoachPayload, type CoachContext } from './prompt'
import type { ChatMessage, CoachProvider, GenerateProgress } from './types'
import { checkText, extractJson, ReportFormatError } from './validateReport'

const AnswerSchema = z.object({
  answer: z.string().trim().min(10).max(1800),
  citedObservationIds: z.array(z.string().trim()).max(6),
  limitations: z.array(z.string().trim().min(3).max(300)).max(3),
})

const ANSWER_JSON_SCHEMA = {
  type: 'object',
  properties: {
    answer: { type: 'string' },
    citedObservationIds: { type: 'array', items: { type: 'string' } },
    limitations: { type: 'array', items: { type: 'string' } },
  },
  required: ['answer', 'citedObservationIds', 'limitations'],
  additionalProperties: false,
}

export interface CoachAnswer {
  answer: string
  citedObservationIds: string[]
  limitations: string[]
}

export interface ConversationTurn {
  role: 'user' | 'assistant'
  content: string
}

const CHAT_SYSTEM = `You are StrideLab's careful sprint coaching assistant. Answer follow-up questions using only the supplied structured analysis and conversation.

Rules:
- Distinguish direct measurements from rule-based interpretations.
- Cite the exact observation ids that support the answer. Do not cite an observation that does not support the claim.
- Any angle or time must appear in the cited observation. Do not invent or calculate new numbers.
- Never invent speed, stride length, force, ground-contact time, ideal angles, diagnoses, or performance improvements.
- Only suggest a drill or cue when a cited observation has actionable=true. Explain how it relates to that observation.
- If the footage cannot answer the question, say so clearly and name the missing evidence or better recording setup.
- Keep the answer concise, practical, and appropriate for a young athlete.
- Return JSON only with answer, citedObservationIds, and limitations.`

export function buildCoachChatMessages(
  coaching: CoachingAnalysis,
  context: CoachContext,
  history: ConversationTurn[],
  question: string,
): ChatMessage[] {
  const recent = history.slice(-8).map((turn) => ({ role: turn.role, content: turn.content }) satisfies ChatMessage)
  return [
    { role: 'system', content: CHAT_SYSTEM },
    { role: 'user', content: `Structured StrideLab analysis:\n${JSON.stringify(buildCoachPayload(coaching, context), null, 2)}` },
    { role: 'assistant', content: 'I will answer only from these observations and their stated limitations.' },
    ...recent,
    { role: 'user', content: question.trim().slice(0, 600) },
  ]
}

export function validateCoachAnswer(raw: unknown, coaching: CoachingAnalysis): CoachAnswer {
  const parsed = AnswerSchema.safeParse(raw)
  if (!parsed.success) throw new ReportFormatError('The coach response did not match the chat format.')
  const byId = new Map(coaching.observations.map((o) => [o.id.toUpperCase(), o]))
  const cited = [...new Set(parsed.data.citedObservationIds.map((id) => id.toUpperCase()))]
  const unknown = cited.filter((id) => !byId.has(id))
  if (unknown.length) throw new ReportFormatError(`The coach cited unknown observation(s): ${unknown.join(', ')}.`)
  const supporting = cited.flatMap((id) => (byId.get(id) ? [byId.get(id)!] : []))
  const reason = checkText([parsed.data.answer, ...parsed.data.limitations].join(' '), supporting)
  if (reason) throw new ReportFormatError(`The coach response was removed because it ${reason}.`)
  const prescribesPractice = /\b(?:try|do|practice|perform|use)\b[^.]{0,80}\b(?:drill|cue)\b/i.test(parsed.data.answer)
  if (prescribesPractice && !supporting.some((o) => o.actionable)) {
    throw new ReportFormatError('The coach suggested a drill or cue without actionable evidence.')
  }
  return { ...parsed.data, citedObservationIds: cited }
}

export async function generateCoachAnswer(
  provider: CoachProvider,
  coaching: CoachingAnalysis,
  context: CoachContext,
  history: ConversationTurn[],
  question: string,
  options: { signal: AbortSignal; onProgress?: (progress: GenerateProgress) => void; video?: File },
): Promise<CoachAnswer> {
  const text = await provider.generate(
    { messages: buildCoachChatMessages(coaching, context, history, question), schema: ANSWER_JSON_SCHEMA, video: options.video },
    options,
  )
  return validateCoachAnswer(extractJson(text), coaching)
}
