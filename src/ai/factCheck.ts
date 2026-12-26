import type { Evidence } from './evidence'

/*
 * Checks AI-written text against what StrideLab measured and wrote.
 *
 * The check is deliberately strict: it removes text it cannot trace. It works
 * on wording, so it can still miss a false statement that contains no number,
 * unmeasured topic or exercise.
 */

export type Unit = 'deg' | 's' | 'per-s' | 'speed' | 'm' | 'cm' | 'percent' | 'fps' | 'none'

export interface Quantity {
  value: number
  unit: Unit
  /** Digits after the decimal point, used to accept correctly rounded values. */
  decimals: number
  written: string
}

/** Longer units come first so that "m/s" is not read as "m". */
const UNITS: [string, Unit, number][] = [
  ['°|degrees?\\b|deg\\b', 'deg', 1],
  ['(?:steps?|strides?)\\s*(?:per|a|\\/)\\s*(?:second|sec|s)\\b|hz\\b', 'per-s', 1],
  ['m\\/s\\b|met(?:er|re)s?\\s*(?:per|a)\\s*second\\b|km\\/h\\b|kph\\b|kmh\\b|mph\\b|miles?\\s*(?:per|an)\\s*hour\\b|kilomet(?:er|re)s?\\s*(?:per|an)\\s*hour\\b', 'speed', 1],
  ['fps\\b|(?:\\w+\\s)?frames?\\s*(?:per|a)\\s*second\\b', 'fps', 1],
  ['ms\\b|milliseconds?\\b', 's', 0.001],
  ['s\\b|secs?\\b|seconds?\\b', 's', 1],
  ['minutes?\\b|mins?\\b', 's', 60],
  ['cm\\b|centimet(?:er|re)s?\\b', 'cm', 1],
  ['m\\b|met(?:er|re)s?\\b', 'm', 1],
  ['%|percent\\b', 'percent', 1],
]
const UNIT_PATTERNS = UNITS.map(([p, unit, factor]) => ({ pattern: new RegExp(`^\\s*-?(?:${p})`, 'i'), unit, factor }))
/** A number, or a range such as "1–2". Skips ids like "O1" and words like "2D" or "3-point". */
const NUMBER = /(?<![\w.])(-?\d+(?:\.\d+)?)(?:\s*(?:–|-|to)\s*(\d+(?:\.\d+)?))?(?![\d.]*\d|D\b|-point|st\b|nd\b|rd\b|th\b)/g

/** Every number in the text with its unit. Both ends of a range share the unit. */
export function quantities(text: string): Quantity[] {
  const found: Quantity[] = []
  for (const m of text.matchAll(NUMBER)) {
    const rest = text.slice(m.index + m[0].length)
    const match = UNIT_PATTERNS.find((u) => u.pattern.test(rest))
    const written = m[0] + (match ? (rest.match(match.pattern) as RegExpMatchArray)[0] : '')
    for (const raw of [m[1], m[2]]) {
      if (raw === undefined) continue
      found.push({ value: Number(raw) * (match?.factor ?? 1), unit: match?.unit ?? 'none', decimals: raw.split('.')[1]?.length ?? 0, written: written.trim() })
    }
  }
  return found
}

const TOLERANCE: Partial<Record<Unit, number>> = { deg: 1.5, s: 0.015 }
/** Race distances name an event and are not a measurement. */
const EVENTS_M = [60, 100, 200, 400]

function isSupported(q: Quantity, known: Quantity[]): boolean {
  if (q.unit === 'm' && EVENTS_M.includes(q.value)) return true
  const rounding = q.decimals > 0 ? 0.5 * 10 ** -q.decimals : 0
  const tolerance = Math.max(TOLERANCE[q.unit] ?? 0, rounding) + 1e-9
  return known.some((k) => k.unit === q.unit && Math.abs(Math.abs(k.value) - Math.abs(q.value)) <= tolerance)
}

