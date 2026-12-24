import type { CoachingAnalysis } from '../coaching/types'

/** Id the model uses to cite the coaching plan. */
export const PLAN_ID = 'PLAN'

/** Replaces ids such as "PLAN" or "(O2)" that the model copied into its text with words the athlete knows. */
export function plainIds(text: string, coaching: Pick<CoachingAnalysis, 'observations'>): string {
  return text
    .replace(/\s*[([](?:(?:PLAN|O\d+)(?:,\s*|\s+and\s+)?)+[)\]]/g, '')
    .replace(/\b(?:(?:the|your)\s+)?(?:coaching\s*)?(?:plan\s+)?PLAN\b/g, 'your plan')
    .replace(/\bcoachingPlan\b/g, 'coaching plan')
    .replace(/\b(?:observation\s+)?(O\d+)\b/gi, (match, id: string) => {
      const o = coaching.observations.find((item) => item.id === id.toUpperCase())
      return o ? `“${o.title}”` : match
    })
}
