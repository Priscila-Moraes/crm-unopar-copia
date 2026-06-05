import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('core CRM RLS organization isolation', () => {
  it('replaces broad authenticated policies with org/user scoped policies', () => {
    const source = readFileSync(
      join(process.cwd(), 'supabase/migrations/20260518043000_core_crm_rls_org_isolation.sql'),
      'utf8',
    );

    expect(source).toContain('private.current_user_organization_id');
    expect(source).toContain('DROP POLICY IF EXISTS "authenticated_access" ON public.organizations');
    expect(source).toContain('organizations_org_isolation');

    expect(source).toContain('DROP POLICY IF EXISTS "deal_notes_access" ON public.deal_notes');
    expect(source).toContain('deal_notes_org_isolation');
    expect(source).toContain('DROP POLICY IF EXISTS "deal_files_access" ON public.deal_files');
    expect(source).toContain('deal_files_org_isolation');

    expect(source).toContain('DROP POLICY IF EXISTS "Enable read access for authenticated users" ON public.boards');
    expect(source).toContain('DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.contacts');
    expect(source).toContain('boards_org_isolation');
    expect(source).toContain('board_stages_org_isolation');
    expect(source).toContain('contacts_org_isolation');
    expect(source).toContain('deals_org_isolation');
    expect(source).toContain('activities_org_isolation');
    expect(source).toContain('custom_field_definitions_org_isolation');

    expect(source).toContain('ai_conversations_user_isolation');
    expect(source).toContain('ai_decisions_user_isolation');
    expect(source).toContain('ai_audio_notes_user_isolation');
    expect(source).toContain('ai_suggestion_interactions_user_isolation');
    expect(source).toContain('user_consents_user_isolation');

    expect(source).toContain('system_notifications_org_isolation');
    expect(source).toContain('audit_logs_org_isolation');
    expect(source).toContain('security_alerts_org_isolation');

    expect(source).toContain('lifecycle_stages_read_authenticated');
    expect(source).toContain('DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.rate_limits');
  });
});
