export function matchDelta(previous: number, current: number) {
  const value = current - previous;
  return {
    value,
    label:
      value === 0
        ? null
        : `${value > 0 ? '+' : '−'}${new Intl.NumberFormat('en-US').format(Math.abs(value))} recipes`,
  };
}

export function ingredientProgress(requiredCount: number | undefined, missingCount: number) {
  const total = Math.max(requiredCount ?? missingCount, missingCount, 1);
  return { owned: Math.max(0, total - missingCount), total };
}
