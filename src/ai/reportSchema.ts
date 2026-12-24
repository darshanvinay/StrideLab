import { z } from 'zod'

/**
 * Shape the model must return. The model does not choose the advice: it
 * explains the coaching plan in plain words, or the measurements when the
 * clip has no plan.
 */
export const RawReportSchema = z.object({
  /** The main message to the athlete, 2–4 sentences. */
  message: z.string().trim().min(10).max(1200),
  /** What to do, as short steps in order. */
  steps: z.array(z.string().trim().min(3).max(400)).min(1).max(8),
  /** How the athlete can tell whether it worked. */
  check: z.string().trim().min(5).max(600),
})

export type RawReport = z.infer<typeof RawReportSchema>

const CONSTRAINT_KEYS = new Set(['$schema', 'minLength', 'maxLength', 'minItems', 'maxItems', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'])

function stripConstraints(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripConstraints)
  if (node && typeof node === 'object') {
    return Object.fromEntries(Object.entries(node).filter(([k]) => !CONSTRAINT_KEYS.has(k)).map(([k, v]) => [k, stripConstraints(v)]))
  }
  return node
}

/**
 * JSON schema passed to the model for structured output. Length/count
 * constraints are stripped (grammar-constrained decoding handles them poorly);
 * they are enforced afterwards by `RawReportSchema`.
 */
export const REPORT_JSON_SCHEMA = stripConstraints(z.toJSONSchema(RawReportSchema)) as Record<string, unknown>
