import { describe, expect, it } from 'vitest';
import { canonicalIngredient, isMainIngredient, normalizeIngredient } from './ingredients';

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
    expect(isMainIngredient(canonicalIngredient('chicken broth', { category: 'protein' }))).toBe(false);
    expect(isMainIngredient(canonicalIngredient('fish sauce', { category: 'protein' }))).toBe(false);
    expect(isMainIngredient(canonicalIngredient('rice vinegar', { category: 'starch' }))).toBe(false);
    expect(isMainIngredient(canonicalIngredient('bread flour', { category: 'starch' }))).toBe(false);
  });

  it('creates stable fallback IDs for new ingredients', () => {
    expect(normalizeIngredient('Fresh Romanesco, chopped')).toBe('romanesco');
    expect(canonicalIngredient('Romanesco').aliases).toContain('romanesco');
  });
});
