import { z } from 'zod'

/**
 * Shape the model must return. The model does not choose or rank findings —
 * it writes plain-language explanations for observations computed by the
 * coaching analysis layer, referenced by id.
 */
export const RawReportSchema = z.object({
  /** 1–3 sentences on what this video lets StrideLab assess (and what not). */
  assessmentSummary: z.string().trim().min(10).max(800),
  explanations: z
    .array(
      z.object({
        observationId: z.string().trim(),
        headline: z.string().trim().min(3).max(120),
        explanation: z.string().trim().min(10).max(700),
        whyItMatters: z.string().trim().min(10).max(400),
      }),
    )
    .max(8),
  nextStep: z.object({
    observationId: z.string().trim(),
    focus: z.string().trim().min(5).max(300),
    /** Short coaching cue; may be empty when not appropriate. */
    cue: z.string().trim().max(160),
    /** Drill name and brief how-to; may be empty when not appropriate. */
    drill: z.string().trim().max(400),
  }),
  limitations: z.array(z.string().trim().min(3).max(300)).max(5),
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
