import { describe, expect, it } from 'vitest';
import { METRICS_SQL, QUESTION_SQL, RESULTS_SQL, VIABLE_SQL } from './catalog-sql';

describe('catalog SQL contracts', () => {
  it('uses PostgreSQL-compatible numeric arguments for binary entropy', () => {
    expect(QUESTION_SQL).toContain('log(2::numeric, required_count / total)');
    expect(QUESTION_SQL).toContain('log(2::numeric, 1::numeric - required_count / total)');
    expect(QUESTION_SQL).not.toMatch(/log\(2\s*,/);
  });

  it('types arrays, nullable cuisine, pagination, and empty aggregates explicitly', () => {
    expect(VIABLE_SQL).toContain('$1::text');
    expect(VIABLE_SQL).toContain('any($2::text[])');
    expect(VIABLE_SQL).toContain('$3::boolean');
    expect(VIABLE_SQL).toContain('any($4::text[])');
    expect(VIABLE_SQL).toContain('any($5::text[])');
    expect(QUESTION_SQL).toContain('any($6::text[])');
    expect(METRICS_SQL).toContain('missing_count = 0');
    expect(METRICS_SQL).toContain('missing_count between 1 and 2');
    expect(RESULTS_SQL).toContain("'{}'::text[]");
    expect(RESULTS_SQL).toContain('required_count as "requiredCount"');
    expect(RESULTS_SQL).toContain('limit $11::integer offset $12::integer');
    expect(RESULTS_SQL).toContain('0.70 * owned_assumed');
    expect(RESULTS_SQL).toContain('0.30 * least(ln(1::numeric + owned_confirmed::numeric)');
  });
});
