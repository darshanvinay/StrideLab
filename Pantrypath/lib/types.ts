export type Ingredient = {
  id: string;
  name?: string;
  category: string;
  subgroup?: string;
  aliases?: string[];
  isStaple: boolean;
  frequency?: number;
  questionLabel?: string;
  icon?: string;
};
export type Recipe = {
  id: string;
  title: string;
  required: string[];
  optional: string[];
  core?: string[];
  minutes: number;
  spice: 0 | 1 | 2 | 3;
  heaviness: 0 | 1 | 2 | 3;
  effort: 0 | 1 | 2 | 3;
  tags: string[];
};
export type SubstitutionQuality = 'great' | 'good' | 'changes the dish';
export type Substitution = {
  from: string;
  to: string[];
  ratio?: string;
  quality?: SubstitutionQuality;
  note?: string;
};
export type State = {
  have: Set<string>;
  haveNot: Set<string>;
  asked: Set<string>;
  mood: { time?: number; spice?: number; heaviness?: number; effort?: number };
};
export type RecipeWeights = Readonly<Record<string, number>>;
export type OneAway = {
  recipe: Recipe;
  missing: string;
  substitutions: Substitution[];
};
