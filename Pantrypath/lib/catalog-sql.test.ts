import { describe, expect, it } from 'vitest';
import { QUESTION_SQL, RESULTS_SQL, VIABLE_SQL } from './catalog-sql';

describe('catalog SQL contracts', () => {
  it('uses PostgreSQL-compatible numeric arguments for binary entropy', () => {
    expect(QUESTION_SQL).toContain('log(2::numeric, required_count / total)');
    expect(QUESTION_SQL).toContain('log(2::numeric, 1::numeric - required_count / total)');
    expect(QUESTION_SQL).not.toMatch(/log\(2\s*,/);
  });

  it('types arrays, nullable cuisine, pagination, and empty aggregates explicitly', () => {
    expect(VIABLE_SQL).toContain('$1::text');
    expect(VIABLE_SQL).toContain('any($2::text[])');
    expect(QUESTION_SQL).toContain('any($3::text[])');
    expect(RESULTS_SQL).toContain("'{}'::text[]");
    expect(RESULTS_SQL).toContain('cardinality(required)::integer as "requiredCount"');
    expect(RESULTS_SQL).toContain('limit $8::integer offset $9::integer');
  });
});
