import synonyms from '../scripts/synonyms.json';
import type { Ingredient } from './types';

type IngredientSeed = { id: string; name: string; category: string; aliases: string[] } & Partial<
  Pick<Ingredient, 'subgroup' | 'questionLabel' | 'icon' | 'isStaple'>
>;
type CanonicalIngredient = Ingredient & { name: string; aliases: string[] };

// This curated layer handles identity-changing aliases; unknown ingredients still
// receive a deterministic ID so importing a new dataset never drops valid food.
const SEEDS: IngredientSeed[] = [
  {
    id: 'chicken',
    name: 'Chicken',
    category: 'protein',
    subgroup: 'Poultry',
    aliases: ['chicken meat'],
    icon: '🍗',
  },
  {
    id: 'chicken_breast',
    name: 'Chicken breast',
    category: 'protein',
    subgroup: 'Poultry',
    aliases: [
      'chicken breasts',
      'boneless chicken breast',
      'boneless skinless chicken breast',
      'skinless chicken breast',
      'chicken breast halves',
    ],
    questionLabel: 'chicken breast',
    icon: '🍗',
  },
  {
    id: 'chicken_thigh',
    name: 'Chicken thigh',
    category: 'protein',
    subgroup: 'Poultry',
    aliases: ['chicken thighs', 'boneless chicken thighs'],
    icon: '🍗',
  },
  {
    id: 'turkey',
    name: 'Turkey',
    category: 'protein',
    subgroup: 'Poultry',
    aliases: ['turkey breast'],
    icon: '🦃',
  },
  {
    id: 'beef',
    name: 'Beef',
    category: 'protein',
    subgroup: 'Meat',
    aliases: ['beef steak', 'steak'],
    icon: '🥩',
  },
  {
    id: 'ground_beef',
    name: 'Ground beef',
    category: 'protein',
    subgroup: 'Meat',
    aliases: ['lean ground beef', 'minced beef', 'beef mince'],
    icon: '🥩',
  },
  {
    id: 'pork',
    name: 'Pork',
    category: 'protein',
    subgroup: 'Meat',
    aliases: ['pork loin', 'pork chop', 'pork chops'],
    icon: '🥩',
  },
  {
    id: 'ground_pork',
    name: 'Ground pork',
    category: 'protein',
    subgroup: 'Meat',
    aliases: ['minced pork', 'pork mince'],
    icon: '🥩',
  },
  { id: 'bacon', name: 'Bacon', category: 'protein', subgroup: 'Meat', aliases: [], icon: '🥓' },
  {
    id: 'salmon',
    name: 'Salmon',
    category: 'protein',
    subgroup: 'Seafood',
    aliases: ['salmon fillet', 'salmon fillets'],
    icon: '🐟',
  },
  {
    id: 'tuna',
    name: 'Tuna',
    category: 'protein',
    subgroup: 'Seafood',
    aliases: ['canned tuna'],
    icon: '🐟',
  },
  {
    id: 'white_fish',
    name: 'White fish',
    category: 'protein',
    subgroup: 'Seafood',
    aliases: ['cod', 'haddock', 'tilapia', 'fish fillet', 'fish fillets'],
    icon: '🐟',
  },
  {
    id: 'shrimp',
    name: 'Shrimp',
    category: 'protein',
    subgroup: 'Seafood',
    aliases: ['prawn', 'prawns'],
    icon: '🍤',
  },
  {
    id: 'egg',
    name: 'Eggs',
    category: 'protein',
    subgroup: 'Eggs & plant-based',
    aliases: [
      'eggs',
      'hard boiled egg',
      'hard boiled eggs',
      'hard-boiled egg',
      'hard-boiled eggs',
      'boiled eggs',
      'egg substitute',
    ],
    questionLabel: 'eggs',
    icon: '🥚',
  },
  {
    id: 'tofu',
    name: 'Tofu',
    category: 'protein',
    subgroup: 'Eggs & plant-based',
    aliases: ['firm tofu', 'extra firm tofu'],
    icon: '🫘',
  },
  {
    id: 'chickpeas',
    name: 'Chickpeas',
    category: 'protein',
    subgroup: 'Beans & legumes',
    aliases: ['chickpea', 'garbanzo bean', 'garbanzo beans'],
    icon: '🫘',
  },
  {
    id: 'kidney_beans',
    name: 'Kidney beans',
    category: 'protein',
    subgroup: 'Beans & legumes',
    aliases: ['kidney bean', 'red kidney bean', 'red kidney beans'],
    icon: '🫘',
  },
  {
    id: 'black_beans',
    name: 'Black beans',
    category: 'protein',
    subgroup: 'Beans & legumes',
    aliases: ['black bean'],
    icon: '🫘',
  },
  {
    id: 'beans',
    name: 'Beans',
    category: 'protein',
    subgroup: 'Beans & legumes',
    aliases: ['pinto beans', 'cannellini beans', 'navy beans', 'white beans'],
    icon: '🫘',
  },
  {
    id: 'lentils',
    name: 'Lentils',
    category: 'protein',
    subgroup: 'Beans & legumes',
    aliases: ['lentil', 'red lentils', 'green lentils'],
    icon: '🫘',
  },
  {
    id: 'bean_sprout',
    name: 'Bean sprouts',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['bean sprout', 'bean sprouts'],
    questionLabel: 'bean sprouts',
    icon: '🌱',
  },
  {
    id: 'rice',
    name: 'Rice',
    category: 'starch',
    subgroup: 'Grains',
    aliases: [
      'white rice',
      'brown rice',
      'cooked rice',
      'long grain rice',
      'basmati rice',
      'jasmine rice',
    ],
    icon: '🍚',
  },
  {
    id: 'pasta',
    name: 'Pasta',
    category: 'starch',
    subgroup: 'Pasta & noodles',
    aliases: ['spaghetti', 'penne', 'macaroni', 'linguine', 'fettuccine'],
    icon: '🍝',
  },
  {
    id: 'noodles',
    name: 'Noodles',
    category: 'starch',
    subgroup: 'Pasta & noodles',
    aliases: ['egg noodles', 'rice noodles', 'ramen noodles'],
    icon: '🍜',
  },
  {
    id: 'potato',
    name: 'Potatoes',
    category: 'starch',
    subgroup: 'Roots',
    aliases: ['potatoes', 'baking potato', 'baking potatoes', 'russet potato', 'russet potatoes'],
    questionLabel: 'potatoes',
    icon: '🥔',
  },
  {
    id: 'sweet_potato',
    name: 'Sweet potatoes',
    category: 'starch',
    subgroup: 'Roots',
    aliases: ['sweet potato', 'sweet potatoes', 'yam', 'yams'],
    icon: '🍠',
  },
  {
    id: 'bread',
    name: 'Bread',
    category: 'starch',
    subgroup: 'Bread & wraps',
    aliases: ['bread slices', 'white bread', 'whole wheat bread'],
    icon: '🍞',
  },
  {
    id: 'tortilla',
    name: 'Tortillas',
    category: 'starch',
    subgroup: 'Bread & wraps',
    aliases: ['tortillas', 'flour tortilla', 'corn tortilla'],
    icon: '🫓',
  },
  {
    id: 'oats',
    name: 'Oats',
    category: 'starch',
    subgroup: 'Grains',
    aliases: ['oat', 'rolled oats', 'oatmeal'],
    icon: '🌾',
  },
  { id: 'quinoa', name: 'Quinoa', category: 'starch', subgroup: 'Grains', aliases: [], icon: '🌾' },
  {
    id: 'couscous',
    name: 'Couscous',
    category: 'starch',
    subgroup: 'Grains',
    aliases: [],
    icon: '🌾',
  },
  {
    id: 'onion',
    name: 'Onion',
    category: 'vegetable',
    subgroup: 'Aromatics',
    aliases: ['onions', 'yellow onion', 'white onion'],
    icon: '🧅',
  },
  {
    id: 'red_onion',
    name: 'Red onion',
    category: 'vegetable',
    subgroup: 'Aromatics',
    aliases: ['red onions'],
    icon: '🧅',
  },
  {
    id: 'green_onion',
    name: 'Green onion',
    category: 'vegetable',
    subgroup: 'Aromatics',
    aliases: ['green onions', 'scallion', 'scallions', 'spring onion', 'spring onions'],
    icon: '🌱',
  },
  {
    id: 'garlic',
    name: 'Garlic',
    category: 'vegetable',
    subgroup: 'Aromatics',
    aliases: ['garlic clove', 'garlic cloves'],
    icon: '🧄',
  },
  {
    id: 'tomato',
    name: 'Tomatoes',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['tomatoes', 'fresh tomato', 'plum tomato', 'roma tomato'],
    questionLabel: 'tomatoes',
    icon: '🍅',
  },
  {
    id: 'carrot',
    name: 'Carrots',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['carrots'],
    icon: '🥕',
  },
  {
    id: 'bell_pepper',
    name: 'Bell peppers',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: [
      'bell pepper',
      'bell peppers',
      'red bell pepper',
      'green bell pepper',
      'yellow bell pepper',
    ],
    icon: '🫑',
  },
  {
    id: 'broccoli',
    name: 'Broccoli',
    category: 'vegetable',
    subgroup: 'Greens & brassicas',
    aliases: ['broccoli florets'],
    icon: '🥦',
  },
  {
    id: 'spinach',
    name: 'Spinach',
    category: 'vegetable',
    subgroup: 'Greens & brassicas',
    aliases: ['baby spinach', 'spinach leaves'],
    icon: '🥬',
  },
  {
    id: 'lettuce',
    name: 'Lettuce',
    category: 'vegetable',
    subgroup: 'Greens & brassicas',
    aliases: ['romaine lettuce', 'salad greens'],
    icon: '🥬',
  },
  {
    id: 'cabbage',
    name: 'Cabbage',
    category: 'vegetable',
    subgroup: 'Greens & brassicas',
    aliases: ['green cabbage', 'red cabbage'],
    icon: '🥬',
  },
  {
    id: 'mushroom',
    name: 'Mushrooms',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['mushrooms', 'button mushrooms'],
    icon: '🍄',
  },
  {
    id: 'zucchini',
    name: 'Zucchini',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['courgette', 'courgettes'],
    icon: '🥒',
  },
  {
    id: 'cucumber',
    name: 'Cucumber',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['cucumbers'],
    icon: '🥒',
  },
  {
    id: 'corn',
    name: 'Corn',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['sweet corn', 'corn kernels'],
    icon: '🌽',
  },
  {
    id: 'green_beans',
    name: 'Green beans',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['green bean', 'string beans'],
    icon: '🫛',
  },
  {
    id: 'peas',
    name: 'Peas',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['green peas', 'frozen peas'],
    icon: '🫛',
  },
  {
    id: 'eggplant',
    name: 'Eggplant',
    category: 'vegetable',
    subgroup: 'Everyday vegetables',
    aliases: ['aubergine', 'aubergines'],
    icon: '🍆',
  },
  {
    id: 'red_pepper_flake',
    name: 'Red pepper flakes',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['red pepper flake', 'red pepper flakes', 'crushed red pepper flakes'],
    questionLabel: 'red pepper flakes',
    icon: '🌶️',
  },
  {
    id: 'cumin_seed',
    name: 'Cumin seeds',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['cumin seed', 'cumin seeds'],
    questionLabel: 'cumin seeds',
    icon: '🌿',
  },
  {
    id: 'coarse_black_pepper',
    name: 'Coarse black pepper',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['coarse black pepper'],
    icon: '🌿',
  },
  {
    id: 'cracked_black_pepper',
    name: 'Cracked black pepper',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['cracked black pepper'],
    icon: '🌿',
  },
  {
    id: 'white_pepper',
    name: 'White pepper',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['white pepper'],
    icon: '🌿',
  },
  {
    id: 'lemon_pepper',
    name: 'Lemon pepper',
    category: 'seasoning',
    subgroup: 'Spices',
    aliases: ['lemon pepper'],
    icon: '🌿',
  },
  {
    id: 'monterey_jack_pepper_cheese',
    name: 'Monterey Jack pepper cheese',
    category: 'dairy',
    subgroup: 'Cheese',
    aliases: ['monterey jack pepper cheese'],
  },
  {
    id: 'tomato_juice',
    name: 'Tomato juice',
    category: 'pantry',
    subgroup: 'Juices & purees',
    aliases: ['tomato juice'],
  },
  {
    id: 'tomato_puree',
    name: 'Tomato puree',
    category: 'pantry',
    subgroup: 'Juices & purees',
    aliases: ['tomato puree'],
  },
  {
    id: 'mashed_potato',
    name: 'Mashed potato',
    category: 'prepared',
    subgroup: 'Prepared foods',
    aliases: ['mashed potato', 'mashed potatoes'],
  },
];

