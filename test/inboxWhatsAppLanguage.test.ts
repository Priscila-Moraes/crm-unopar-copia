import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('WhatsApp conversations language', () => {
  it('uses UNOPAR-friendly labels in WhatsApp conversation UI', () => {
    const page = readFileSync(
      join(process.cwd(), 'features/whatsapp/WhatsAppPage.tsx'),
      'utf8',
    );
    const panel = readFileSync(
      join(process.cwd(), 'features/whatsapp/components/IntelligencePanel.tsx'),
      'utf8',
    );
    const formatter = readFileSync(
      join(process.cwd(), 'lib/utils/formatInstanceName.ts'),
      'utf8',
    );

    expect(page).toContain('formatInstanceName');
    expect(formatter).toContain("replace(/\\s*-\\s*WhatsApp\\s*$/i, '').trim()");
    expect(panel).toContain('Perfil do lead');
    expect(panel).toContain('closed_won');
    expect(panel).toContain('buyingStagePt');
    expect(panel).toContain('formatMemoryKey');
    expect(panel).not.toMatch(/>\s*Aluno\s*</);
  });
});
