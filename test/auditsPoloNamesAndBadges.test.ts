import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audits polo names and badges', () => {
  it('strips WhatsApp suffix and uses updated audit scale', () => {
    const page = readFileSync(
      join(process.cwd(), 'app/(protected)/audits/page.tsx'),
      'utf8',
    );
    const card = readFileSync(
      join(process.cwd(), 'components/audits/AuditReportCard.tsx'),
      'utf8',
    );

    expect(page).toContain("replace(/\\s*-\\s*WhatsApp\\s*$/i, '').trim()");
    expect(page).toContain('formatPoloName');
    expect(page).toContain('score >= 85');
    expect(page).toContain('score >= 70');
    expect(page).toContain('score >= 40');
    expect(page).toContain("'Auditoria crítica'");
    expect(page).toContain("'Regular'");
    expect(page).toContain('nota ≥ 85');

    expect(card).toContain('Risco de perda');
    expect(card).toContain('lossRisk');
    expect(card).not.toContain('Potencial de matrícula');
  });
});
