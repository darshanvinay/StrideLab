// This mirrors the SQL score so the product rule stays easy to inspect and test.
export function pantryUtilizationScore(
  requiredCount: number,
  ownedIncludingStaples: number,
  confirmedOwned: number,
  hasPantrySelections: boolean,
): number {
  const completeness = ownedIncludingStaples / Math.max(requiredCount, 1);
  const breadth = Math.min(Math.log1p(confirmedOwned) / Math.log(9), 1);
  const ignoresPantryPenalty = hasPantrySelections && confirmedOwned === 0 ? 0.35 : 0;
  return 0.7 * completeness + 0.3 * breadth - ignoresPantryPenalty;
}
