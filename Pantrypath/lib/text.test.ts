import { describe, expect, it } from 'vitest';
import { decodeHtmlEntities, normalizeRecipeTitle } from './text';

describe('recipe display text', () => {
  it('decodes common named and numeric HTML entities', () => {
    expect(decodeHtmlEntities('Cauliflower &amp; Potatoes &#39;n&#39; Peas')).toBe(
      "Cauliflower & Potatoes 'n' Peas",
    );
  });

  it('title-cases all-lowercase titles without changing existing mixed casing', () => {
    expect(normalizeRecipeTitle('tandoori chicken')).toBe('Tandoori Chicken');
    expect(normalizeRecipeTitle('Easy mac &amp; Cheese')).toBe('Easy mac & Cheese');
  });
});
