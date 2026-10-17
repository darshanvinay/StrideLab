import { describe, expect, it } from 'vitest';
import sourceIngredients from '../data/ingredients.json';
import {
  canonicalIngredient,
  isMainIngredient,
  isPickerIngredient,
  normalizeIngredient,
  VEGETABLE_PICKER_DENYLIST,
} from './ingredients';

describe('ingredient normalization', () => {
  it.each([
    ['boneless skinless chicken breasts', 'chicken_breast'],
    ['chicken breast halves', 'chicken_breast'],
    ['garbanzo beans', 'chickpeas'],
    ['red kidney beans', 'kidney_beans'],
    ['hard-boiled eggs', 'egg'],
    ['scallions', 'green_onion'],
    ['ground beef', 'ground_beef'],
    ['beef', 'beef'],
  ])('maps %s to %s', (raw, expected) => expect(normalizeIngredient(raw)).toBe(expected));

  it('assigns an exact UI category and rejects sauce or stock false positives', () => {
    expect(canonicalIngredient('chicken breasts').category).toBe('protein');
    expect(canonicalIngredient('green beans').category).toBe('vegetable');
    expect(isMainIngredient(canonicalIngredient('chicken broth', { category: 'protein' }))).toBe(
      false,
    );
    expect(isMainIngredient(canonicalIngredient('fish sauce', { category: 'protein' }))).toBe(
      false,
    );
    expect(isMainIngredient(canonicalIngredient('rice vinegar', { category: 'starch' }))).toBe(
      false,
    );
    expect(isMainIngredient(canonicalIngredient('bread flour', { category: 'starch' }))).toBe(
      false,
    );
  });

  it('creates stable fallback IDs for new ingredients', () => {
    expect(normalizeIngredient('Fresh Romanesco, chopped')).toBe('romanesco');
    expect(canonicalIngredient('Romanesco').aliases).toContain('romanesco');
  });

  it.each([
    ['bean sprout', 'bean_sprout', 'vegetable'],
    ['old fashioned oats', 'oats', 'starch'],
    ['quick oats', 'oats', 'starch'],
    ['penne pasta', 'pasta', 'starch'],
    ['coarse black pepper', 'coarse_black_pepper', 'seasoning'],
    ['cracked black pepper', 'cracked_black_pepper', 'seasoning'],
    ['white pepper', 'white_pepper', 'seasoning'],
    ['lemon pepper', 'lemon_pepper', 'seasoning'],
    ['monterey jack pepper cheese', 'monterey_jack_pepper_cheese', 'dairy'],
    ['tomato juice', 'tomato_juice', 'pantry'],
    ['tomato puree', 'tomato_puree', 'pantry'],
    ['mashed potato', 'mashed_potato', 'prepared'],
  ])('audited mapping %s becomes %s in %s', (raw, id, category) => {
    expect(canonicalIngredient(raw)).toMatchObject({ id, category });
  });

  it('uses natural plural labels for audited fallback questions', () => {
    expect(canonicalIngredient('red pepper flakes')).toMatchObject({
      name: 'Red pepper flakes',
      questionLabel: 'red pepper flakes',
    });
    expect(canonicalIngredient('cumin seeds')).toMatchObject({
      name: 'Cumin seeds',
      questionLabel: 'cumin seeds',
    });
  });

  it('never exposes a denylisted dataset ingredient in the vegetable picker', () => {
    for (const source of sourceIngredients) {
      const ingredient = canonicalIngredient(source.id, source);
      if (isPickerIngredient(ingredient, 'vegetable'))
        expect(
          [ingredient.name ?? ingredient.id, ...(ingredient.aliases ?? [])].join(' '),
        ).not.toMatch(VEGETABLE_PICKER_DENYLIST);
    }
  });
});
