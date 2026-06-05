import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

function source(path: string) {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('API hardening', () => {
  it('removes temporary debug and auto-login endpoints from production routes', () => {
    const removedRoutes = [
      'app/api/auto-login/route.ts',
      'app/api/debug/whatsapp/route.ts',
      'app/api/debug/import-instance/route.ts',
      'app/api/test-ai-reply/route.ts',
    ];

    for (const route of removedRoutes) {
      expect(existsSync(join(process.cwd(), route))).toBe(false);
    }
  });

  it('requires auth and tenant validation for WhatsApp conversation APIs', () => {
    const helper = source('lib/api/whatsappAuth.ts');
    const messages = source('app/api/whatsapp/conversations/[id]/messages/route.ts');
    const intelligence = source('app/api/whatsapp/conversations/[id]/intelligence/route.ts');
    const memory = source('app/api/whatsapp/conversations/[id]/memory/route.ts');
    const labels = source('app/api/whatsapp/conversations/[id]/labels/route.ts');
    const allLabels = source('app/api/whatsapp/labels/route.ts');
    const manualFollowUp = source('app/api/whatsapp/conversations/[id]/manual-followup/route.ts');

    expect(helper).toContain('requireWhatsAppConversationAccess');
    expect(helper).toContain("return { ok: false, response: json('Unauthorized', 401) }");
    expect(helper).toContain('conversation.organization_id !== organizationId');

    for (const route of [messages, intelligence, memory, labels, allLabels, manualFollowUp]) {
      expect(route).not.toContain('TEMPORARY: bypass auth');
      expect(route).not.toContain('FALLBACK_ORG_ID');
      expect(route).not.toContain('getSession()');
    }

    expect(labels).toContain(".eq('organization_id', access.context.organizationId)");
    expect(memory).toContain(".eq('conversation_id', _id)");
    expect(manualFollowUp).toContain(".eq('organization_id', access.context.organizationId)");
  });

  it('fails closed for cron, installer, and operational backfill endpoints', () => {
    const followUpsCron = source('app/api/whatsapp/follow-ups/process/route.ts');
    const weeklyAuditCron = source('app/api/admin/audit/weekly/route.ts');
    const syncTemperatures = source('app/api/contacts/sync-temperatures/route.ts');
    const installerRun = source('app/api/installer/run/route.ts');
    const installerMeta = source('app/api/installer/meta/route.ts');

    expect(followUpsCron).toContain('!cronSecret || authHeader !== `Bearer ${cronSecret}`');
    expect(weeklyAuditCron).toContain('!cronSecret || authHeader !== `Bearer ${cronSecret}`');

    expect(syncTemperatures).toContain("profile.role !== 'admin'");
    expect(syncTemperatures).toContain(".eq('organization_id', profile.organization_id)");

    expect(installerRun).toContain("process.env.INSTALLER_ENABLED !== 'true'");
    expect(installerMeta).toContain("process.env.INSTALLER_ENABLED === 'true'");
  });
});
