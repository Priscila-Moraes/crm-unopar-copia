import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('lead temperature backfill endpoint', () => {
  it('exports temperature calibration and recalculates recent scores without large conversation_id IN filters', () => {
    const whatsappIntelSource = readFileSync(
      join(process.cwd(), 'lib/supabase/whatsappIntelligence.ts'),
      'utf8',
    );
    const routeSource = readFileSync(
      join(process.cwd(), 'app/api/admin/backfill-lead-temperatures/route.ts'),
      'utf8',
    );

    expect(whatsappIntelSource).toContain('export function getLeadTemperature');
    expect(whatsappIntelSource).toContain("if (score >= 25) return 'warm'");

    expect(routeSource).toContain('getLeadTemperature');
    expect(routeSource).toContain("role !== 'admin'");
    expect(routeSource).toContain('dryRun');
    expect(routeSource).toContain('instance_id');
    expect(routeSource).toContain('wouldChange');
    expect(routeSource).not.toContain(".in('conversation_id'");
    expect(routeSource).toContain('convMap.get(row.conversation_id)');
  });
});
