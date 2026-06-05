-- Enforce admin-only destructive/structural actions at the database layer.
-- UI already hides these controls for gestores, but RLS must also block direct
-- Supabase client calls.

CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.current_user_role()
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.role
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.current_user_role() FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_role() TO authenticated;

-- Contacts: gestores can operate contacts, but only admins can delete them.
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "contacts_org_isolation" ON public.contacts;
DROP POLICY IF EXISTS "contacts_select_org" ON public.contacts;
DROP POLICY IF EXISTS "contacts_insert_org" ON public.contacts;
DROP POLICY IF EXISTS "contacts_update_org" ON public.contacts;
DROP POLICY IF EXISTS "contacts_delete_admin" ON public.contacts;

CREATE POLICY "contacts_select_org"
  ON public.contacts
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "contacts_insert_org"
  ON public.contacts
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "contacts_update_org"
  ON public.contacts
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "contacts_delete_admin"
  ON public.contacts
  FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

-- Deals: gestores can create/update pipeline cards, but deletion is admin-only.
ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deals_org_isolation" ON public.deals;
DROP POLICY IF EXISTS "deals_select_org" ON public.deals;
DROP POLICY IF EXISTS "deals_insert_org" ON public.deals;
DROP POLICY IF EXISTS "deals_update_org" ON public.deals;
DROP POLICY IF EXISTS "deals_delete_admin" ON public.deals;

CREATE POLICY "deals_select_org"
  ON public.deals
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "deals_insert_org"
  ON public.deals
  FOR INSERT TO authenticated
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "deals_update_org"
  ON public.deals
  FOR UPDATE TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "deals_delete_admin"
  ON public.deals
  FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

-- Boards and stages are structural configuration. Gestores can read them, but
-- only admins can create, edit, or delete them.
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "boards_org_isolation" ON public.boards;
DROP POLICY IF EXISTS "boards_select_org" ON public.boards;
DROP POLICY IF EXISTS "boards_insert_admin" ON public.boards;
DROP POLICY IF EXISTS "boards_update_admin" ON public.boards;
DROP POLICY IF EXISTS "boards_delete_admin" ON public.boards;

CREATE POLICY "boards_select_org"
  ON public.boards
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "boards_insert_admin"
  ON public.boards
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

CREATE POLICY "boards_update_admin"
  ON public.boards
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  )
  WITH CHECK (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

CREATE POLICY "boards_delete_admin"
  ON public.boards
  FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

ALTER TABLE public.board_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "board_stages_org_isolation" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_select_org" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_insert_admin" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_update_admin" ON public.board_stages;
DROP POLICY IF EXISTS "board_stages_delete_admin" ON public.board_stages;

CREATE POLICY "board_stages_select_org"
  ON public.board_stages
  FOR SELECT TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()));

CREATE POLICY "board_stages_insert_admin"
  ON public.board_stages
  FOR INSERT TO authenticated
  WITH CHECK (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

CREATE POLICY "board_stages_update_admin"
  ON public.board_stages
  FOR UPDATE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  )
  WITH CHECK (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );

CREATE POLICY "board_stages_delete_admin"
  ON public.board_stages
  FOR DELETE TO authenticated
  USING (
    organization_id = (SELECT private.current_user_organization_id())
    AND (SELECT private.current_user_role()) = 'admin'
  );
