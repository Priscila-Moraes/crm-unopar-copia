import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('audits health table alerts', () => {
  it('makes health rows clickable and renders operational alerts', () => {
    const source = readFileSync(
      join(process.cwd(), 'app/(protected)/audits/page.tsx'),
      'utf8',
    );

    expect(source).toContain('setSelectedInstance(row.id)');
    expect(source).toContain('role="button"');
    expect(source).toContain('INACTIVE_THRESHOLD_MS');
    expect(source).toContain('LOW_CAPTURE_MIN_CONVERSATIONS');
    expect(source).toContain('Sem atividade recente');
    expect(source).toContain('Sem auditoria');
    expect(source).toContain('Baixa captação');
    expect(source).toContain('Alertas');
  });
});
