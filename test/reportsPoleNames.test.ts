import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('reports pole names', () => {
  it('strips WhatsApp suffix from pole names in enrollment intelligence route', () => {
    const source = readFileSync(
      join(process.cwd(), 'app/api/reports/enrollment-intelligence/route.ts'),
      'utf8',
    );

    expect(source).toContain("replace(/\\s*-\\s*WhatsApp\\s*$/i, '')");
  });
});
