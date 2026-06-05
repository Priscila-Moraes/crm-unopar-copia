import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('dashboard polo filter', () => {
  it('adds a WhatsApp instance filter and UNOPAR capture cards', () => {
    const source = readFileSync(
      join(process.cwd(), 'features/dashboard/DashboardPage.tsx'),
      'utf8',
    );
    const hookSource = readFileSync(
      join(process.cwd(), 'features/dashboard/hooks/useDashboardMetrics.ts'),
      'utf8',
    );

    expect(source).toContain('selectedInstanceId');
    expect(source).toContain('useWhatsAppInstances');
    expect(source).toContain('Todos os polos');
    expect(source).toContain('useDashboardMetrics(selectedDate, selectedInstanceId)');

    expect(hookSource).toContain('instanceId?: string | null');
    expect(hookSource).toContain("eq('instance_id', instanceId)");
    expect(hookSource).toContain('hotLeadsCount');

    expect(source).not.toContain('Receita (Matrículas)');
    expect(source).toContain('Leads Quentes');
  });
});
