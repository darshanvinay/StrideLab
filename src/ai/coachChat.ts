import { z } from 'zod'
import type { CoachingAnalysis } from '../coaching/types'
import { clipEvidence, observationEvidence, planEvidence, type Evidence } from './evidence'
import { keepSupported } from './factCheck'
import { buildCoachPayload, PLAN_ID, VIDEO_RULES, type CoachContext } from './prompt'
import type { ChatMessage, CoachProvider, CoachVideo, GenerateProgress } from './types'
import { extractJson, ReportFormatError } from './validateReport'

/** Extra limitations are cut, because a long list is no reason to lose a good answer. */
const MAX_LIMITATIONS = 3
const MIN_ANSWER_CHARS = 10

const AnswerSchema = z.object({
  answer: z.string().trim().min(10).max(1800),
  citedObservationIds: z.array(z.string().trim()),
  limitations: z.array(z.string().trim()),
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
  /** Why sentences were removed from the answer, one entry per sentence. */
  removed: string[]
}

export interface ConversationTurn {
  role: 'user' | 'assistant'
  content: string
}

const CHAT_SYSTEM = `You are StrideLab's careful sprint coaching assistant. Answer follow-up questions using only the supplied structured analysis and conversation.

Rules:
- Distinguish direct measurements from rule-based interpretations.
- Cite the exact ids that support the answer. Do not cite an observation that does not support the claim.
- Every number must appear in the cited observation or plan, or in the assessment. Do not invent or calculate new numbers.
- Never make claims about speed, stride length, force, ground contact, reaction time, muscle strength, flexibility, injuries, ideal angles or performance improvements. If asked, say that StrideLab does not measure it.
- Cite the coachingPlan by its id when you use it. For what to work on, use its fix, cue, drill and next check, and do not recommend anything that contradicts it.
- Only suggest a cue, drill or exercise that is in the coachingPlan, and cite the plan. If there is no coachingPlan, do not suggest one.
- If the footage cannot answer the question, say so clearly and name the missing evidence or better recording setup.
- Keep the answer concise, practical, and appropriate for a young athlete.
- Return JSON only with answer, citedObservationIds, and at most 3 short limitations.`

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
    { role: 'assistant', content: 'I will answer only from these observations and their stated limitations.' },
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

  const evidence = [...cited.map((id) => byId.get(id) as Evidence), clipEvidence(coaching)]
  const answer = keepSupported(parsed.data.answer, evidence)
  if (answer.text.length < MIN_ANSWER_CHARS) throw new ReportFormatError(`The coach response was removed because it ${answer.removed[0] ?? 'was empty'}.`)
  const limitations = parsed.data.limitations.filter((l) => l && !keepSupported(l, evidence).removed.length).slice(0, MAX_LIMITATIONS)
  return { answer: answer.text, citedObservationIds: cited, limitations, removed: answer.removed }
}

export async function generateCoachAnswer(
  provider: CoachProvider,
  coaching: CoachingAnalysis,
  context: CoachContext,
  history: ConversationTurn[],
  question: string,
  options: { signal: AbortSignal; onProgress?: (progress: GenerateProgress) => void; video?: CoachVideo },
): Promise<CoachAnswer> {
  const text = await provider.generate(
    { messages: buildCoachChatMessages(coaching, context, history, question, options.video !== undefined), schema: ANSWER_JSON_SCHEMA, video: options.video },
    options,
  )
  return validateCoachAnswer(extractJson(text), coaching)
}
