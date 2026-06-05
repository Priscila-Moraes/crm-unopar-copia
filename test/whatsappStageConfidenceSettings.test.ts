import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('WhatsApp stage move confidence settings', () => {
  it('uses the UNOPAR default threshold and exposes a safe editable range', () => {
    const settingsSource = readFileSync(
      join(process.cwd(), 'features/whatsapp/components/WhatsAppAISettings.tsx'),
      'utf8',
    );
    const whatsappSource = readFileSync(
      join(process.cwd(), 'lib/supabase/whatsapp.ts'),
      'utf8',
    );
    const agentSource = readFileSync(
      join(process.cwd(), 'lib/evolution/aiAgent.ts'),
      'utf8',
    );

    expect(settingsSource).toContain('stage_move_min_confidence: 0.60');
    expect(settingsSource).toContain('config.stage_move_min_confidence ?? 0.60');
    expect(settingsSource).toContain('Confiança mínima para mover stage');
    expect(settingsSource).toContain('min={0.40}');
    expect(settingsSource).toContain('max={0.95}');
    expect(settingsSource).toContain('step={0.05}');
    expect(settingsSource).toContain("form.stage_move_mode === 'auto_move' &&");
    expect(settingsSource).toContain('Valores muito altos travam o funil');
    expect(settingsSource).not.toContain('Math.max(0.55');

    expect(whatsappSource).toContain('stage_move_min_confidence ?? 0.60');
    expect(agentSource).toContain('DEFAULT_STAGE_AUTO_MOVE_MIN_CONFIDENCE = 0.60');
  });
});
