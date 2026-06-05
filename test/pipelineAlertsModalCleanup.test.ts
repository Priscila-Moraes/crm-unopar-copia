import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('pipeline alerts modal cleanup', () => {
  it('removes generic CRM noise and focuses on actionable UNOPAR alerts', () => {
    const source = readFileSync(
      join(process.cwd(), 'features/dashboard/components/PipelineAlertsModal.tsx'),
      'utf8',
    );

    expect(source).not.toContain("type: 'ready-to-close'");
    expect(source).not.toContain('probabilidade');
    expect(source).toContain('Parado há');
    expect(source).toContain('Agende retomadas de WhatsApp');
  });
});