const NUMBER_WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** "one notch" in the evidence also supports "1 notch". */
const spelledOut = (text: string): Quantity[] =>
  NUMBER_WORDS.flatMap((word, i) => (new RegExp(`\\b${word}\\b`, 'i').test(text) ? [{ value: i + 1, unit: 'none' as const, decimals: 0, written: word }] : []))

function knownQuantities(sources: Evidence[]): Quantity[] {
  const exact = (unit: Unit) => (value: number): Quantity => ({ value, unit, decimals: 0, written: '' })
  return sources.flatMap((e) => [...e.texts.flatMap((t) => [...quantities(t), ...spelledOut(t)]), ...(e.degrees ?? []).map(exact('deg')), ...(e.seconds ?? []).map(exact('s'))])
}

/** Claims AI text must never make, whatever the evidence says. */
const PROHIBITED: { pattern: RegExp; reason: string }[] = [
  {
    pattern:
      /\b(run|get|go|sprint)\s+faster\b|\byou(?:['’]ll| will| can| could| may| might)? (?:be|become) faster\b|\bimprove (your )?(times?|speed|pb)\b|\bpersonal (best|record)\b|\bshave\b|\b(knock|take|cut|drop|lose)\b.{0,40}\b(off|from)\b.{0,20}\b(times?|pb|best|\d+\s?m)\b/i,
    reason: 'promised a performance improvement',
  },
  { pattern: /\b(ideal|optimal|perfect|correct|proper|target)\s+(angle|range|position|lean|posture|knee|torso|value|degree)s?\b/i, reason: 'referred to an ideal or target value' },
  { pattern: /\bshould (be|reach|stay)( at| around| about| near)? \d/i, reason: 'prescribed a target number' },
  { pattern: /\bscore\b|\b\d+\s*(\/|out of)\s*(10|100)\b/i, reason: 'gave a score' },
  { pattern: /\b(neededEvidence|interpretationJustified|whyItMatters|observationId)\b/i, reason: 'included an internal report field name instead of user-facing text' },
]

/** Things StrideLab does not measure. Saying that they were not measured is fine. */
const UNMEASURED: { pattern: RegExp; topic: string }[] = [
  { pattern: /\b(?:your|you)\s+(?:\w+\s+)?(?:speed|velocity)\b|\b(?:speed|velocity)\s+(?:was|is|reached|of)\b/i, topic: 'speed' },
  { pattern: /\byour\s+(?:\w+\s+){0,2}(?:stride|step)s?\s+length\b|\b(?:stride|step)\s+length\s+(?:was|is|of)\b|\byour\s+(?:strides?|steps?)\s+(?:was|were|is|are)\s+(?:\w+\s+)?(?:long|short)/i, topic: 'stride length' },
  { pattern: /\bover-?strid/i, topic: 'overstriding' },
  { pattern: /\bground[- ]contact|\bcontact times?\b/i, topic: 'ground contact' },
  { pattern: /\byour\s+(?:\w+\s+){0,3}(?:force|power)\b|\b(?:force|power)\s+(?:output|was|is)\b/i, topic: 'force or power' },
  { pattern: /\breaction times?\b/i, topic: 'reaction time' },
  { pattern: /\b(?:weak|weaker|weakness|tight|tightness|injur\w*|strained|imbalance[ds]?|inflexib\w*)\b/i, topic: 'strength, flexibility or injury' },
]
const SAYS_UNKNOWN =
  /\b(?:cannot|can[’']?t|could(?:n[’']t| not)|not|isn[’']t|wasn[’']t|doesn[’']t|didn[’']t|unable|impossible|without|no way)\b[^.!?;]{0,60}\b(?:measur\w*|assess\w*|tell|judg\w*|determin\w*|calculat\w*|estimat\w*|show\w*|know\w*|available|support\w*|provid\w*|conclu\w*)\b|\bnot from\b/i

const EXERCISE =
  /\b(?:wall (?:drives?|drills?|sits?)|[abc]-?\s?skips?|skipping|high knees?|butt kicks?|sleds?|bounds?|bounding|plyometrics?|hurdle\w*|mini-?hurdles?|squats?|deadlifts?|lunges?|hip thrusts?|nordics?|hills?|falling starts?|build-up runs?|(?:rhythm|acceleration) marks?|spacing tests?|set-position holds?|three-step pushes)\b/gi
const DOSAGE = /\b(?:times|days|sessions?) (?:a|per|each|every) (?:week|day)\b|\b(?:sets?|reps?|repetitions?)\b/i
const PRACTICE = /\b(?:try|do|practi[cs]e|practi[cs]ing|perform|use|add|rehears\w+|work on|train)\b[^.!?]{0,80}\b(?:drills?|cues?|exercises?|lead|leading)\b/i

const normalize = (s: string) => s.toLowerCase().replace(/[’']/g, "'").replace(/[^\p{L}\p{N}.%°'/]+/gu, ' ').replace(/^[ .]+|[ .]+$/g, '')

/** Splits into sentences without breaking decimals such as "1.47 s" or cutting "2." off a list item. */
export function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])(?<!(?:^|[\s:])\d{1,2}\.)["”’)]*\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

const clauses = (sentence: string) => sentence.split(/;|,?\s+\b(?:but|however|although|though|yet)\b/i)

/** Why one sentence is not acceptable, or null. */
function checkSentence(raw: string, sources: Evidence[], known: Quantity[], supplied: string): string | null {
  // "1." at the start of a line is a list marker.
  const text = raw.replace(/^\d+[.)]\s+/, '')
  for (const p of PROHIBITED) if (p.pattern.test(text)) return p.reason

  const unknown = quantities(text).filter((q) => !isSupported(q, known))
  if (unknown.length) return `mentioned number(s) not in the measured data: ${[...new Set(unknown.map((q) => q.written))].join(', ')}`

  // StrideLab's own sentences may be repeated word for word.
  const own = normalize(text)
  if (own.length > 0 && supplied.includes(own)) return null

  for (const clause of clauses(text)) {
    if (SAYS_UNKNOWN.test(clause)) continue
    const topic = UNMEASURED.find((t) => t.pattern.test(clause))?.topic
    if (topic) return `made a claim about ${topic}, which StrideLab does not measure`
  }

  const plan = sources.filter((e) => e.prescribes)
  const planText = normalize(plan.flatMap((e) => e.texts).join(' . '))
  const unlisted = [...text.matchAll(EXERCISE)].map((m) => m[0]).find((e) => !planText.includes(normalize(e).replace(/s$/, '')))
  if (unlisted) return `suggested an exercise that is not in the coaching plan: ${unlisted}`
  if (!plan.length && (DOSAGE.test(text) || PRACTICE.test(text))) return 'suggested a drill or cue without citing the coaching plan'
  return null
}

export interface RemovedSentence {
  text: string
  reason: string
}

/** Returns the first reason the text is not supported by the evidence, or null. */
export function checkText(text: string, sources: Evidence[]): string | null {
  return keepSupported(text, sources).removed[0]?.reason ?? null
}

/** Removes only the unsupported sentences and says why each was removed. */
export function keepSupported(text: string, sources: Evidence[]): { text: string; removed: RemovedSentence[] } {
  const known = knownQuantities(sources)
  const supplied = normalize(sources.flatMap((e) => e.texts).join(' . ')).replace(/ \. /g, ' ')
  const kept: string[] = []
  const removed: RemovedSentence[] = []
  // Line by line, so that a list stays a list.
  for (const line of text.split(/\n+/)) {
    const good = sentences(line).filter((s) => {
      const reason = checkSentence(s, sources, known, supplied)
      if (reason) removed.push({ text: s, reason })
      return !reason
    })
    if (good.length) kept.push(good.join(' '))
  }
  return { text: kept.join('\n'), removed }
}
