import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('profiles RLS isolation', () => {
  it('replaces the permissive profiles policy with organization-scoped access', () => {
    const source = readFileSync(
      join(process.cwd(), 'supabase/migrations/20260518033000_profiles_rls_org_isolation.sql'),
      'utf8',
    );

    expect(source).toContain('CREATE SCHEMA IF NOT EXISTS private');
    expect(source).toContain('private.current_user_organization_id');
    expect(source).toContain('SECURITY DEFINER');
    expect(source).toContain('ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY');
    expect(source).toContain('DROP POLICY IF EXISTS "profiles_select"');
    expect(source).toContain('FOR SELECT TO authenticated');
    expect(source).toContain('organization_id = (SELECT private.current_user_organization_id())');
    expect(source).not.toContain('USING (true)');
  });
});
