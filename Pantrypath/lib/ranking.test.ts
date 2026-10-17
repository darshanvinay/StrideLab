import { describe, expect, it } from 'vitest';
import { pantryUtilizationScore } from './ranking';

describe('pantry utilization ranking', () => {
  it('rewards using more confirmed ingredients instead of percent alone', () => {
    const pantryHeavy = pantryUtilizationScore(10, 8, 8, true);
    const tinyComplete = pantryUtilizationScore(2, 2, 2, true);
    expect(pantryHeavy).toBeGreaterThan(tinyComplete);
  });

  it('demotes an Indian result that ignores selected chicken', () => {
    const chickenDish = pantryUtilizationScore(9, 5, 1, true);
    const beefCurry = pantryUtilizationScore(7, 4, 0, true);
    expect(chickenDish).toBeGreaterThan(beefCurry);
  });
});
