import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('gestor backend RLS permissions', () => {
  it('keeps operational updates available but makes destructive/structural actions admin-only', () => {
    const source = readFileSync(
      join(process.cwd(), 'supabase/migrations/20260518050000_gestor_destructive_action_rls.sql'),
      'utf8',
    );

    expect(source).toContain('private.current_user_role');

    expect(source).toContain('contacts_select_org');
    expect(source).toContain('contacts_insert_org');
    expect(source).toContain('contacts_update_org');
    expect(source).toContain('contacts_delete_admin');

    expect(source).toContain('deals_select_org');
    expect(source).toContain('deals_insert_org');
    expect(source).toContain('deals_update_org');
    expect(source).toContain('deals_delete_admin');

    expect(source).toContain('boards_select_org');
    expect(source).toContain('boards_insert_admin');
    expect(source).toContain('boards_update_admin');
    expect(source).toContain('boards_delete_admin');

    expect(source).toContain('board_stages_select_org');
    expect(source).toContain('board_stages_insert_admin');
    expect(source).toContain('board_stages_update_admin');
    expect(source).toContain('board_stages_delete_admin');

    expect(source).toContain("(SELECT private.current_user_role()) = 'admin'");
    expect(source).toContain('DROP POLICY IF EXISTS "contacts_org_isolation"');
    expect(source).toContain('DROP POLICY IF EXISTS "boards_org_isolation"');
    expect(source).toContain('DROP POLICY IF EXISTS "board_stages_org_isolation"');
  });
});