const PREP_WORDS =
  /\b(?:fresh|frozen|canned|cooked|dried|ground|large|small|medium|chopped|minced|diced|sliced|grated|shredded|peeled|crushed|boneless|skinless|lean|low sodium|reduced sodium)\b/g;
const NON_IDENTITY_SUFFIX = /\b(?:to taste|for garnish|for serving)\b.*$/;
const GENERIC_EXCLUSIONS =
  /\b(?:broth|stock|sauce|seasoning|flavor|flavour|bouillon|gravy|soup|vinegar|wine|flour|powder|paste|flake|flakes|oil)\b/;
export const VEGETABLE_PICKER_DENYLIST =
  /\b(?:juice|puree|cheese|ground pepper|coarse black pepper|cracked black pepper|white pepper|lemon pepper|mashed potato)\b/i;

function baseIngredientText(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[’']/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(NON_IDENTITY_SUFFIX, '')
    .replace(
      /^\s*(?:\d+[\d\s./-]*\s*)?(?:cups?|tbsps?|tablespoons?|tsps?|teaspoons?|lbs?|pounds?|oz|ounces?|grams?|g|kg|cloves?|cans?|packages?|slices?)\s+(?:of\s+)?/,
      '',
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

export function normalizeIngredientText(raw: string): string {
  return baseIngredientText(raw).replace(PREP_WORDS, ' ').trim().replace(/\s+/g, ' ');
}

const seedById = new Map(SEEDS.map((seed) => [seed.id, seed]));
const aliasToId = new Map<string, string>();
const synonymMap = new Map(
  Object.entries(synonyms).map(([alias, target]) => [
    baseIngredientText(alias),
    baseIngredientText(target),
  ]),
);
for (const seed of SEEDS) {
  for (const value of [seed.id, seed.name, ...seed.aliases])
    aliasToId.set(baseIngredientText(value), seed.id);
}
for (const [alias, target] of Object.entries(synonyms)) {
  const targetId = aliasToId.get(baseIngredientText(target));
  if (targetId) aliasToId.set(baseIngredientText(alias), targetId);
}

function singularize(value: string): string {
  if (value.endsWith('ies')) return `${value.slice(0, -3)}y`;
  if (value.endsWith('oes')) return value.slice(0, -2);
  if (value.endsWith('ses')) return value.slice(0, -2);
  if (value.endsWith('s') && !value.endsWith('ss')) return value.slice(0, -1);
  return value;
}

export function normalizeIngredient(raw: string): string {
  let normalized = baseIngredientText(raw);
  const seen = new Set<string>();
  while (synonymMap.has(normalized) && !seen.has(normalized)) {
    seen.add(normalized);
    normalized = synonymMap.get(normalized)!;
  }
  const exact = aliasToId.get(normalized);
  if (exact) return exact;
  normalized = normalizeIngredientText(normalized);
  const singular = normalized.split(' ').map(singularize).join(' ');
  return aliasToId.get(singular) ?? singular.replace(/\s+/g, '_');
}

export function canonicalIngredient(
  raw: string,
  fallback?: Partial<Ingredient>,
): CanonicalIngredient {
  const id = normalizeIngredient(raw);
  const seed = seedById.get(id);
  const name = seed?.name ?? id.replaceAll('_', ' ').replace(/^./, (value) => value.toUpperCase());
  return {
    id,
    name,
    category: seed?.category ?? fallback?.category ?? 'other',
    subgroup: seed?.subgroup ?? fallback?.subgroup,
    aliases: [
      ...new Set(
        [...(seed?.aliases ?? []), ...(fallback?.aliases ?? []), baseIngredientText(raw)].filter(
          (value) => value && normalizeIngredient(value) === id,
        ),
      ),
    ],
    isStaple: seed?.isStaple ?? fallback?.isStaple ?? false,
    questionLabel: seed?.questionLabel ?? name.toLowerCase(),
    icon: seed?.icon,
    frequency: fallback?.frequency,
  };
}

export function isMainIngredient(ingredient: Ingredient): boolean {
  return (
    ['protein', 'starch', 'vegetable'].includes(ingredient.category) &&
    !GENERIC_EXCLUSIONS.test((ingredient.name ?? ingredient.id).toLowerCase())
  );
}

export function isPickerIngredient(
  ingredient: Ingredient,
  category: 'protein' | 'starch' | 'vegetable',
): boolean {
  const actual = ingredient.category === 'grain' ? 'starch' : ingredient.category;
  if (
    actual !== category ||
    ingredient.isStaple ||
    !isMainIngredient({ ...ingredient, category: actual })
  )
    return false;
  const searchable = [
    ingredient.name ?? ingredient.id.replaceAll('_', ' '),
    ...(ingredient.aliases ?? []),
  ].join(' ');
  return category !== 'vegetable' || !VEGETABLE_PICKER_DENYLIST.test(searchable);
}

export function ingredientSeed(id: string): IngredientSeed | undefined {
  return seedById.get(id);
}
