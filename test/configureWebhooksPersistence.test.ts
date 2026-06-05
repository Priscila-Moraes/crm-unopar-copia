import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('configure webhooks endpoint', () => {
  it('persists the production webhook URL after configuring Evolution API', () => {
    const source = readFileSync(
      join(process.cwd(), 'app/api/whatsapp/instances/[id]/configure-webhooks/route.ts'),
      'utf8',
    );

    expect(source).toContain("from('whatsapp_instances')");
    expect(source).toContain('webhook_url: baseWebhookUrl');
    expect(source).toContain(".eq('organization_id', profile.organization_id)");
    expect(source).toContain('evolution.setWebhook');
    expect(source).toContain('evolution.setWebSocket');
  });
});
