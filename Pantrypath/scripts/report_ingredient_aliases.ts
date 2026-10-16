/** Report canonicalization coverage and suspicious near-duplicate ingredient IDs. */
import { promises as fs } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeIngredient, normalizeIngredientText } from '../lib/ingredients';

type SourceIngredient = { id: string; category: string; isStaple: boolean };

const ROOT = resolve(import.meta.dirname, '..');

function distance(left: string, right: string): number {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let previous = row[0]; row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const saved = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (left[i - 1] === right[j - 1] ? 0 : 1));
      previous = saved;
    }
  }
  return row[right.length];
}

async function main() {
  const source = JSON.parse(await fs.readFile(resolve(ROOT, 'data/ingredients.json'), 'utf8')) as SourceIngredient[];
  const groups = new Map<string, string[]>();
  for (const item of source) {
    const canonical = normalizeIngredient(item.id);
    groups.set(canonical, [...(groups.get(canonical) ?? []), normalizeIngredientText(item.id)]);
  }
  const mergedAliases = [...groups].filter(([, aliases]) => new Set(aliases).size > 1)
    .map(([canonicalId, aliases]) => ({ canonicalId, aliases: [...new Set(aliases)].sort() }));
  const uncataloguedFallbacks = [...groups].filter(([id, aliases]) => aliases.length === 1 && id === aliases[0].replaceAll(' ', '_'))
    .map(([canonicalId, aliases]) => ({ canonicalId, source: aliases[0] }));
  const ids = [...groups.keys()].sort();
  const nearDuplicates: Array<{ left: string; right: string }> = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    if (Math.abs(ids[i].length - ids[j].length) > 2) continue;
    const edits = distance(ids[i], ids[j]);
    if (Math.max(ids[i].length, ids[j].length) >= 6 && ids[i].slice(0, 4) === ids[j].slice(0, 4) && edits / Math.max(ids[i].length, ids[j].length) <= 0.12) nearDuplicates.push({ left: ids[i], right: ids[j] });
  }
  const report = { sourceIngredients: source.length, canonicalIngredients: groups.size, mergedAliases, uncataloguedFallbacks, nearDuplicates };
  const output = resolve(ROOT, 'data/ingredient-alias-report.json');
  await fs.writeFile(output, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Wrote ${output}`);
  console.log(`${source.length - groups.size} aliases merged; ${uncataloguedFallbacks.length} deterministic fallbacks; ${nearDuplicates.length} near-duplicate pairs to review.`);
}

void main().catch(error => { console.error(error); process.exitCode = 1; });
