import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('reservation webhook hardening', () => {
  it('requires an enabled tenant reservation secret before service-role writes', () => {
    const source = readFileSync(
      join(process.cwd(), 'app/api/webhooks/reservations/route.ts'),
      'utf8',
    );

    expect(source).toContain('validateReservationWebhook');
    expect(source).toContain('timingSafeEqual');
    expect(source).toContain('reservation_webhook_secret');
    expect(source).toContain("reservation_integration_enabled");
    expect(source).toContain(".eq('organization_id', organizationId)");
    expect(source).toContain(".eq('organization_id', opts.organizationId)");

    // The webhook must not fall back to searching or selecting arbitrary enabled tenants.
    expect(source).not.toContain(".select('id, organization_id, name')\n      .eq('phone', phone)");
    expect(source).not.toContain(".eq('reservation_integration_enabled', true)\n        .limit(1)");
  });
});
