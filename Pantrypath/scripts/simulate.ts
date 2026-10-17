import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_SEED, DEFAULT_TRIALS, runSimulation } from '../lib/simulation';
import type { Ingredient, Recipe } from '../lib/types';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function main() {
  const { values } = parseArgs({
    options: {
      n: { type: 'string', default: String(DEFAULT_TRIALS) },
      seed: { type: 'string', default: String(DEFAULT_SEED) },
      recipes: { type: 'string', default: resolve(root, 'data/recipes.json') },
      ingredients: { type: 'string', default: resolve(root, 'data/ingredients.json') },
      output: { type: 'string', default: resolve(root, 'data/sim-results.json') },
    },
  });
  const [recipeText, ingredientText] = await Promise.all([
    readFile(values.recipes!, 'utf8'),
    readFile(values.ingredients!, 'utf8'),
  ]);
  const recipes: Recipe[] = JSON.parse(recipeText);
  const ingredients: Ingredient[] = JSON.parse(ingredientText);
  const simulation = runSimulation(recipes, ingredients, Number(values.n), Number(values.seed));
  const result = {
    ...simulation,
    dataset: {
      recipes: values.recipes,
      ingredients: values.ingredients,
      recipesSha256: createHash('sha256').update(recipeText).digest('hex'),
      ingredientsSha256: createHash('sha256').update(ingredientText).digest('hex'),
    },
  };
  await mkdir(dirname(values.output!), { recursive: true });
  await writeFile(values.output!, JSON.stringify(result, null, 2) + '\n');
  console.log(`${recipes.length} recipes; ${values.n} paired targets; seed ${values.seed}`);
  console.table({ adaptive: result.adaptive.summary, random: result.baseline.summary });
  console.log(
    'Question statistics include successful trials only. Unresolved trials are shown separately.',
  );
  console.log(`Results written to ${values.output}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
