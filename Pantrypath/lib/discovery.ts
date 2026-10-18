import type { Ingredient, State } from './types';

export type DiscoveryCard = {
  id: string;
  title: string;
  minutes: number;
  spice: 0 | 1 | 2 | 3;
  heaviness: 0 | 1 | 2 | 3;
  effort: 0 | 1 | 2 | 3;
  image?: string;
  cuisine?: string;
  category?: string;
  missing: string[];
  completeness?: number;
  requiredCount?: number;
  ownedCount?: number;
  pantryScore?: number;
  moodFit?: number;
  sourceUrl?: string;
  tier?: 'ready' | 'swaps' | 'missing';
  coveredCount?: number;
  swaps?: Array<{ from: string; to: string[]; ratio?: string; quality: string; note?: string }>;
};
export type DiscoveryResponse = {
  question: string | null;
  questionRequiredCount: number;
  candidateCount: number;
  makeNowCount: number;
  nearMatchCount: number;
  questionEntropy: number;
  results: DiscoveryCard[];
  cuisines: string[];
  ingredients: Ingredient[];
  continueAsking: boolean;
  stopReason?: 'focused' | 'question-cap' | 'low-gain';
};
export type DiscoveryInput = {
  have: string[];
  selected?: string[];
  haveNot: string[];
  asked: string[];
  cuisine?: string | null;
  mood: State['mood'];
  showShop?: boolean;
  page?: number;
  pageSize?: number;
};
export const discoveryKey = (input: DiscoveryInput) => JSON.stringify(input);

export function parseDiscoveryInput(value: unknown): DiscoveryInput {
  const v = value as Partial<DiscoveryInput>;
  const list = (x: unknown) =>
    Array.isArray(x) && x.every((i) => typeof i === 'string') ? [...new Set(x)] : null;
  const have = list(v?.have),
    selected = v.selected === undefined ? have : list(v.selected),
    haveNot = list(v?.haveNot),
    asked = list(v?.asked);
  if (
    !have ||
    !haveNot ||
    !asked ||
    (v.cuisine !== undefined && v.cuisine !== null && typeof v.cuisine !== 'string') ||
    !v.mood ||
    typeof v.mood !== 'object'
  )
    throw new Error('Invalid discovery state');
  const mood = v.mood as State['mood'];
  for (const key of ['time', 'spice', 'heaviness', 'effort'] as const)
    if (mood[key] !== undefined && (!Number.isFinite(mood[key]) || mood[key]! < 0))
      throw new Error('Invalid mood');
  const pageSize = Math.min(Math.max(Number(v.pageSize ?? 20), 1), 20);
  const page = Math.max(Number(v.page ?? 0), 0);
  if (!Number.isInteger(page) || !Number.isInteger(pageSize)) throw new Error('Invalid pagination');
  if (!selected || (v.showShop !== undefined && typeof v.showShop !== 'boolean'))
    throw new Error('Invalid strict discovery state');
  return {
    have,
    selected,
    haveNot,
    asked,
    cuisine: v.cuisine ?? null,
    mood,
    showShop: v.showShop ?? false,
    page,
    pageSize,
  };
}
