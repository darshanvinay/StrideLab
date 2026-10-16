import { describe, expect, it } from 'vitest';
import { ingredientProgress, matchDelta } from './discovery-feedback';

describe('live discovery feedback', () => {
  it('formats positive, negative, and unchanged recipe counts', () => {
    expect(matchDelta(2_328, 2_340)).toEqual({ value: 12, label: '+12 recipes' });
    expect(matchDelta(10_000, 9_660)).toEqual({ value: -340, label: '−340 recipes' });
    expect(matchDelta(25, 25)).toEqual({ value: 0, label: null });
  });

  it('reports owned ingredients without allowing negative progress', () => {
    expect(ingredientProgress(7, 1)).toEqual({ owned: 6, total: 7 });
    expect(ingredientProgress(undefined, 0)).toEqual({ owned: 1, total: 1 });
    expect(ingredientProgress(2, 3)).toEqual({ owned: 0, total: 3 });
  });
});
