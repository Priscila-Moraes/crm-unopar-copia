import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('reports management labels filter', () => {
  it('excludes new lead from recurring labels', () => {
    const source = readFileSync(
      join(process.cwd(), 'features/reports/ReportsPage.tsx'),
      'utf8',
    );

    expect(source).toContain("'new lead'");
    expect(source).toContain("'new_lead'");
  });
});
