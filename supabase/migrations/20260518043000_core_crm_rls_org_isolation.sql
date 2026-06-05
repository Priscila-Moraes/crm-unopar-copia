-- Lock down legacy CRM tables that were created during the single-tenant phase.
-- The original policies allowed every authenticated user to read core CRM data
-- from other organizations through the Supabase Data API.

CREATE SCHEMA IF NOT EXISTS private;

CREATE OR REPLACE FUNCTION private.current_user_organization_id()
RETURNS UUID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT p.organization_id
  FROM public.profiles p
  WHERE p.id = auth.uid()
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION private.current_user_organization_id() FROM PUBLIC;
GRANT USAGE ON SCHEMA private TO authenticated;
GRANT EXECUTE ON FUNCTION private.current_user_organization_id() TO authenticated;

-- Organizations: an authenticated user may only see/update their own tenant.
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "authenticated_access" ON public.organizations;
CREATE POLICY "organizations_org_isolation"
  ON public.organizations
  FOR ALL TO authenticated
  USING (
    id = (SELECT private.current_user_organization_id())
    AND deleted_at IS NULL
  )
  WITH CHECK (id = (SELECT private.current_user_organization_id()));

-- Deal attachments/notes inherit organization from their deal.
ALTER TABLE public.deal_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deal_notes_access" ON public.deal_notes;
CREATE POLICY "deal_notes_org_isolation"
  ON public.deal_notes
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.deals d
      WHERE d.id = deal_notes.deal_id
        AND d.organization_id = (SELECT private.current_user_organization_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.deals d
      WHERE d.id = deal_notes.deal_id
        AND d.organization_id = (SELECT private.current_user_organization_id())
    )
  );

ALTER TABLE public.deal_files ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "deal_files_access" ON public.deal_files;
CREATE POLICY "deal_files_org_isolation"
  ON public.deal_files
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.deals d
      WHERE d.id = deal_files.deal_id
        AND d.organization_id = (SELECT private.current_user_organization_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.deals d
      WHERE d.id = deal_files.deal_id
        AND d.organization_id = (SELECT private.current_user_organization_id())
    )
  );

-- Boards and stages.
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON public.boards;
DROP POLICY IF EXISTS "Enable insert access for authenticated users" ON public.boards;
DROP POLICY IF EXISTS "Enable update access for authenticated users" ON public.boards;
DROP POLICY IF EXISTS "Enable delete access for authenticated users" ON public.boards;
CREATE POLICY "boards_org_isolation"
  ON public.boards
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.board_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable read access for authenticated users" ON public.board_stages;
DROP POLICY IF EXISTS "Enable insert access for authenticated users" ON public.board_stages;
DROP POLICY IF EXISTS "Enable update access for authenticated users" ON public.board_stages;
DROP POLICY IF EXISTS "Enable delete access for authenticated users" ON public.board_stages;
CREATE POLICY "board_stages_org_isolation"
  ON public.board_stages
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

-- Global static lookup. Authenticated users can read, but not write through the API.
ALTER TABLE public.lifecycle_stages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.lifecycle_stages;
CREATE POLICY "lifecycle_stages_read_authenticated"
  ON public.lifecycle_stages
  FOR SELECT TO authenticated
  USING (true);

-- Organization-scoped CRM tables.
ALTER TABLE public.crm_companies ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.crm_companies;
CREATE POLICY "crm_companies_org_isolation"
  ON public.crm_companies
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.contacts;
CREATE POLICY "contacts_org_isolation"
  ON public.contacts
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.products;
CREATE POLICY "products_org_isolation"
  ON public.products
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.deals;
CREATE POLICY "deals_org_isolation"
  ON public.deals
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.deal_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.deal_items;
CREATE POLICY "deal_items_org_isolation"
  ON public.deal_items
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.activities;
CREATE POLICY "activities_org_isolation"
  ON public.activities
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.tags;
CREATE POLICY "tags_org_isolation"
  ON public.tags
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.custom_field_definitions;
CREATE POLICY "custom_field_definitions_org_isolation"
  ON public.custom_field_definitions
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.leads;
CREATE POLICY "leads_org_isolation"
  ON public.leads
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

-- User-scoped AI/support tables.
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.ai_conversations;
CREATE POLICY "ai_conversations_user_isolation"
  ON public.ai_conversations
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.ai_decisions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.ai_decisions;
CREATE POLICY "ai_decisions_user_isolation"
  ON public.ai_decisions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.ai_audio_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.ai_audio_notes;
CREATE POLICY "ai_audio_notes_user_isolation"
  ON public.ai_audio_notes
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.ai_suggestion_interactions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.ai_suggestion_interactions;
CREATE POLICY "ai_suggestion_interactions_user_isolation"
  ON public.ai_suggestion_interactions
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.user_consents;
CREATE POLICY "user_consents_user_isolation"
  ON public.user_consents
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- Organization-scoped system tables.
ALTER TABLE public.system_notifications ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.system_notifications;
CREATE POLICY "system_notifications_org_isolation"
  ON public.system_notifications
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.audit_logs;
CREATE POLICY "audit_logs_org_isolation"
  ON public.audit_logs
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

ALTER TABLE public.security_alerts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.security_alerts;
CREATE POLICY "security_alerts_org_isolation"
  ON public.security_alerts
  FOR ALL TO authenticated
  USING (organization_id = (SELECT private.current_user_organization_id()))
  WITH CHECK (organization_id = (SELECT private.current_user_organization_id()));

-- Rate-limit rows are internal security data. Service-role code bypasses RLS;
-- regular authenticated clients should not read or mutate this table directly.
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.rate_limits;
