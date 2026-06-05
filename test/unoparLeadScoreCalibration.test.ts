import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('UNOPAR lead score calibration', () => {
  it('recognizes university enrollment signals and lowers the warm threshold', () => {
    const intelligenceSource = readFileSync(
      join(process.cwd(), 'lib/evolution/intelligence.ts'),
      'utf8',
    );
    const whatsappIntelSource = readFileSync(
      join(process.cwd(), 'lib/supabase/whatsappIntelligence.ts'),
      'utf8',
    );

    expect(intelligenceSource).toContain("intent: 'info_request'");
    expect(intelligenceSource).toContain("intent: 'course_inquiry'");
    expect(intelligenceSource).toContain("intent: 'modality_inquiry'");
    expect(intelligenceSource).toMatch(/intent: 'info_request'[\s\S]{0,800}score_delta: 10/);
    expect(intelligenceSource).toMatch(/intent: 'course_inquiry'[\s\S]{0,800}score_delta: 15/);
    expect(intelligenceSource).toMatch(/intent: 'modality_inquiry'[\s\S]{0,800}score_delta: 10/);
    expect(intelligenceSource).toContain('(?!\\[Vendedor\\])');
    expect(intelligenceSource).toContain('mensalidade');
    expect(intelligenceSource).toContain('curso_de_interesse');

    expect(whatsappIntelSource).toContain("if (score >= 25) return 'warm'");
    expect(whatsappIntelSource).not.toContain("if (score >= 35) return 'warm'");
  });
});
