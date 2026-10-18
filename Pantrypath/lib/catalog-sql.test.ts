import { describe, expect, it } from 'vitest';
import { METRICS_SQL, QUESTION_SQL, RESULTS_SQL, VIABLE_SQL } from './catalog-sql';

describe('catalog SQL contracts', () => {
  it('asks for the missing ingredient that unlocks the most near-eligible recipes', () => {
    expect(QUESTION_SQL).toContain('cardinality(missing) = 1');
    expect(QUESTION_SQL).toContain('order by unlock_count desc');
  });

  it('types arrays, nullable cuisine, pagination, and empty aggregates explicitly', () => {
    expect(VIABLE_SQL).toContain('$1::text');
    expect(VIABLE_SQL).toContain('any($2::text[])');
    expect(VIABLE_SQL).toContain('r.is_valid');
    expect(QUESTION_SQL).toContain('any($7::text[])');
    expect(METRICS_SQL).toContain('cardinality(missing) = 0');
    expect(METRICS_SQL).toContain('jsonb_array_length(swaps)');
    expect(RESULTS_SQL).toContain("'{}'::text[]");
    expect(RESULTS_SQL).toContain('required_count as "requiredCount"');
    expect(RESULTS_SQL).toContain('limit $11::integer offset $12::integer');
    expect(RESULTS_SQL).toContain('or $3::boolean');
    expect(RESULTS_SQL).toContain("then 'swaps'");
  });
});
