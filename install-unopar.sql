-- Migration: 20251201000000_schema_init.sql
-- =============================================================================
-- CRMIA - FULL SCHEMA INIT (CONSOLIDATED)
-- =============================================================================
-- 
-- Generated at: 2025-12-09
-- Purpose: Consolidate all previous migrations into a single file for fresh install.
-- 
-- Includes:
-- 1. Base Single-Tenant Schema
-- 2. Cockpit Features (Deal Notes, Files, Scripts)
-- 3. AI Key Separation
-- 4. Expanded System Scripts
-- 5. Board Archive Features (Won/Lost configurations)
--
-- =============================================================================

-- =============================================================================
-- PART 1: BASE SCHEMA (Originally 20251207120000_schema_v2_single_tenant.sql)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. EXTENSÕES
-- -----------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA extensions;
-- Accent-insensitive slug generation (boards.key backfill / normalization)
CREATE EXTENSION IF NOT EXISTS unaccent;
-- Database Webhooks / HTTP async (Integrações)
CREATE EXTENSION IF NOT EXISTS pg_net;

-- #############################################################################
-- PARTE 1: TABELAS PRINCIPAIS
-- #############################################################################

-- -----------------------------------------------------------------------------
-- 2. ORGANIZATIONS (Mantida para compatibilidade de dados)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    deleted_at TIMESTAMPTZ DEFAULT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 2.1 ORGANIZATION_SETTINGS (Config global de IA por organização)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_settings (
    organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE PRIMARY KEY,
    ai_provider text DEFAULT 'google',
    ai_model text DEFAULT 'gemini-2.5-flash',
    ai_google_key text,
    ai_openai_key text,
    ai_anthropic_key text,
    -- org-wide toggle (admin): desliga/ligar IA para toda a organização
    ai_enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.organization_settings ENABLE ROW LEVEL SECURITY;

-- Upgrade-safe: garante coluna (caso a tabela já exista por algum motivo)
ALTER TABLE public.organization_settings
ADD COLUMN IF NOT EXISTS ai_enabled BOOLEAN NOT NULL DEFAULT true;

-- -----------------------------------------------------------------------------
-- 3. PROFILES (Usuários - estende auth.users)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT,
    name TEXT,
    avatar TEXT,
    role TEXT DEFAULT 'user',
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    first_name TEXT,
    last_name TEXT,
    nickname TEXT,
    phone TEXT,
    avatar_url TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 4. LIFECYCLE_STAGES (Estágios do funil - GLOBAL)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.lifecycle_stages (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    "order" INTEGER NOT NULL,
    is_default BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.lifecycle_stages ENABLE ROW LEVEL SECURITY;

INSERT INTO public.lifecycle_stages (id, name, color, "order", is_default) VALUES
('LEAD', 'Lead', 'bg-blue-500', 0, true),
('MQL', 'MQL', 'bg-yellow-500', 1, true),
('PROSPECT', 'Oportunidade', 'bg-purple-500', 2, true),
('CUSTOMER', 'Cliente', 'bg-green-500', 3, true),
('OTHER', 'Outros / Perdidos', 'bg-slate-500', 4, true)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5. CRM_COMPANIES (Empresas dos CLIENTES do CRM)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.crm_companies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    industry TEXT,
    website TEXT,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.crm_companies ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 6. BOARDS (Quadros Kanban)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.boards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Human-friendly stable key (slug) for integrations
    key TEXT,
    name TEXT NOT NULL,
    description TEXT,
    type TEXT DEFAULT 'SALES',
    is_default BOOLEAN DEFAULT false,
    template TEXT,
    linked_lifecycle_stage TEXT,
    next_board_id UUID REFERENCES public.boards(id),
    goal_description TEXT,
    goal_kpi TEXT,
    goal_target_value TEXT,
    goal_type TEXT,
    agent_name TEXT,
    agent_role TEXT,
    agent_behavior TEXT,
    entry_trigger TEXT,
    automation_suggestions TEXT[],
    position INTEGER DEFAULT 0,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

-- Unique per organization for active (non-deleted) boards.
CREATE UNIQUE INDEX IF NOT EXISTS idx_boards_org_key_unique
ON public.boards (organization_id, key)
WHERE deleted_at IS NULL AND key IS NOT NULL;

-- Backfill keys for existing boards (upgrade-safe; no-op on fresh installs)
DO $$
DECLARE
  r RECORD;
  base TEXT;
  candidate TEXT;
  i INT;
BEGIN
  FOR r IN
    SELECT id, organization_id, name
    FROM public.boards
    WHERE deleted_at IS NULL
      AND (key IS NULL OR btrim(key) = '')
    ORDER BY created_at ASC
  LOOP
    -- Basic slug: remove accents (unaccent), lowercase, replace non-alnum with '-'
    base := lower(regexp_replace(unaccent(coalesce(r.name, '')), '[^a-z0-9]+', '-', 'g'));
    base := regexp_replace(base, '(^-+|-+$)', '', 'g');
    base := regexp_replace(base, '-{2,}', '-', 'g');
    IF base IS NULL OR btrim(base) = '' THEN
      base := 'board';
    END IF;

    candidate := base;
    i := 2;
    WHILE EXISTS (
      SELECT 1
      FROM public.boards b
      WHERE b.organization_id = r.organization_id
        AND b.deleted_at IS NULL
        AND b.key = candidate
        AND b.id <> r.id
    ) LOOP
      candidate := base || '-' || i;
      i := i + 1;
    END LOOP;

    UPDATE public.boards
      SET key = candidate,
          updated_at = now()
    WHERE id = r.id;
  END LOOP;
END $$;

ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 7. BOARD_STAGES (Colunas dos quadros)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.board_stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    board_id UUID REFERENCES public.boards(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    label TEXT,
    color TEXT,
    "order" INTEGER NOT NULL,
    is_default BOOLEAN DEFAULT false,
    linked_lifecycle_stage TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.board_stages ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 8. CONTACTS (Contatos)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.contacts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    role TEXT,
    company_name TEXT,
    client_company_id UUID REFERENCES public.crm_companies(id),
    avatar TEXT,
    notes TEXT,
    status TEXT DEFAULT 'ACTIVE',
    stage TEXT DEFAULT 'LEAD',
    source TEXT,
    birth_date DATE,
    last_interaction TIMESTAMPTZ,
    last_purchase_date DATE,
    total_value NUMERIC DEFAULT 0,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 9. PRODUCTS (Catálogo de produtos/serviços)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    description TEXT,
    price NUMERIC NOT NULL DEFAULT 0,
    sku TEXT,
    active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 9.1 BOARDS: DEFAULT PRODUCT (produto padrão por pipeline)
-- -----------------------------------------------------------------------------
ALTER TABLE public.boards
ADD COLUMN IF NOT EXISTS default_product_id UUID REFERENCES public.products(id);

CREATE INDEX IF NOT EXISTS boards_default_product_id_idx
ON public.boards(default_product_id);

-- -----------------------------------------------------------------------------
-- 10. DEALS (Negócios/Oportunidades)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deals (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    value NUMERIC DEFAULT 0,
    probability INTEGER DEFAULT 0,
    status TEXT,
    priority TEXT DEFAULT 'medium',
    board_id UUID REFERENCES public.boards(id),
    stage_id UUID REFERENCES public.board_stages(id),
    contact_id UUID REFERENCES public.contacts(id),
    client_company_id UUID REFERENCES public.crm_companies(id),
    ai_summary TEXT,
    loss_reason TEXT,
    tags TEXT[] DEFAULT '{}',
    last_stage_change_date TIMESTAMPTZ,
    custom_fields JSONB DEFAULT '{}',
    is_won BOOLEAN NOT NULL DEFAULT FALSE,
    is_lost BOOLEAN NOT NULL DEFAULT FALSE,
    closed_at TIMESTAMPTZ,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.deals ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 11. DEAL_ITEMS (Produtos vinculados a deals)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID REFERENCES public.deals(id) ON DELETE CASCADE,
    product_id UUID REFERENCES public.products(id),
    name TEXT NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    price NUMERIC NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.deal_items ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 12. ACTIVITIES (Atividades: tarefas, ligações, reuniões)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.activities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT,
    type TEXT NOT NULL,
    date TIMESTAMPTZ NOT NULL,
    completed BOOLEAN DEFAULT false,
    deal_id UUID REFERENCES public.deals(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.activities ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 12.1 ACTIVITIES: COMPANY + PARTICIPANTS CONTEXT (market-standard CRM pattern)
-- -----------------------------------------------------------------------------
ALTER TABLE public.activities
ADD COLUMN IF NOT EXISTS client_company_id UUID REFERENCES public.crm_companies(id),
ADD COLUMN IF NOT EXISTS participant_contact_ids UUID[];

CREATE INDEX IF NOT EXISTS idx_activities_client_company_id ON public.activities (client_company_id);
CREATE INDEX IF NOT EXISTS idx_activities_participant_contact_ids ON public.activities USING GIN (participant_contact_ids);

-- -----------------------------------------------------------------------------
-- 13. TAGS (Sistema de tags)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    color TEXT DEFAULT 'bg-gray-500',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    UNIQUE(name, organization_id)
);

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 14. CUSTOM_FIELD_DEFINITIONS (Campos personalizados)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.custom_field_definitions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key TEXT NOT NULL,
    label TEXT NOT NULL,
    type TEXT NOT NULL,
    options TEXT[],
    entity_type TEXT NOT NULL DEFAULT 'deal',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    UNIQUE(key, organization_id)
);

ALTER TABLE public.custom_field_definitions ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 15. LEADS (Para importação de leads)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.leads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    email TEXT,
    company_name TEXT,
    role TEXT,
    source TEXT,
    status TEXT DEFAULT 'NEW',
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    converted_to_contact_id UUID REFERENCES public.contacts(id),
    owner_id UUID REFERENCES public.profiles(id),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE
);

ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 16. USER_SETTINGS (Configurações do usuário)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE UNIQUE,
    ai_provider TEXT DEFAULT 'google',
    ai_api_key TEXT,
    ai_model TEXT DEFAULT 'gemini-2.5-flash',
    ai_thinking BOOLEAN DEFAULT true,
    ai_search BOOLEAN DEFAULT true,
    ai_anthropic_caching BOOLEAN DEFAULT false,
    dark_mode BOOLEAN DEFAULT true,
    default_route TEXT DEFAULT '/boards',
    active_board_id UUID REFERENCES public.boards(id),
    inbox_view_mode TEXT DEFAULT 'list',
    onboarding_completed BOOLEAN DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 17. AI_CONVERSATIONS (Histórico de conversas com IA)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    conversation_key TEXT NOT NULL,
    messages JSONB DEFAULT '[]',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(user_id, conversation_key)
);

ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 18. AI_DECISIONS (Fila de decisões da IA)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_decisions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES public.deals(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    decision_type TEXT NOT NULL,
    priority TEXT DEFAULT 'medium',
    title TEXT NOT NULL,
    description TEXT,
    suggested_action JSONB,
    status TEXT DEFAULT 'pending',
    snoozed_until TIMESTAMPTZ,
    processed_at TIMESTAMPTZ,
    ai_reasoning TEXT,
    confidence_score NUMERIC(3,2),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_decisions ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 19. AI_AUDIO_NOTES (Notas de áudio transcritas)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_audio_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    deal_id UUID REFERENCES public.deals(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
    audio_url TEXT,
    duration_seconds INTEGER,
    transcription TEXT NOT NULL,
    sentiment TEXT,
    next_action JSONB,
    activity_created_id UUID REFERENCES public.activities(id),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_audio_notes ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 20. ORGANIZATION_INVITES (Convites para novos usuários)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.organization_invites (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    email TEXT,
    role TEXT NOT NULL DEFAULT 'vendedor',
    token UUID NOT NULL DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    expires_at TIMESTAMPTZ,
    used_at TIMESTAMPTZ,
    created_by UUID REFERENCES public.profiles(id)
);

ALTER TABLE public.organization_invites ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 21. SYSTEM_NOTIFICATIONS (Notificações do sistema)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    link TEXT,
    severity TEXT DEFAULT 'medium' CHECK (severity IN ('high', 'medium', 'low')),
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.system_notifications ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 22. AI_SUGGESTION_INTERACTIONS (Track AI suggestion actions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_suggestion_interactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    suggestion_type TEXT NOT NULL CHECK (suggestion_type IN ('UPSELL', 'STALLED', 'BIRTHDAY', 'RESCUE')),
    entity_type TEXT NOT NULL CHECK (entity_type IN ('deal', 'contact')),
    entity_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('ACCEPTED', 'DISMISSED', 'SNOOZED')),
    snoozed_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(user_id, suggestion_type, entity_id)
);

ALTER TABLE public.ai_suggestion_interactions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ai_suggestion_user ON public.ai_suggestion_interactions(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_suggestion_entity ON public.ai_suggestion_interactions(entity_type, entity_id);

-- -----------------------------------------------------------------------------
-- 22.1 AI_PROMPT_TEMPLATES (Override/versioning por organização)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  content TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_prompt_templates ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_ai_prompt_templates_org_key ON public.ai_prompt_templates(organization_id, key);
CREATE INDEX IF NOT EXISTS idx_ai_prompt_templates_org_key_active ON public.ai_prompt_templates(organization_id, key, is_active);

-- Uma versão por key/organization
CREATE UNIQUE INDEX IF NOT EXISTS ai_prompt_templates_org_key_version_unique
  ON public.ai_prompt_templates(organization_id, key, version);

-- Apenas um "active" por key/organization
CREATE UNIQUE INDEX IF NOT EXISTS ai_prompt_templates_org_key_active_unique
  ON public.ai_prompt_templates(organization_id, key)
  WHERE is_active;

-- Policies (espelham organization_settings)
DROP POLICY IF EXISTS "Admins can manage ai prompts" ON public.ai_prompt_templates;
CREATE POLICY "Admins can manage ai prompts"
  ON public.ai_prompt_templates
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_prompt_templates.organization_id
      AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_prompt_templates.organization_id
      AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Members can view ai prompts" ON public.ai_prompt_templates;
CREATE POLICY "Members can view ai prompts"
  ON public.ai_prompt_templates
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_prompt_templates.organization_id
    )
  );

-- -----------------------------------------------------------------------------
-- 22.2 AI_FEATURE_FLAGS (org-wide): habilitar/desabilitar funções específicas de IA
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_feature_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.ai_feature_flags ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS ai_feature_flags_org_key_unique
  ON public.ai_feature_flags(organization_id, key);

CREATE INDEX IF NOT EXISTS idx_ai_feature_flags_org
  ON public.ai_feature_flags(organization_id);

DROP POLICY IF EXISTS "Admins can manage ai feature flags" ON public.ai_feature_flags;
CREATE POLICY "Admins can manage ai feature flags"
  ON public.ai_feature_flags
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_feature_flags.organization_id
      AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_feature_flags.organization_id
      AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Members can view ai feature flags" ON public.ai_feature_flags;
CREATE POLICY "Members can view ai feature flags"
  ON public.ai_feature_flags
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = ai_feature_flags.organization_id
    )
  );

-- #############################################################################
-- PARTE 2: TABELAS DE SEGURANÇA
-- #############################################################################

-- -----------------------------------------------------------------------------
-- 23. RATE_LIMITS (Rate limiting para Edge Functions)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.rate_limits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    identifier TEXT NOT NULL,
    endpoint TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_rate_limits_lookup ON public.rate_limits (identifier, endpoint, created_at DESC);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 24. USER_CONSENTS (LGPD Compliance)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_consents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    consent_type TEXT NOT NULL,
    version TEXT NOT NULL,
    consented_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ip_address TEXT,
    user_agent TEXT,
    revoked_at TIMESTAMPTZ,
    
    CONSTRAINT valid_consent_type CHECK (
        consent_type IN ('terms', 'privacy', 'marketing', 'analytics', 'data_processing', 'AI_CONSENT')
    )
);

ALTER TABLE public.user_consents ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 25. AUDIT_LOGS (Security Monitoring)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    organization_id UUID REFERENCES public.organizations(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id UUID,
    details JSONB DEFAULT '{}',
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    severity TEXT NOT NULL DEFAULT 'info',
    
    CONSTRAINT valid_severity CHECK (severity IN ('debug', 'info', 'warning', 'error', 'critical'))
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- -----------------------------------------------------------------------------
-- 26. SECURITY_ALERTS (Sistema de alertas de segurança)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS security_alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    alert_type VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL DEFAULT 'warning',
    title VARCHAR(255) NOT NULL,
    description TEXT,
    details JSONB,
    user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE security_alerts ENABLE ROW LEVEL SECURITY;

-- #############################################################################
-- PARTE 3: STORAGE BUCKETS
-- #############################################################################

INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO storage.buckets (id, name, public)
VALUES ('audio-notes', 'audio-notes', false)
ON CONFLICT (id) DO NOTHING;

-- #############################################################################
-- PARTE 4: FUNÇÕES AUXILIARES (SIMPLIFICADAS)
-- #############################################################################

-- Verificar se instância foi inicializada
CREATE OR REPLACE FUNCTION public.is_instance_initialized()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN EXISTS (SELECT 1 FROM public.organizations LIMIT 1);
END;
$$;

-- Helper: retorna a única org ativa (ou NULL se não existir)
CREATE OR REPLACE FUNCTION public.get_singleton_organization_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT id
    FROM public.organizations
    WHERE deleted_at IS NULL
    ORDER BY created_at ASC
    LIMIT 1;
$$;

-- Estatísticas do Dashboard (simplificado - sem filtro de tenant)
CREATE OR REPLACE FUNCTION public.get_dashboard_stats()
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    result JSON;
BEGIN
    SELECT json_build_object(
        'total_deals', (SELECT COUNT(*) FROM public.deals WHERE deleted_at IS NULL),
        'pipeline_value', (SELECT COALESCE(SUM(value), 0) FROM public.deals WHERE is_won = FALSE AND is_lost = FALSE AND deleted_at IS NULL),
        'total_contacts', (SELECT COUNT(*) FROM public.contacts WHERE deleted_at IS NULL),
        'total_companies', (SELECT COUNT(*) FROM public.crm_companies WHERE deleted_at IS NULL),
        'won_deals', (SELECT COUNT(*) FROM public.deals WHERE is_won = TRUE AND deleted_at IS NULL),
        'won_value', (SELECT COALESCE(SUM(value), 0) FROM public.deals WHERE is_won = TRUE AND deleted_at IS NULL),
        'lost_deals', (SELECT COUNT(*) FROM public.deals WHERE is_lost = TRUE AND deleted_at IS NULL),
        'activities_today', (SELECT COUNT(*) FROM public.activities WHERE DATE(date) = CURRENT_DATE AND deleted_at IS NULL)
    ) INTO result;
    
    RETURN result;
END;
$$;

-- Funções para marcar deals como ganho/perdido (simplificadas)
CREATE OR REPLACE FUNCTION public.mark_deal_won(deal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.deals 
    SET 
        is_won = TRUE,
        is_lost = FALSE,
        closed_at = NOW(),
        updated_at = NOW()
    WHERE id = deal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_deal_lost(deal_id UUID, reason TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.deals 
    SET 
        is_lost = TRUE,
        is_won = FALSE,
        loss_reason = COALESCE(reason, loss_reason),
        closed_at = NOW(),
        updated_at = NOW()
    WHERE id = deal_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.reopen_deal(deal_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
    UPDATE public.deals 
    SET 
        is_won = FALSE,
        is_lost = FALSE,
        closed_at = NULL,
        updated_at = NOW()
    WHERE id = deal_id;
END;
$$;

-- Contagem de contatos por estágio
CREATE OR REPLACE FUNCTION get_contact_stage_counts()
RETURNS TABLE (
  stage TEXT,
  count BIGINT
)
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT 
    stage,
    COUNT(*)::BIGINT as count
  FROM contacts
  WHERE deleted_at IS NULL
  GROUP BY stage;
$$;

-- Log de auditoria (simplificado)
CREATE OR REPLACE FUNCTION log_audit_event(
    p_action TEXT,
    p_resource_type TEXT,
    p_resource_id UUID DEFAULT NULL,
    p_details JSONB DEFAULT '{}',
    p_severity TEXT DEFAULT 'info'
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_user_id UUID;
    v_log_id UUID;
BEGIN
    v_user_id := auth.uid();
    
    INSERT INTO public.audit_logs (
        user_id, action, resource_type, resource_id, details, severity
    ) VALUES (
        v_user_id, p_action, p_resource_type, p_resource_id, p_details, p_severity
    )
    RETURNING id INTO v_log_id;
    
    RETURN v_log_id;
END;
$$;

-- Cleanup rate limits
CREATE OR REPLACE FUNCTION cleanup_rate_limits(older_than_minutes INTEGER DEFAULT 5)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    deleted_count INTEGER;
BEGIN
    DELETE FROM public.rate_limits
    WHERE created_at < NOW() - (older_than_minutes || ' minutes')::INTERVAL;
    
    GET DIAGNOSTICS deleted_count = ROW_COUNT;
    RETURN deleted_count;
END;
$$;

-- #############################################################################
-- PARTE 5: TRIGGERS (SIMPLIFICADOS)
-- #############################################################################

-- Trigger: criar profile quando usuário se cadastra
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
DECLARE
    v_org_id uuid;
BEGIN
    v_org_id := (new.raw_user_meta_data->>'organization_id')::uuid;
    IF v_org_id IS NULL THEN
        v_org_id := public.get_singleton_organization_id();
    END IF;

    IF v_org_id IS NULL THEN
        RAISE EXCEPTION 'Nenhuma organization encontrada. Rode o setup inicial antes de criar usuários.';
    END IF;

    -- Create Profile
    INSERT INTO public.profiles (id, email, name, avatar, role, organization_id)
    VALUES (
        new.id,
        new.email,
        COALESCE(new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
        new.raw_user_meta_data->>'avatar_url',
        COALESCE(new.raw_user_meta_data->>'role', 'user'),
        v_org_id
    );

    -- Create User Settings (idempotente)
    INSERT INTO public.user_settings (user_id)
    VALUES (new.id)
    ON CONFLICT (user_id) DO NOTHING;

    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();

-- Trigger: criar organization_settings automaticamente
CREATE OR REPLACE FUNCTION public.handle_new_organization()
RETURNS trigger AS $$
BEGIN
    INSERT INTO public.organization_settings (organization_id)
    VALUES (new.id)
    ON CONFLICT (organization_id) DO NOTHING;
    RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_org_created ON public.organizations;
CREATE TRIGGER on_org_created
    AFTER INSERT ON public.organizations
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_organization();

-- Cascade soft delete: boards -> deals
CREATE OR REPLACE FUNCTION cascade_soft_delete_deals()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        UPDATE deals SET deleted_at = NEW.deleted_at WHERE board_id = NEW.id AND deleted_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cascade_board_delete ON boards;
CREATE TRIGGER cascade_board_delete
    AFTER UPDATE OF deleted_at ON boards
    FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
    EXECUTE FUNCTION cascade_soft_delete_deals();

-- Cascade soft delete: contacts -> activities
CREATE OR REPLACE FUNCTION cascade_soft_delete_activities_by_contact()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL THEN
        UPDATE activities SET deleted_at = NEW.deleted_at WHERE contact_id = NEW.id AND deleted_at IS NULL;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS cascade_contact_delete ON contacts;
CREATE TRIGGER cascade_contact_delete
    AFTER UPDATE OF deleted_at ON contacts
    FOR EACH ROW WHEN (NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL)
    EXECUTE FUNCTION cascade_soft_delete_activities_by_contact();

-- Trigger: prevent duplicate deals (same contact + stage)
CREATE OR REPLACE FUNCTION check_deal_duplicate()
RETURNS TRIGGER AS $$
DECLARE
    existing_deal RECORD;
BEGIN
    IF NEW.contact_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- Fix: Check if deal is OPEN via is_won/is_lost flags
    -- A deal is open if NOT won AND NOT lost
    SELECT d.id, d.title, bs.label as stage_name
    INTO existing_deal
    FROM deals d
    LEFT JOIN board_stages bs ON d.stage_id = bs.id
    WHERE d.contact_id = NEW.contact_id 
      AND d.stage_id = NEW.stage_id
      AND d.deleted_at IS NULL
      AND d.is_won = FALSE 
      AND d.is_lost = FALSE
      AND NEW.is_won = FALSE
      AND NEW.is_lost = FALSE
      AND (TG_OP = 'INSERT' OR d.id != NEW.id)
    LIMIT 1;

    IF FOUND THEN
        RAISE EXCEPTION 'Já existe um negócio para este contato no estágio "%". Mova o negócio existente ou escolha outro estágio.', 
            COALESCE(existing_deal.stage_name, 'desconhecido')
        USING ERRCODE = 'unique_violation';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS check_deal_duplicate_trigger ON deals;
CREATE TRIGGER check_deal_duplicate_trigger
    BEFORE INSERT OR UPDATE ON deals
    FOR EACH ROW
    EXECUTE FUNCTION check_deal_duplicate();

-- #############################################################################
-- PARTE 6: ROW LEVEL SECURITY POLICIES (SIMPLIFICADAS)
-- #############################################################################

-- ORGANIZATIONS (acesso livre para authenticated)
DROP POLICY IF EXISTS "authenticated_access" ON public.organizations;
CREATE POLICY "authenticated_access" ON public.organizations
    FOR ALL TO authenticated
    USING (deleted_at IS NULL)
    WITH CHECK (true);

-- PROFILES
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
CREATE POLICY "profiles_select" ON public.profiles
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS "profiles_update" ON public.profiles;
CREATE POLICY "profiles_update" ON public.profiles
    FOR UPDATE TO authenticated
    USING (id = auth.uid())
    WITH CHECK (id = auth.uid());

-- USER SETTINGS
DROP POLICY IF EXISTS "user_settings_isolate" ON public.user_settings;
CREATE POLICY "user_settings_isolate" ON public.user_settings
    FOR ALL TO authenticated
    USING (user_id = auth.uid())
    WITH CHECK (user_id = auth.uid());


-- =============================================================================
-- PART 2: COCKPIT FEATURES (Originally 20251208000000_cockpit_features.sql)
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. DEAL_NOTES (Notas por Deal)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.deal_notes ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_deal_notes_deal ON public.deal_notes(deal_id);
CREATE INDEX IF NOT EXISTS idx_deal_notes_created ON public.deal_notes(created_at DESC);

-- RLS: Todos usuários autenticados podem ler/escrever (single-tenant)
DROP POLICY IF EXISTS "deal_notes_access" ON public.deal_notes;
CREATE POLICY "deal_notes_access" ON public.deal_notes
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 2. DEAL_FILES (Arquivos por Deal)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.deal_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    deal_id UUID NOT NULL REFERENCES public.deals(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    file_size INTEGER,
    mime_type TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

ALTER TABLE public.deal_files ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_deal_files_deal ON public.deal_files(deal_id);

-- RLS
DROP POLICY IF EXISTS "deal_files_access" ON public.deal_files;
CREATE POLICY "deal_files_access" ON public.deal_files
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- -----------------------------------------------------------------------------
-- 3. STORAGE BUCKET FOR DEAL FILES
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('deal-files', 'deal-files', false, 10485760) -- 10MB limit
ON CONFLICT (id) DO UPDATE SET file_size_limit = 10485760;

-- Storage policies
DROP POLICY IF EXISTS "deal_files_upload" ON storage.objects;
CREATE POLICY "deal_files_upload" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'deal-files');

DROP POLICY IF EXISTS "deal_files_read" ON storage.objects;
CREATE POLICY "deal_files_read" ON storage.objects
    FOR SELECT TO authenticated
    USING (bucket_id = 'deal-files');

DROP POLICY IF EXISTS "deal_files_delete" ON storage.objects;
CREATE POLICY "deal_files_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'deal-files');

-- -----------------------------------------------------------------------------
-- 4. QUICK_SCRIPTS (Templates de Scripts)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.quick_scripts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('followup', 'objection', 'closing', 'intro', 'rescue', 'other')),
    template TEXT NOT NULL,
    icon TEXT DEFAULT 'MessageSquare',
    is_system BOOLEAN DEFAULT false, -- Scripts do sistema (não podem ser deletados)
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.quick_scripts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_quick_scripts_user ON public.quick_scripts(user_id);
CREATE INDEX IF NOT EXISTS idx_quick_scripts_category ON public.quick_scripts(category);

-- RLS: Ver scripts do sistema + próprios, criar/editar/deletar apenas próprios
DROP POLICY IF EXISTS "quick_scripts_select" ON public.quick_scripts;
CREATE POLICY "quick_scripts_select" ON public.quick_scripts
    FOR SELECT TO authenticated
    USING (is_system = true OR user_id = auth.uid());

DROP POLICY IF EXISTS "quick_scripts_insert" ON public.quick_scripts;
CREATE POLICY "quick_scripts_insert" ON public.quick_scripts
    FOR INSERT TO authenticated
    WITH CHECK (user_id = auth.uid() AND is_system = false);

DROP POLICY IF EXISTS "quick_scripts_update" ON public.quick_scripts;
CREATE POLICY "quick_scripts_update" ON public.quick_scripts
    FOR UPDATE TO authenticated
    USING (user_id = auth.uid() AND is_system = false)
    WITH CHECK (user_id = auth.uid() AND is_system = false);

DROP POLICY IF EXISTS "quick_scripts_delete" ON public.quick_scripts;
CREATE POLICY "quick_scripts_delete" ON public.quick_scripts
    FOR DELETE TO authenticated
    USING (user_id = auth.uid() AND is_system = false);

-- -----------------------------------------------------------------------------
-- 5. SEED: Default System Scripts
-- -----------------------------------------------------------------------------
INSERT INTO public.quick_scripts (title, category, template, icon, is_system, user_id) VALUES
(
    'Follow-up Amigável',
    'followup',
    'Olá {nome}! 👋

Tudo bem? Estou passando para ver como estão as coisas por aí.

Conseguiu avaliar nossa última conversa? Fico à disposição para tirar qualquer dúvida!

Abraço!',
    'MessageCircle',
    true,
    NULL
),
(
    'Resposta a Objeção de Preço',
    'objection',
    'Entendo sua preocupação com o investimento, {nome}.

O que muitos dos nossos clientes perceberam é que o retorno vem em [X meses]. 

Posso te mostrar alguns cases de sucesso similares ao seu negócio?',
    'AlertCircle',
    true,
    NULL
),
(
    'Fechamento Suave',
    'closing',
    '{nome}, com base no que conversamos:

✅ [Benefício 1]
✅ [Benefício 2]  
✅ [Benefício 3]

Podemos dar o próximo passo? O que falta para fecharmos?',
    'Target',
    true,
    NULL
),
(
    'Primeira Abordagem',
    'intro',
    'Olá {nome}! 👋

Vi que você [contexto de como chegou]. 

Sou especialista em [área] e ajudo empresas como a [empresa] a [resultado].

Podemos bater um papo de 15 minutos essa semana?',
    'Sparkles',
    true,
    NULL
),
(
    'Resgate de Deal Parado',
    'rescue',
    'Oi {nome}, quanto tempo! 😊

Estava revisando meus contatos e lembrei da nossa última conversa sobre [assunto].

Sei que as coisas mudam, mas queria saber se faz sentido retomar de onde paramos. O que acha?',
    'RefreshCw',
    true,
    NULL
)
ON CONFLICT DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6. TRIGGER: Auto-update updated_at
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_deal_notes_updated_at ON public.deal_notes;
CREATE TRIGGER update_deal_notes_updated_at
    BEFORE UPDATE ON public.deal_notes
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();

DROP TRIGGER IF EXISTS update_quick_scripts_updated_at ON public.quick_scripts;
CREATE TRIGGER update_quick_scripts_updated_at
    BEFORE UPDATE ON public.quick_scripts
    FOR EACH ROW
    EXECUTE FUNCTION update_updated_at_column();


-- =============================================================================
-- PART 3: AI KEY SEPARATION (Originally 20251208193000_separate_ai_keys.sql)
-- =============================================================================

-- Add separate API key columns for each provider
ALTER TABLE public.user_settings 
ADD COLUMN IF NOT EXISTS ai_google_key TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS ai_openai_key TEXT DEFAULT NULL,
ADD COLUMN IF NOT EXISTS ai_anthropic_key TEXT DEFAULT NULL;

-- Keep ai_api_key as a computed/current key for backward compatibility
COMMENT ON COLUMN public.user_settings.ai_api_key IS 'Legacy column - use ai_<provider>_key instead';
COMMENT ON COLUMN public.user_settings.ai_google_key IS 'Google/Gemini API key';
COMMENT ON COLUMN public.user_settings.ai_openai_key IS 'OpenAI API key';
COMMENT ON COLUMN public.user_settings.ai_anthropic_key IS 'Anthropic/Claude API key';


-- =============================================================================
-- PART 4: MORE SYSTEM SCRIPTS (Originally 20251208220000_more_system_scripts.sql)
-- =============================================================================

-- Additional system scripts for better coverage across sales scenarios
INSERT INTO public.quick_scripts (title, category, template, icon, is_system, user_id) VALUES

-- ========== FOLLOW-UP ==========
(
    'Follow-up de Reunião',
    'followup',
    'Oi {nome}! 👋

Foi ótimo falar com você hoje sobre [assunto da reunião].

Conforme combinamos, seguem os próximos passos:
1. [Item 1]
2. [Item 2]

Qualquer dúvida, estou à disposição!',
    'Calendar',
    true,
    NULL
),
(
    'Confirmação de Agendamento',
    'followup',
    'Olá {nome}! 📅

Confirmando nossa reunião:

📆 Data: [dia/mês]
⏰ Horário: [horário]
📍 Local: [link/endereço]

Precisa remarcar? Me avise com antecedência!

Te espero lá!',
    'Clock',
    true,
    NULL
),
(
    'Follow-up Pós-Proposta',
    'followup',
    '{nome}, tudo certo?

Passando para saber se teve a chance de analisar a proposta que enviei.

Ficou com alguma dúvida ou quer ajustar algum ponto? Fico à disposição para conversarmos!',
    'FileText',
    true,
    NULL
),

-- ========== OBJEÇÕES ==========
(
    'Objeção: Preciso Pensar',
    'objection',
    'Entendo perfeitamente, {nome}. 

Me conta: qual é o principal ponto que você gostaria de avaliar melhor?

Assim posso te ajudar com mais informações para sua decisão.',
    'Brain',
    true,
    NULL
),
(
    'Objeção: Não é o Momento',
    'objection',
    'Compreendo, {nome}. O timing é importante mesmo.

Só para eu entender melhor: o que mudaria para ser o momento ideal? 

Assim consigo te ajudar melhor quando fizer sentido.',
    'Clock',
    true,
    NULL
),
(
    'Objeção: Já Tenho Fornecedor',
    'objection',
    'Faz sentido, {nome}. Ter um fornecedor de confiança é importante.

A maioria dos nossos clientes também tinha quando nos conheceram. O que eles descobriram foi [diferencial].

Posso te mostrar como complementamos o que você já tem?',
    'Users',
    true,
    NULL
),

-- ========== FECHAMENTO ==========
(
    'Fechamento Urgente',
    'closing',
    '{nome}, lembrete rápido: 

Nossa condição especial de [oferta] vai até [data].

Depois disso, o investimento volta ao valor normal de [valor].

Quer garantir antes que acabe?',
    'Zap',
    true,
    NULL
),
(
    'Fechamento por Escassez',
    'closing',
    '{nome}, preciso ser sincero:

Temos apenas [X vagas/unidades] disponíveis este mês, e já estamos com [Y] confirmadas.

Consigo reservar uma para você se confirmarmos até [data]. Faz sentido?',
    'AlertTriangle',
    true,
    NULL
),

-- ========== APRESENTAÇÃO ==========
(
    'Pedido de Indicação',
    'intro',
    'Oi {nome}! 

Estava pensando: você conhece alguém que também poderia se beneficiar de [solução]?

Adoraria ajudar outros profissionais como você. Se tiver alguém em mente, me avisa! 🙏',
    'UserPlus',
    true,
    NULL
),
(
    'Conexão via LinkedIn',
    'intro',
    'Olá {nome}!

Vi seu perfil no LinkedIn e me identifiquei com [algo específico].

Trabalho com [área] e ajudo [público] a [resultado]. 

Podemos conectar? Adoraria trocar experiências!',
    'Linkedin',
    true,
    NULL
),

-- ========== RESGATE ==========
(
    'Reativação de Cliente Antigo',
    'rescue',
    'Oi {nome}! Saudades! 😊

Faz um tempo que não conversamos e queria saber como estão as coisas por aí.

Temos algumas novidades que podem te interessar: [novidade].

Bora colocar o papo em dia?',
    'Heart',
    true,
    NULL
),
(
    'Tentativa Final',
    'rescue',
    '{nome}, 

Tentei te contatar algumas vezes sem sucesso.

Entendo que as coisas podem ter mudado. Se não fizer mais sentido, tudo bem!

Só me avisa se devo parar ou se prefere retomar mais pra frente. 🙏',
    'Flag',
    true,
    NULL
)

ON CONFLICT DO NOTHING;


-- =============================================================================
-- PART 5: BOARD ARCHIVE FEATURES (Originally 20251209140000_board_archive_features.sql)
-- =============================================================================

-- 1. Add Explicit Won/Lost Stage IDs
ALTER TABLE boards ADD COLUMN IF NOT EXISTS won_stage_id UUID REFERENCES board_stages(id);
ALTER TABLE boards ADD COLUMN IF NOT EXISTS lost_stage_id UUID REFERENCES board_stages(id);

-- 2. Add Stay In Stage (Archive) Flags
ALTER TABLE boards ADD COLUMN IF NOT EXISTS won_stay_in_stage BOOLEAN DEFAULT FALSE;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS lost_stay_in_stage BOOLEAN DEFAULT FALSE;

-- Trigger: Sync email from auth.users to public.profiles
CREATE OR REPLACE FUNCTION public.handle_user_email_update()
RETURNS trigger AS $$
BEGIN
    UPDATE public.profiles
    SET 
        email = NEW.email,
        updated_at = NOW()
    WHERE id = NEW.id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_email_updated ON auth.users;
CREATE TRIGGER on_auth_user_email_updated
    AFTER UPDATE OF email ON auth.users
    FOR EACH ROW
    WHEN (OLD.email IS DISTINCT FROM NEW.email)
    EXECUTE FUNCTION public.handle_user_email_update();

-- RLS Policies for Boards (Added via fix)
CREATE POLICY "Enable read access for authenticated users" ON public.boards FOR SELECT TO authenticated USING (true);
CREATE POLICY "Enable insert access for authenticated users" ON public.boards FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Enable update access for authenticated users" ON public.boards FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Enable delete access for authenticated users" ON public.boards FOR DELETE TO authenticated USING (true);

-- RLS Policies for Board Stages (Added via fix)
CREATE POLICY "Enable read access for authenticated users" ON public.board_stages FOR SELECT TO authenticated USING (true);
CREATE POLICY "Enable insert access for authenticated users" ON public.board_stages FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Enable update access for authenticated users" ON public.board_stages FOR UPDATE TO authenticated USING (true);
CREATE POLICY "Enable delete access for authenticated users" ON public.board_stages FOR DELETE TO authenticated USING (true);

-- RLS Policies for Core Tables (Added via audit fix)
-- Lifecycle Stages
CREATE POLICY "Enable all access for authenticated users" ON public.lifecycle_stages FOR ALL TO authenticated USING (true);

-- CRM Companies
CREATE POLICY "Enable all access for authenticated users" ON public.crm_companies FOR ALL TO authenticated USING (true);

-- Contacts
CREATE POLICY "Enable all access for authenticated users" ON public.contacts FOR ALL TO authenticated USING (true);

-- Products
CREATE POLICY "Enable all access for authenticated users" ON public.products FOR ALL TO authenticated USING (true);

-- Deals
CREATE POLICY "Enable all access for authenticated users" ON public.deals FOR ALL TO authenticated USING (true);

-- Deal Items
CREATE POLICY "Enable all access for authenticated users" ON public.deal_items FOR ALL TO authenticated USING (true);

-- Activities
CREATE POLICY "Enable all access for authenticated users" ON public.activities FOR ALL TO authenticated USING (true);

-- Tags
CREATE POLICY "Enable all access for authenticated users" ON public.tags FOR ALL TO authenticated USING (true);

-- Custom Field Definitions
CREATE POLICY "Enable all access for authenticated users" ON public.custom_field_definitions FOR ALL TO authenticated USING (true);

-- Leads
CREATE POLICY "Enable all access for authenticated users" ON public.leads FOR ALL TO authenticated USING (true);

-- AI Tables
CREATE POLICY "Enable all access for authenticated users" ON public.ai_conversations FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.ai_decisions FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.ai_audio_notes FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.ai_suggestion_interactions FOR ALL TO authenticated USING (true);

-- System Tables
-- Organization Invites (hardened)
DROP POLICY IF EXISTS "Enable all access for authenticated users" ON public.organization_invites;
DROP POLICY IF EXISTS "Allow public to validate invite tokens" ON public.organization_invites;

DROP POLICY IF EXISTS "Admins can manage organization invites" ON public.organization_invites;
CREATE POLICY "Admins can manage organization invites"
    ON public.organization_invites
    FOR ALL
    TO authenticated
    USING (
        auth.uid() IN (
            SELECT id FROM public.profiles
            WHERE organization_id = organization_invites.organization_id
            AND role = 'admin'
        )
    )
    WITH CHECK (
        auth.uid() IN (
            SELECT id FROM public.profiles
            WHERE organization_id = organization_invites.organization_id
            AND role = 'admin'
        )
    );

DROP POLICY IF EXISTS "Members can view organization invites" ON public.organization_invites;
CREATE POLICY "Members can view organization invites"
    ON public.organization_invites
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() IN (
            SELECT id FROM public.profiles
            WHERE organization_id = organization_invites.organization_id
        )
    );

-- Organization Settings
DROP POLICY IF EXISTS "Admins can manage org settings" ON public.organization_settings;
CREATE POLICY "Admins can manage org settings"
        ON public.organization_settings
        FOR ALL
        TO authenticated
        USING (
                auth.uid() IN (
                        SELECT id FROM public.profiles 
                        WHERE organization_id = organization_settings.organization_id 
                        AND role = 'admin'
                )
        )
        WITH CHECK (
                auth.uid() IN (
                        SELECT id FROM public.profiles 
                        WHERE organization_id = organization_settings.organization_id 
                        AND role = 'admin'
                )
        );

DROP POLICY IF EXISTS "Members can view org settings" ON public.organization_settings;
CREATE POLICY "Members can view org settings"
        ON public.organization_settings
        FOR SELECT
        TO authenticated
        USING (
                auth.uid() IN (
                        SELECT id FROM public.profiles 
                        WHERE organization_id = organization_settings.organization_id
                )
        );

CREATE POLICY "Enable all access for authenticated users" ON public.system_notifications FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.rate_limits FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.user_consents FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON public.audit_logs FOR ALL TO authenticated USING (true);
CREATE POLICY "Enable all access for authenticated users" ON security_alerts FOR ALL TO authenticated USING (true);

-- Storage Policies for Avatars (Added via audit fix)
DROP POLICY IF EXISTS "avatar_upload" ON storage.objects;
CREATE POLICY "avatar_upload" ON storage.objects
    FOR INSERT TO authenticated
    WITH CHECK (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatar_select" ON storage.objects;
CREATE POLICY "avatar_select" ON storage.objects
    FOR SELECT TO public
    USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatar_update" ON storage.objects;
CREATE POLICY "avatar_update" ON storage.objects
    FOR UPDATE TO authenticated
    USING (bucket_id = 'avatars');

DROP POLICY IF EXISTS "avatar_delete" ON storage.objects;
CREATE POLICY "avatar_delete" ON storage.objects
    FOR DELETE TO authenticated
    USING (bucket_id = 'avatars');

-- =============================================================================
-- PART 5.1: INTEGRAÇÕES / WEBHOOKS (produto) - Entrada de Leads + Saída (stage change)
-- =============================================================================
-- Obs:
-- - Usamos pg_net (HTTP async) e persistimos request_id em webhook_deliveries.
-- - Retries/backoff não fazem parte do MVP.

-- (redundante por segurança: o topo já cria, mas manter é barato e evita drift)
CREATE EXTENSION IF NOT EXISTS pg_net;

-- =============================================================================
-- PART 5.2: PUBLIC API KEYS (Integrações via API key)
-- =============================================================================
-- Objetivo:
-- - Chaves gerenciadas via interface (admin)
-- - Single-tenant: cada key mapeia para 1 organization_id
-- - Token nunca é persistido em claro: armazenamos apenas hash (sha256 hex) + prefix

CREATE TABLE IF NOT EXISTS public.api_keys (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL, -- sha256 hex do token completo
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.api_keys ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_api_keys_org ON public.api_keys(organization_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_org_active ON public.api_keys(organization_id) WHERE revoked_at IS NULL;

-- Admin-only policies
DROP POLICY IF EXISTS "Admins can manage api keys" ON public.api_keys;
CREATE POLICY "Admins can manage api keys"
  ON public.api_keys
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = api_keys.organization_id
        AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = api_keys.organization_id
        AND role = 'admin'
    )
  );

-- Helpers
CREATE OR REPLACE FUNCTION public._api_key_make_token()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  token TEXT;
BEGIN
  -- base64url-ish, prefix human-friendly
  token := 'ncrm_' || regexp_replace(
    replace(replace(encode(gen_random_bytes(24), 'base64'), '+', '-'), '/', '_'),
    '=',
    '',
    'g'
  );
  RETURN token;
END;
$$;

CREATE OR REPLACE FUNCTION public._api_key_sha256_hex(token TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
AS $$
  SELECT encode(digest(token, 'sha256'), 'hex');
$$;

-- Create API key (admin via UI) - returns the token ONCE
CREATE OR REPLACE FUNCTION public.create_api_key(p_name TEXT)
RETURNS TABLE (
  api_key_id UUID,
  token TEXT,
  key_prefix TEXT,
  organization_id UUID
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  uid UUID;
  org_id UUID;
  t TEXT;
  prefix TEXT;
  h TEXT;
BEGIN
  uid := auth.uid();
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT p.organization_id INTO org_id
  FROM public.profiles p
  WHERE p.id = uid;

  IF org_id IS NULL THEN
    RAISE EXCEPTION 'Organization not found for user';
  END IF;

  -- Must be admin
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid AND p.organization_id = org_id AND p.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  t := public._api_key_make_token();
  prefix := left(t, 12);
  h := public._api_key_sha256_hex(t);

  INSERT INTO public.api_keys (organization_id, name, key_prefix, key_hash, created_by, updated_at)
  VALUES (org_id, COALESCE(NULLIF(btrim(p_name), ''), 'Integração'), prefix, h, uid, now())
  RETURNING id INTO api_key_id;

  token := t;
  key_prefix := prefix;
  organization_id := org_id;
  RETURN NEXT;
END;
$$;

-- Revoke API key (admin via UI)
CREATE OR REPLACE FUNCTION public.revoke_api_key(p_api_key_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  uid UUID;
  org_id UUID;
  key_org UUID;
BEGIN
  uid := auth.uid();
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  SELECT p.organization_id INTO org_id
  FROM public.profiles p
  WHERE p.id = uid;

  IF org_id IS NULL THEN
    RAISE EXCEPTION 'Organization not found for user';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = uid AND p.organization_id = org_id AND p.role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  SELECT k.organization_id INTO key_org
  FROM public.api_keys k
  WHERE k.id = p_api_key_id;

  IF key_org IS NULL THEN
    RAISE EXCEPTION 'API key not found';
  END IF;

  IF key_org <> org_id THEN
    RAISE EXCEPTION 'Forbidden';
  END IF;

  UPDATE public.api_keys
    SET revoked_at = now(),
        updated_at = now()
  WHERE id = p_api_key_id;
END;
$$;

-- Validate API key (public API auth)
CREATE OR REPLACE FUNCTION public.validate_api_key(p_token TEXT)
RETURNS TABLE (
  api_key_id UUID,
  api_key_prefix TEXT,
  organization_id UUID,
  organization_name TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  h TEXT;
BEGIN
  IF p_token IS NULL OR btrim(p_token) = '' THEN
    RETURN;
  END IF;

  h := public._api_key_sha256_hex(p_token);

  RETURN QUERY
  WITH k AS (
    SELECT ak.id, ak.key_prefix, ak.organization_id
    FROM public.api_keys ak
    WHERE ak.key_hash = h
      AND ak.revoked_at IS NULL
    LIMIT 1
  )
  SELECT
    k.id,
    k.key_prefix,
    k.organization_id,
    o.name
  FROM k
  JOIN public.organizations o ON o.id = k.organization_id;

  -- Touch last_used_at (best-effort)
  UPDATE public.api_keys
    SET last_used_at = now(),
        updated_at = now()
  WHERE key_hash = h
    AND revoked_at IS NULL;
END;
$$;

-- Explicit grants (avoid accidental PUBLIC execute on admin RPCs)
REVOKE ALL ON FUNCTION public.create_api_key(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.revoke_api_key(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_api_key(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_api_key(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revoke_api_key(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_api_key(TEXT) TO anon, authenticated;

-- Config: fontes inbound (admin-only)
CREATE TABLE IF NOT EXISTS public.integration_inbound_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Entrada de Leads',
  entry_board_id UUID NOT NULL REFERENCES public.boards(id),
  entry_stage_id UUID NOT NULL REFERENCES public.board_stages(id),
  secret TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.integration_inbound_sources ENABLE ROW LEVEL SECURITY;

-- Config: endpoints outbound (admin-only)
CREATE TABLE IF NOT EXISTS public.integration_outbound_endpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Follow-up (Webhook)',
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT[] NOT NULL DEFAULT ARRAY['deal.stage_changed'],
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.integration_outbound_endpoints ENABLE ROW LEVEL SECURITY;

-- Auditoria mínima: inbound events
CREATE TABLE IF NOT EXISTS public.webhook_events_in (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  source_id UUID NOT NULL REFERENCES public.integration_inbound_sources(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'generic',
  external_event_id TEXT,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'received',
  error TEXT,
  -- manter auditoria mesmo se contato/deal forem removidos
  created_contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  created_deal_id UUID REFERENCES public.deals(id) ON DELETE SET NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.webhook_events_in ENABLE ROW LEVEL SECURITY;

-- Dedupe inbound quando existir external_event_id
CREATE UNIQUE INDEX IF NOT EXISTS webhook_events_in_dedupe
  ON public.webhook_events_in(source_id, external_event_id)
  WHERE external_event_id IS NOT NULL;

-- Auditoria mínima: outbound events
CREATE TABLE IF NOT EXISTS public.webhook_events_out (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- manter auditoria mesmo se o deal/estágios forem removidos
  deal_id UUID REFERENCES public.deals(id) ON DELETE SET NULL,
  from_stage_id UUID REFERENCES public.board_stages(id) ON DELETE SET NULL,
  to_stage_id UUID REFERENCES public.board_stages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.webhook_events_out ENABLE ROW LEVEL SECURITY;

-- Auditoria mínima: deliveries
CREATE TABLE IF NOT EXISTS public.webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  endpoint_id UUID NOT NULL REFERENCES public.integration_outbound_endpoints(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES public.webhook_events_out(id) ON DELETE CASCADE,
  request_id BIGINT,
  status TEXT NOT NULL DEFAULT 'queued',
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  response_status INT,
  error TEXT
);

ALTER TABLE public.webhook_deliveries ENABLE ROW LEVEL SECURITY;

-- Upgrade-safe: ajustar FKs para não bloquear deleções (evita 409 em deletes via PostgREST)
ALTER TABLE public.webhook_events_in
  DROP CONSTRAINT IF EXISTS webhook_events_in_created_contact_id_fkey,
  DROP CONSTRAINT IF EXISTS webhook_events_in_created_deal_id_fkey;

ALTER TABLE public.webhook_events_in
  ADD CONSTRAINT webhook_events_in_created_contact_id_fkey
    FOREIGN KEY (created_contact_id) REFERENCES public.contacts(id) ON DELETE SET NULL,
  ADD CONSTRAINT webhook_events_in_created_deal_id_fkey
    FOREIGN KEY (created_deal_id) REFERENCES public.deals(id) ON DELETE SET NULL;

ALTER TABLE public.webhook_events_out
  DROP CONSTRAINT IF EXISTS webhook_events_out_deal_id_fkey,
  DROP CONSTRAINT IF EXISTS webhook_events_out_from_stage_id_fkey,
  DROP CONSTRAINT IF EXISTS webhook_events_out_to_stage_id_fkey;

ALTER TABLE public.webhook_events_out
  ADD CONSTRAINT webhook_events_out_deal_id_fkey
    FOREIGN KEY (deal_id) REFERENCES public.deals(id) ON DELETE SET NULL,
  ADD CONSTRAINT webhook_events_out_from_stage_id_fkey
    FOREIGN KEY (from_stage_id) REFERENCES public.board_stages(id) ON DELETE SET NULL,
  ADD CONSTRAINT webhook_events_out_to_stage_id_fkey
    FOREIGN KEY (to_stage_id) REFERENCES public.board_stages(id) ON DELETE SET NULL;

-- Policies (admin-only)
DROP POLICY IF EXISTS "Admins can manage inbound sources" ON public.integration_inbound_sources;
CREATE POLICY "Admins can manage inbound sources"
  ON public.integration_inbound_sources
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = integration_inbound_sources.organization_id
        AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = integration_inbound_sources.organization_id
        AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can manage outbound endpoints" ON public.integration_outbound_endpoints;
CREATE POLICY "Admins can manage outbound endpoints"
  ON public.integration_outbound_endpoints
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = integration_outbound_endpoints.organization_id
        AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = integration_outbound_endpoints.organization_id
        AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can view inbound webhook events" ON public.webhook_events_in;
CREATE POLICY "Admins can view inbound webhook events"
  ON public.webhook_events_in
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = webhook_events_in.organization_id
        AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can view outbound webhook events" ON public.webhook_events_out;
CREATE POLICY "Admins can view outbound webhook events"
  ON public.webhook_events_out
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = webhook_events_out.organization_id
        AND role = 'admin'
    )
  );

DROP POLICY IF EXISTS "Admins can view deliveries" ON public.webhook_deliveries;
CREATE POLICY "Admins can view deliveries"
  ON public.webhook_deliveries
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id FROM public.profiles
      WHERE organization_id = webhook_deliveries.organization_id
        AND role = 'admin'
    )
  );

-- Trigger: deal mudou de estágio -> dispara webhook outbound (MVP)
CREATE OR REPLACE FUNCTION public.notify_deal_stage_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  endpoint RECORD;
  board_name TEXT;
  from_label TEXT;
  to_label TEXT;
  contact_name TEXT;
  contact_phone TEXT;
  contact_email TEXT;
  payload JSONB;
  event_id UUID;
  delivery_id UUID;
  req_id BIGINT;
BEGIN
  IF (TG_OP <> 'UPDATE') THEN
    RETURN NEW;
  END IF;

  IF NEW.stage_id IS NOT DISTINCT FROM OLD.stage_id THEN
    RETURN NEW;
  END IF;

  -- Enriquecimento básico para payload humano
  SELECT b.name INTO board_name FROM public.boards b WHERE b.id = NEW.board_id;
  SELECT bs.label INTO to_label FROM public.board_stages bs WHERE bs.id = NEW.stage_id;
  SELECT bs.label INTO from_label FROM public.board_stages bs WHERE bs.id = OLD.stage_id;

  IF NEW.contact_id IS NOT NULL THEN
    SELECT c.name, c.phone, c.email
      INTO contact_name, contact_phone, contact_email
    FROM public.contacts c
    WHERE c.id = NEW.contact_id;
  END IF;

  FOR endpoint IN
    SELECT * FROM public.integration_outbound_endpoints e
    WHERE e.organization_id = NEW.organization_id
      AND e.active = true
      AND 'deal.stage_changed' = ANY(e.events)
  LOOP
    payload := jsonb_build_object(
      'event_type', 'deal.stage_changed',
      'occurred_at', now(),
      'deal', jsonb_build_object(
        'id', NEW.id,
        'title', NEW.title,
        'value', NEW.value,
        'board_id', NEW.board_id,
        'board_name', board_name,
        -- Ordem intencional: from -> to (fica mais legível em ferramentas como n8n)
        'from_stage_id', OLD.stage_id,
        'from_stage_label', from_label,
        'to_stage_id', NEW.stage_id,
        'to_stage_label', to_label,
        'contact_id', NEW.contact_id
      ),
      'contact', jsonb_build_object(
        'name', contact_name,
        'phone', contact_phone,
        'email', contact_email
      )
    );

    INSERT INTO public.webhook_events_out (organization_id, event_type, payload, deal_id, from_stage_id, to_stage_id)
    VALUES (NEW.organization_id, 'deal.stage_changed', payload, NEW.id, OLD.stage_id, NEW.stage_id)
    RETURNING id INTO event_id;

    INSERT INTO public.webhook_deliveries (organization_id, endpoint_id, event_id, status)
    VALUES (NEW.organization_id, endpoint.id, event_id, 'queued')
    RETURNING id INTO delivery_id;

    -- Dispara HTTP async (MVP)
    BEGIN
      SELECT net.http_post(
        url := endpoint.url,
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'X-Webhook-Secret', endpoint.secret,
          'Authorization', ('Bearer ' || endpoint.secret)
        ),
        body := payload
      ) INTO req_id;

      UPDATE public.webhook_deliveries
        SET request_id = req_id
      WHERE id = delivery_id;
    EXCEPTION WHEN OTHERS THEN
      UPDATE public.webhook_deliveries
        SET status = 'failed',
            error = SQLERRM
      WHERE id = delivery_id;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_deal_stage_changed ON public.deals;
CREATE TRIGGER trg_notify_deal_stage_changed
AFTER UPDATE ON public.deals
FOR EACH ROW
EXECUTE FUNCTION public.notify_deal_stage_changed();

-- =============================================================================
-- PART 6: REALTIME CONFIGURATION
-- =============================================================================

-- Enable Realtime for all CRM tables
-- This allows real-time updates across multiple users
DO $$
BEGIN
    -- Add tables to realtime publication if not already added
    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'deals') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE deals;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'activities') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE activities;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'contacts') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE contacts;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'crm_companies') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE crm_companies;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'board_stages') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE board_stages;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_publication_tables WHERE pubname = 'supabase_realtime' AND tablename = 'boards') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE boards;
    END IF;
END $$;

-- =============================================================================
-- PART 7: FUNCTION GRANTS
-- =============================================================================

GRANT EXECUTE ON FUNCTION public.is_instance_initialized TO anon;
GRANT EXECUTE ON FUNCTION public.is_instance_initialized TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_dashboard_stats TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_deal_won TO authenticated;
GRANT EXECUTE ON FUNCTION public.mark_deal_lost TO authenticated;
GRANT EXECUTE ON FUNCTION public.reopen_deal TO authenticated;
GRANT EXECUTE ON FUNCTION log_audit_event TO authenticated;
GRANT EXECUTE ON FUNCTION get_contact_stage_counts() TO authenticated;


-- Migration: 20260205000000_add_performance_indexes.sql
-- ============================================
-- Performance Indexes Migration
-- ============================================
-- Adiciona índices para colunas frequentemente filtradas/ordenadas
-- que estavam faltando no schema original.
--
-- Benefícios:
-- - Queries de deals filtradas por board/stage passam de full scan para index scan
-- - Joins de deals com contacts ficam mais rápidos
-- - Filtros de contatos por estágio do funil otimizados
-- - Ordenação de atividades por data mais eficiente
-- ============================================

-- DEALS: Índices para filtros comuns de pipeline
-- board_id: Filtro mais comum (cada pipeline é um board)
CREATE INDEX IF NOT EXISTS idx_deals_board_id
    ON public.deals (board_id);

-- stage_id: Filtro de coluna do kanban
CREATE INDEX IF NOT EXISTS idx_deals_stage_id
    ON public.deals (stage_id);

-- contact_id: Join frequente com contacts
CREATE INDEX IF NOT EXISTS idx_deals_contact_id
    ON public.deals (contact_id);

-- client_company_id: Join frequente com crm_companies
CREATE INDEX IF NOT EXISTS idx_deals_client_company_id
    ON public.deals (client_company_id);

-- Índice composto para queries de kanban (board + stage + ordenação)
CREATE INDEX IF NOT EXISTS idx_deals_board_stage_created
    ON public.deals (board_id, stage_id, created_at DESC);

-- Índice para deals abertos (não ganhos nem perdidos)
CREATE INDEX IF NOT EXISTS idx_deals_open
    ON public.deals (board_id, stage_id)
    WHERE is_won = false AND is_lost = false;

-- DEAL_ITEMS: Índice para join com deals
CREATE INDEX IF NOT EXISTS idx_deal_items_deal_id
    ON public.deal_items (deal_id);

-- CONTACTS: Índice para filtro por estágio do funil
CREATE INDEX IF NOT EXISTS idx_contacts_stage
    ON public.contacts (stage);

-- Índice para filtro de status
CREATE INDEX IF NOT EXISTS idx_contacts_status
    ON public.contacts (status);

-- Índice composto para queries paginadas comuns
CREATE INDEX IF NOT EXISTS idx_contacts_created_at
    ON public.contacts (created_at DESC);

-- ACTIVITIES: Índice para ordenação por data
CREATE INDEX IF NOT EXISTS idx_activities_date
    ON public.activities (date DESC);

-- Índice para filtro por deal_id
CREATE INDEX IF NOT EXISTS idx_activities_deal_id
    ON public.activities (deal_id);

-- Índice para filtro por contact_id
CREATE INDEX IF NOT EXISTS idx_activities_contact_id
    ON public.activities (contact_id);

-- CRM_COMPANIES: Índice para ordenação
CREATE INDEX IF NOT EXISTS idx_crm_companies_created_at
    ON public.crm_companies (created_at DESC);

-- BOARD_STAGES: Índice para lookup por board
CREATE INDEX IF NOT EXISTS idx_board_stages_board_id
    ON public.board_stages (board_id);

-- Comentário sobre a migração
COMMENT ON INDEX idx_deals_board_id IS 'Performance: filtro de deals por pipeline';
COMMENT ON INDEX idx_deals_stage_id IS 'Performance: filtro de deals por coluna do kanban';
COMMENT ON INDEX idx_deals_contact_id IS 'Performance: join de deals com contacts';
COMMENT ON INDEX idx_deal_items_deal_id IS 'Performance: embedded select de items por deal';
COMMENT ON INDEX idx_contacts_stage IS 'Performance: filtro de contatos por estágio do funil';
COMMENT ON INDEX idx_activities_date IS 'Performance: ordenação de atividades por data';


-- Migration: 20260219000000_whatsapp_zapi.sql
-- =============================================================================
-- WHATSAPP INTEGRATION (Z-API) - FullHouse CRM
-- =============================================================================
--
-- Created at: 2026-02-19
-- Purpose: Full WhatsApp integration via Z-API with AI agent support
--
-- Tables:
-- 1. whatsapp_instances       - Z-API instance configuration
-- 2. whatsapp_conversations   - Chat threads (linked to CRM contacts)
-- 3. whatsapp_messages        - Individual messages in conversations
-- 4. whatsapp_ai_config       - AI agent configuration per instance
-- 5. whatsapp_ai_logs         - AI agent action audit trail
--
-- =============================================================================

-- #############################################################################
-- TABLE 1: WHATSAPP INSTANCES
-- #############################################################################
-- Each instance represents a connected WhatsApp number via Z-API.

CREATE TABLE IF NOT EXISTS public.whatsapp_instances (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Z-API credentials
    instance_id TEXT NOT NULL,           -- Z-API instance ID
    instance_token TEXT NOT NULL,        -- Z-API instance token
    client_token TEXT,                   -- Z-API account security token (optional)

    -- Instance metadata
    name TEXT NOT NULL DEFAULT 'WhatsApp Principal',  -- Friendly name
    phone TEXT,                          -- Connected phone number (filled after QR scan)
    status TEXT NOT NULL DEFAULT 'disconnected'
        CHECK (status IN ('disconnected', 'connecting', 'connected', 'banned')),

    -- Webhook configuration
    webhook_url TEXT,                    -- Base webhook URL for this instance

    -- AI agent toggle
    ai_enabled BOOLEAN NOT NULL DEFAULT false,

    -- Timestamps
    connected_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_instances ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_instances_org
    ON public.whatsapp_instances(organization_id);

-- RLS: members of the organization can read; admins can write
CREATE POLICY "whatsapp_instances_select" ON public.whatsapp_instances
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_instances_insert" ON public.whatsapp_instances
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "whatsapp_instances_update" ON public.whatsapp_instances
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "whatsapp_instances_delete" ON public.whatsapp_instances
    FOR DELETE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );


-- #############################################################################
-- TABLE 2: WHATSAPP CONVERSATIONS
-- #############################################################################
-- Each conversation is a chat thread with a WhatsApp contact.

CREATE TABLE IF NOT EXISTS public.whatsapp_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    instance_id UUID NOT NULL REFERENCES public.whatsapp_instances(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- WhatsApp contact identification
    phone TEXT NOT NULL,                 -- Remote phone number (e.g. 5511999999999)
    contact_name TEXT,                   -- Name from WhatsApp profile
    contact_photo TEXT,                  -- Profile photo URL (expires in 48h)
    is_group BOOLEAN NOT NULL DEFAULT false,

    -- CRM link
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,

    -- Conversation state
    status TEXT NOT NULL DEFAULT 'open'
        CHECK (status IN ('open', 'closed', 'archived')),

    -- AI agent state per conversation
    ai_active BOOLEAN NOT NULL DEFAULT true,  -- Is AI responding in this chat?
    ai_paused_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,  -- Who paused the AI
    ai_paused_at TIMESTAMPTZ,
    ai_pause_reason TEXT,                -- 'manual_takeover', 'panel_stop', 'human_reply'

    -- Last message preview (for conversation list)
    last_message_text TEXT,
    last_message_at TIMESTAMPTZ,
    last_message_from_me BOOLEAN DEFAULT false,
    unread_count INTEGER NOT NULL DEFAULT 0,

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- Unique constraint: one conversation per phone per instance
    UNIQUE(instance_id, phone)
);

ALTER TABLE public.whatsapp_conversations ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_instance
    ON public.whatsapp_conversations(instance_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_org
    ON public.whatsapp_conversations(organization_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_contact
    ON public.whatsapp_conversations(contact_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_phone
    ON public.whatsapp_conversations(phone);
CREATE INDEX IF NOT EXISTS idx_whatsapp_conversations_last_msg
    ON public.whatsapp_conversations(last_message_at DESC NULLS LAST);

-- RLS: organization members can access conversations
CREATE POLICY "whatsapp_conversations_select" ON public.whatsapp_conversations
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_conversations_insert" ON public.whatsapp_conversations
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_conversations_update" ON public.whatsapp_conversations
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 3: WHATSAPP MESSAGES
-- #############################################################################

CREATE TABLE IF NOT EXISTS public.whatsapp_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Z-API message identification
    zapi_message_id TEXT,                -- Z-API message ID (for status tracking)

    -- Message content
    from_me BOOLEAN NOT NULL DEFAULT false,
    sender_name TEXT,
    message_type TEXT NOT NULL DEFAULT 'text'
        CHECK (message_type IN (
            'text', 'image', 'video', 'audio', 'document', 'sticker',
            'location', 'contact', 'reaction', 'poll', 'button_response',
            'list_response', 'system'
        )),

    -- Content fields (depends on message_type)
    text_body TEXT,                      -- Text content
    media_url TEXT,                      -- URL for media messages
    media_mime_type TEXT,                -- MIME type of media
    media_filename TEXT,                 -- Original filename for documents
    media_caption TEXT,                  -- Caption for image/video/document
    latitude DOUBLE PRECISION,           -- For location messages
    longitude DOUBLE PRECISION,          -- For location messages

    -- Reply context
    quoted_message_id TEXT,              -- Z-API ID of quoted message
    quoted_text TEXT,                    -- Preview text of quoted message

    -- Delivery status
    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'sent', 'received', 'read', 'failed', 'deleted')),

    -- Who sent this (for outbound)
    sent_by TEXT                         -- 'ai_agent', 'user:<profile_id>', 'system'
        CHECK (sent_by IS NULL OR sent_by ~ '^(ai_agent|user:[0-9a-f-]+|system)$'),

    -- Timestamps
    whatsapp_timestamp TIMESTAMPTZ,      -- Timestamp from WhatsApp
    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_conversation
    ON public.whatsapp_messages(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_org
    ON public.whatsapp_messages(organization_id);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_zapi_id
    ON public.whatsapp_messages(zapi_message_id);

-- RLS: organization members can access messages
CREATE POLICY "whatsapp_messages_select" ON public.whatsapp_messages
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_messages_insert" ON public.whatsapp_messages
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_messages_update" ON public.whatsapp_messages
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 4: WHATSAPP AI CONFIGURATION
-- #############################################################################
-- AI agent configuration per WhatsApp instance.

CREATE TABLE IF NOT EXISTS public.whatsapp_ai_config (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    instance_id UUID NOT NULL REFERENCES public.whatsapp_instances(id) ON DELETE CASCADE UNIQUE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Agent persona
    agent_name TEXT NOT NULL DEFAULT 'Assistente FullHouse',
    agent_role TEXT DEFAULT 'Atendente virtual',
    agent_tone TEXT DEFAULT 'professional'
        CHECK (agent_tone IN ('professional', 'friendly', 'casual', 'formal')),

    -- System prompt (custom instructions for the AI)
    system_prompt TEXT NOT NULL DEFAULT 'Você é um assistente virtual de atendimento. Seja educado, objetivo e útil. Responda em português.',

    -- Behavior settings
    reply_delay_ms INTEGER NOT NULL DEFAULT 2000,       -- Simulated typing delay
    max_messages_per_conversation INTEGER DEFAULT 50,    -- Safety limit
    auto_pause_on_human_reply BOOLEAN NOT NULL DEFAULT true,  -- Pause AI when human replies
    greeting_message TEXT,                               -- First message when new conversation starts
    away_message TEXT,                                   -- Message when AI is paused
    transfer_message TEXT DEFAULT 'Um atendente humano irá continuar o atendimento.',

    -- Working hours (null = 24/7)
    working_hours_start TIME,            -- e.g. 08:00
    working_hours_end TIME,              -- e.g. 18:00
    working_days INTEGER[] DEFAULT '{1,2,3,4,5}',  -- 0=Sun, 1=Mon, ..., 6=Sat
    outside_hours_message TEXT DEFAULT 'Nosso horário de atendimento é de segunda a sexta, das 8h às 18h. Retornaremos em breve!',

    -- CRM integration rules
    auto_create_contact BOOLEAN NOT NULL DEFAULT true,   -- Auto-create CRM contact from WhatsApp
    auto_create_deal BOOLEAN NOT NULL DEFAULT false,     -- Auto-create deal for new contacts
    default_board_id UUID REFERENCES public.boards(id) ON DELETE SET NULL,  -- Board for auto-created deals
    default_stage_id UUID REFERENCES public.board_stages(id) ON DELETE SET NULL,  -- Stage for auto-created deals
    default_tags TEXT[] DEFAULT '{}',                    -- Tags to apply to auto-created deals

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_ai_config ENABLE ROW LEVEL SECURITY;

-- RLS: organization members can read; admins can write
CREATE POLICY "whatsapp_ai_config_select" ON public.whatsapp_ai_config
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_ai_config_upsert" ON public.whatsapp_ai_config
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

CREATE POLICY "whatsapp_ai_config_update" ON public.whatsapp_ai_config
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles
            WHERE id = auth.uid() AND role = 'admin'
        )
    );


-- #############################################################################
-- TABLE 5: WHATSAPP AI LOGS
-- #############################################################################
-- Audit trail of AI agent actions.

CREATE TABLE IF NOT EXISTS public.whatsapp_ai_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- What happened
    action TEXT NOT NULL
        CHECK (action IN (
            'replied',           -- AI sent a reply
            'paused',            -- AI was paused (human takeover)
            'resumed',           -- AI was resumed
            'escalated',         -- AI escalated to human
            'contact_created',   -- AI created a CRM contact
            'deal_created',      -- AI created a deal
            'stage_changed',     -- AI moved a deal stage
            'tag_added',         -- AI added a tag
            'error'              -- AI encountered an error
        )),

    -- Details
    details JSONB DEFAULT '{}',          -- Action-specific data
    message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    triggered_by TEXT,                   -- 'ai', 'user:<profile_id>', 'webhook'

    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_ai_logs ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_ai_logs_conversation
    ON public.whatsapp_ai_logs(conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_whatsapp_ai_logs_org
    ON public.whatsapp_ai_logs(organization_id);

CREATE POLICY "whatsapp_ai_logs_select" ON public.whatsapp_ai_logs
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "whatsapp_ai_logs_insert" ON public.whatsapp_ai_logs
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- REALTIME PUBLICATION
-- #############################################################################
-- Enable realtime for chat updates

ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversations;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_messages;


-- #############################################################################
-- TRIGGER: UPDATE conversation last_message on new message
-- #############################################################################

CREATE OR REPLACE FUNCTION public.update_conversation_last_message()
RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.whatsapp_conversations
    SET
        last_message_text = COALESCE(NEW.text_body, '[' || NEW.message_type || ']'),
        last_message_at = COALESCE(NEW.whatsapp_timestamp, NEW.created_at),
        last_message_from_me = NEW.from_me,
        unread_count = CASE
            WHEN NEW.from_me THEN 0
            ELSE unread_count + 1
        END,
        updated_at = NOW()
    WHERE id = NEW.conversation_id;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_whatsapp_message_insert
    AFTER INSERT ON public.whatsapp_messages
    FOR EACH ROW
    EXECUTE FUNCTION public.update_conversation_last_message();


-- #############################################################################
-- ADD Z-API SETTINGS TO ORGANIZATION_SETTINGS
-- #############################################################################

ALTER TABLE public.organization_settings
    ADD COLUMN IF NOT EXISTS zapi_instance_id TEXT,
    ADD COLUMN IF NOT EXISTS zapi_token TEXT,
    ADD COLUMN IF NOT EXISTS zapi_client_token TEXT;


-- Migration: 20260219100000_whatsapp_intelligence.sql
-- =============================================================================
-- WHATSAPP INTELLIGENCE ENGINE - FullHouse CRM
-- =============================================================================
--
-- Created at: 2026-02-19
-- Purpose: Autonomous AI agent with memory, smart follow-ups, auto-labeling,
--          lead scoring, conversation intelligence, and intent detection.
--
-- New Tables:
-- 1. whatsapp_chat_memory         - Persistent memory per contact
-- 2. whatsapp_follow_ups          - Smart scheduled follow-ups
-- 3. whatsapp_labels              - Conversation labels/tags
-- 4. whatsapp_conversation_labels - Many-to-many label assignment
-- 5. whatsapp_lead_scores         - Lead scoring + temperature
-- 6. whatsapp_conversation_summaries - AI-generated conversation summaries
--
-- Modified Tables:
-- - whatsapp_ai_config            - New fields for intelligence features
-- - whatsapp_ai_logs              - New action types
--
-- =============================================================================


-- #############################################################################
-- TABLE 1: CHAT MEMORY
-- #############################################################################
-- Persistent memory per contact. The AI extracts and remembers facts from
-- every conversation: names, preferences, objections, timelines, budgets, etc.
-- This is what makes the AI feel "human" - it remembers everything.

CREATE TABLE IF NOT EXISTS public.whatsapp_chat_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,

    -- Memory classification
    memory_type TEXT NOT NULL CHECK (memory_type IN (
        'fact',           -- General fact about the person
        'preference',     -- Something they prefer/want
        'objection',      -- An objection or concern they raised
        'family',         -- Family member info (spouse name, kids, etc.)
        'timeline',       -- Time-related info (when they want something, deadlines)
        'budget',         -- Budget/financial info
        'interest',       -- Product/service interest
        'personal',       -- Personal info (birthday, job, company)
        'interaction'     -- How they like to be treated, communication style
    )),

    -- The actual memory
    key TEXT NOT NULL,               -- e.g. 'spouse_name', 'preferred_unit', 'budget_range'
    value TEXT NOT NULL,             -- e.g. 'Maria', '2 quartos', 'R$ 300k-500k'
    context TEXT,                    -- Additional context for the AI

    -- Traceability
    source_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    confidence REAL DEFAULT 0.8 CHECK (confidence >= 0 AND confidence <= 1),

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_chat_memory ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_chat_memory_conversation
    ON public.whatsapp_chat_memory(conversation_id);
CREATE INDEX IF NOT EXISTS idx_chat_memory_contact
    ON public.whatsapp_chat_memory(contact_id);
CREATE INDEX IF NOT EXISTS idx_chat_memory_org
    ON public.whatsapp_chat_memory(organization_id);
CREATE INDEX IF NOT EXISTS idx_chat_memory_type
    ON public.whatsapp_chat_memory(memory_type);

CREATE POLICY "chat_memory_select" ON public.whatsapp_chat_memory
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "chat_memory_insert" ON public.whatsapp_chat_memory
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "chat_memory_update" ON public.whatsapp_chat_memory
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "chat_memory_delete" ON public.whatsapp_chat_memory
    FOR DELETE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 2: SMART FOLLOW-UPS
-- #############################################################################
-- The crown jewel. AI detects intent from messages and schedules contextual
-- follow-ups. "Vou ver com meu esposo" → 30min later: "Conversou com ele?"
--
-- A cron job (or Vercel cron) checks every minute for pending follow-ups
-- and triggers them via the AI agent.

CREATE TABLE IF NOT EXISTS public.whatsapp_follow_ups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    instance_id UUID NOT NULL REFERENCES public.whatsapp_instances(id) ON DELETE CASCADE,

    -- When to trigger
    trigger_at TIMESTAMPTZ NOT NULL,

    -- Status
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN (
        'pending',       -- Waiting to be sent
        'sent',          -- Successfully sent
        'cancelled',     -- Cancelled (human took over, or customer replied)
        'failed',        -- Failed to send
        'skipped'        -- Skipped (customer already replied before trigger)
    )),

    -- Follow-up classification
    follow_up_type TEXT NOT NULL DEFAULT 'smart' CHECK (follow_up_type IN (
        'smart',         -- AI-detected intent-based follow-up
        'scheduled',     -- Manually scheduled by user
        'reminder',      -- Simple reminder
        'nurture',       -- Long-term nurture sequence
        'reactivation'   -- Re-engage inactive contact
    )),

    -- What triggered this follow-up
    detected_intent TEXT,             -- 'check_with_spouse', 'think_about_it', 'budget_hold', etc.
    intent_confidence REAL DEFAULT 0.8,

    -- Context for generating the follow-up message
    context JSONB DEFAULT '{}',       -- Key points from conversation, customer name, etc.
    original_customer_message TEXT,    -- The exact message that triggered this
    ai_generated_message TEXT,        -- Pre-generated message (or null = generate at send time)
    custom_instructions TEXT,         -- Extra instructions for AI when generating

    -- Traceability
    original_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    sent_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    created_by TEXT DEFAULT 'ai',     -- 'ai' or 'user:<profile_id>'

    -- Retry logic
    max_retries INTEGER DEFAULT 2,
    retry_count INTEGER DEFAULT 0,

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    sent_at TIMESTAMPTZ
);

ALTER TABLE public.whatsapp_follow_ups ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_follow_ups_pending
    ON public.whatsapp_follow_ups(trigger_at)
    WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_follow_ups_conversation
    ON public.whatsapp_follow_ups(conversation_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_org
    ON public.whatsapp_follow_ups(organization_id);
CREATE INDEX IF NOT EXISTS idx_follow_ups_status
    ON public.whatsapp_follow_ups(status);

CREATE POLICY "follow_ups_select" ON public.whatsapp_follow_ups
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "follow_ups_insert" ON public.whatsapp_follow_ups
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "follow_ups_update" ON public.whatsapp_follow_ups
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "follow_ups_delete" ON public.whatsapp_follow_ups
    FOR DELETE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 3: LABELS
-- #############################################################################
-- Labels for organizing conversations. Can be assigned manually or auto-assigned
-- by the AI based on conversation analysis.

CREATE TABLE IF NOT EXISTS public.whatsapp_labels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    name TEXT NOT NULL,
    color TEXT DEFAULT '#6366f1',        -- Hex color
    icon TEXT,                           -- Optional lucide icon name
    description TEXT,

    -- Auto-assignment (AI assigns based on these conditions)
    auto_assign BOOLEAN DEFAULT false,
    auto_assign_conditions JSONB,       -- e.g. { "intents": ["interested"], "min_score": 70 }

    -- System labels can't be deleted (hot, warm, cold, etc.)
    is_system BOOLEAN DEFAULT false,

    -- Ordering
    sort_order INTEGER DEFAULT 0,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(organization_id, name)
);

ALTER TABLE public.whatsapp_labels ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_labels_org
    ON public.whatsapp_labels(organization_id);

CREATE POLICY "labels_select" ON public.whatsapp_labels
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "labels_insert" ON public.whatsapp_labels
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "labels_update" ON public.whatsapp_labels
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "labels_delete" ON public.whatsapp_labels
    FOR DELETE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 4: CONVERSATION LABELS (Many-to-Many)
-- #############################################################################

CREATE TABLE IF NOT EXISTS public.whatsapp_conversation_labels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    label_id UUID NOT NULL REFERENCES public.whatsapp_labels(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    assigned_by TEXT DEFAULT 'ai',     -- 'ai', 'user:<profile_id>', 'auto_rule'
    reason TEXT,                        -- Why this label was assigned

    assigned_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE(conversation_id, label_id)
);

ALTER TABLE public.whatsapp_conversation_labels ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_conv_labels_conversation
    ON public.whatsapp_conversation_labels(conversation_id);
CREATE INDEX IF NOT EXISTS idx_conv_labels_label
    ON public.whatsapp_conversation_labels(label_id);

CREATE POLICY "conv_labels_select" ON public.whatsapp_conversation_labels
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "conv_labels_insert" ON public.whatsapp_conversation_labels
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "conv_labels_delete" ON public.whatsapp_conversation_labels
    FOR DELETE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 5: LEAD SCORING
-- #############################################################################
-- Automatic lead scoring based on conversation analysis.
-- Updated after every message exchange.

CREATE TABLE IF NOT EXISTS public.whatsapp_lead_scores (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE UNIQUE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,

    -- Score
    score INTEGER DEFAULT 0 CHECK (score >= 0 AND score <= 100),
    temperature TEXT DEFAULT 'cold' CHECK (temperature IN ('cold', 'warm', 'hot', 'on_fire')),

    -- Score breakdown
    factors JSONB DEFAULT '{}',
    -- Example:
    -- {
    --   "response_speed": 15,     -- How fast they reply
    --   "message_count": 10,      -- How many messages exchanged
    --   "buying_signals": 25,     -- "Quanto custa?", "Tem disponibilidade?"
    --   "engagement": 20,         -- Questions asked, details requested
    --   "objection_resolution": 10, -- Objections were addressed
    --   "intent_positive": 20     -- Positive intent signals
    -- }

    -- Buying stage
    buying_stage TEXT DEFAULT 'awareness' CHECK (buying_stage IN (
        'awareness',      -- Just discovered
        'interest',       -- Showing interest
        'consideration',  -- Comparing options
        'decision',       -- Ready to decide
        'negotiation',    -- Negotiating terms
        'closed_won',     -- Converted
        'closed_lost'     -- Lost
    )),

    -- History
    score_history JSONB DEFAULT '[]',  -- Array of { score, timestamp, reason }

    -- Timestamps
    last_calculated_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_lead_scores ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_lead_scores_org
    ON public.whatsapp_lead_scores(organization_id);
CREATE INDEX IF NOT EXISTS idx_lead_scores_temp
    ON public.whatsapp_lead_scores(temperature);
CREATE INDEX IF NOT EXISTS idx_lead_scores_score
    ON public.whatsapp_lead_scores(score DESC);

CREATE POLICY "lead_scores_select" ON public.whatsapp_lead_scores
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "lead_scores_insert" ON public.whatsapp_lead_scores
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "lead_scores_update" ON public.whatsapp_lead_scores
    FOR UPDATE USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- TABLE 6: CONVERSATION SUMMARIES
-- #############################################################################
-- AI-generated summaries after each meaningful conversation exchange.
-- This gives the human agent instant context when they take over.

CREATE TABLE IF NOT EXISTS public.whatsapp_conversation_summaries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,

    -- Summary
    summary TEXT NOT NULL,
    key_points JSONB DEFAULT '[]',       -- Array of strings: main takeaways
    next_actions JSONB DEFAULT '[]',      -- Array of strings: recommended next steps
    customer_sentiment TEXT CHECK (customer_sentiment IN (
        'very_positive', 'positive', 'neutral', 'negative', 'very_negative'
    )),

    -- What triggered this summary
    trigger_reason TEXT DEFAULT 'periodic',  -- 'periodic', 'handoff', 'follow_up', 'close'
    message_range_start UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
    message_range_end UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_conversation_summaries ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_conv_summaries_conversation
    ON public.whatsapp_conversation_summaries(conversation_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conv_summaries_org
    ON public.whatsapp_conversation_summaries(organization_id);

CREATE POLICY "conv_summaries_select" ON public.whatsapp_conversation_summaries
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

CREATE POLICY "conv_summaries_insert" ON public.whatsapp_conversation_summaries
    FOR INSERT WITH CHECK (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );


-- #############################################################################
-- ALTER: WHATSAPP AI CONFIG - New intelligence fields
-- #############################################################################

ALTER TABLE public.whatsapp_ai_config
    ADD COLUMN IF NOT EXISTS memory_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS follow_up_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS auto_label_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS lead_scoring_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS summary_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS smart_pause_enabled BOOLEAN DEFAULT true,
    ADD COLUMN IF NOT EXISTS follow_up_default_delay_minutes INTEGER DEFAULT 30,
    ADD COLUMN IF NOT EXISTS follow_up_max_per_conversation INTEGER DEFAULT 3,
    ADD COLUMN IF NOT EXISTS follow_up_quiet_hours_start TIME,
    ADD COLUMN IF NOT EXISTS follow_up_quiet_hours_end TIME;


-- #############################################################################
-- ALTER: WHATSAPP AI LOGS - New action types
-- #############################################################################

ALTER TABLE public.whatsapp_ai_logs
    DROP CONSTRAINT IF EXISTS whatsapp_ai_logs_action_check;

ALTER TABLE public.whatsapp_ai_logs
    ADD CONSTRAINT whatsapp_ai_logs_action_check CHECK (action IN (
        'replied',
        'paused',
        'resumed',
        'escalated',
        'contact_created',
        'deal_created',
        'stage_changed',
        'tag_added',
        'error',
        -- New intelligence actions
        'memory_extracted',
        'follow_up_scheduled',
        'follow_up_sent',
        'follow_up_cancelled',
        'label_assigned',
        'label_removed',
        'lead_score_updated',
        'summary_generated',
        'intent_detected',
        'smart_paused',
        'smart_resumed',
        'stage_auto_changed',
        'deal_auto_updated'
    ));


-- #############################################################################
-- TRIGGER: Auto-cancel follow-ups when customer replies
-- #############################################################################
-- If a customer sends a message, cancel any pending follow-ups for that
-- conversation (the AI will re-evaluate after processing the new message).

CREATE OR REPLACE FUNCTION public.auto_cancel_follow_ups_on_reply()
RETURNS TRIGGER AS $$
BEGIN
    -- Only for incoming messages (not from us)
    IF NOT NEW.from_me THEN
        UPDATE public.whatsapp_follow_ups
        SET
            status = 'skipped',
            updated_at = NOW()
        WHERE conversation_id = NEW.conversation_id
          AND status = 'pending';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER trg_auto_cancel_follow_ups
    AFTER INSERT ON public.whatsapp_messages
    FOR EACH ROW
    EXECUTE FUNCTION public.auto_cancel_follow_ups_on_reply();


-- #############################################################################
-- SEED: Default system labels
-- #############################################################################
-- These get created per-organization when the feature is first used.
-- We'll handle this in the application code instead of SQL to avoid
-- needing to know the organization_id at migration time.

-- Function to create default labels for an organization
CREATE OR REPLACE FUNCTION public.create_default_whatsapp_labels(org_id UUID)
RETURNS VOID AS $$
BEGIN
    INSERT INTO public.whatsapp_labels (organization_id, name, color, icon, is_system, sort_order, auto_assign, description)
    VALUES
        (org_id, 'Quente',       '#ef4444', 'flame',       true, 1, true,  'Lead muito interessado, alta probabilidade de conversão'),
        (org_id, 'Morno',        '#f59e0b', 'thermometer', true, 2, true,  'Lead com interesse moderado'),
        (org_id, 'Frio',         '#3b82f6', 'snowflake',   true, 3, true,  'Lead com pouco interesse ou contato inicial'),
        (org_id, 'Interessado',  '#10b981', 'star',        true, 4, true,  'Demonstrou interesse ativo em produto/serviço'),
        (org_id, 'Objeção',      '#f97316', 'shield',      true, 5, true,  'Levantou objeções ou preocupações'),
        (org_id, 'Aguardando',   '#8b5cf6', 'clock',       true, 6, true,  'Aguardando resposta ou decisão do cliente'),
        (org_id, 'Negociando',   '#06b6d4', 'handshake',   true, 7, true,  'Em fase de negociação ativa'),
        (org_id, 'Fechado',      '#22c55e', 'check-circle',true, 8, false, 'Negócio fechado/convertido'),
        (org_id, 'Perdido',      '#6b7280', 'x-circle',    true, 9, false, 'Lead perdido ou desistiu')
    ON CONFLICT (organization_id, name) DO NOTHING;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- #############################################################################
-- REALTIME: Enable for new tables
-- #############################################################################

ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_follow_ups;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_conversation_labels;
ALTER PUBLICATION supabase_realtime ADD TABLE public.whatsapp_lead_scores;


-- Migration: 20260304000000_evolution_api_migration.sql
-- =============================================================================
-- EVOLUTION API MIGRATION - FullHouse CRM
-- =============================================================================
--
-- Migrates from Z-API to Evolution API for WhatsApp integration.
--
-- Changes:
-- 1. Add Evolution API config to organization_settings
-- 2. Remove Z-API columns from organization_settings
-- 3. Rename zapi_message_id → evolution_message_id
-- 4. Add evolution_instance_name to whatsapp_instances
-- 5. Expand AI log action types
-- =============================================================================

-- 1. Add Evolution API settings to organization_settings
ALTER TABLE public.organization_settings
    ADD COLUMN IF NOT EXISTS evolution_api_url TEXT,
    ADD COLUMN IF NOT EXISTS evolution_api_key TEXT;

-- 2. Remove Z-API-specific columns from organization_settings
ALTER TABLE public.organization_settings
    DROP COLUMN IF EXISTS zapi_instance_id,
    DROP COLUMN IF EXISTS zapi_token,
    DROP COLUMN IF EXISTS zapi_client_token;

-- 3. Rename zapi_message_id to evolution_message_id in whatsapp_messages
ALTER TABLE public.whatsapp_messages
    RENAME COLUMN zapi_message_id TO evolution_message_id;

-- 4. Update index for the renamed column
DROP INDEX IF EXISTS idx_whatsapp_messages_zapi_id;
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_evolution_id
    ON public.whatsapp_messages(evolution_message_id);

-- 5. Add evolution_instance_name to whatsapp_instances
-- This is the instance name used in Evolution API URL paths.
ALTER TABLE public.whatsapp_instances
    ADD COLUMN IF NOT EXISTS evolution_instance_name TEXT;

-- 6. Expand AI log action types (the intelligence migration added actions
--    that weren't in the original CHECK constraint)
ALTER TABLE public.whatsapp_ai_logs
    DROP CONSTRAINT IF EXISTS whatsapp_ai_logs_action_check;
ALTER TABLE public.whatsapp_ai_logs
    ADD CONSTRAINT whatsapp_ai_logs_action_check CHECK (
        action IN (
            'replied', 'paused', 'resumed', 'escalated',
            'contact_created', 'deal_created', 'stage_changed',
            'tag_added', 'error', 'memory_extracted',
            'follow_up_scheduled', 'follow_up_sent', 'follow_up_cancelled',
            'label_assigned', 'label_removed', 'lead_score_updated',
            'summary_generated', 'intent_detected', 'smart_paused',
            'smart_resumed', 'stage_auto_changed', 'deal_auto_updated'
        )
    );


-- Migration: 20260318000000_reservas_schema_base.sql
-- ================================================================
-- Full House Reservas — Migration Completa
-- Cole este SQL no SQL Editor do Supabase e clique em "Run"
-- URL: https://supabase.com/dashboard/project/bqroijjherbnhsdsnaor/sql/new
-- ================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  address TEXT,
  phone TEXT,
  image_url TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS environments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  capacity INT NOT NULL DEFAULT 50,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS time_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  day_of_week INT NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
  open_time TIME NOT NULL,
  close_time TIME NOT NULL,
  slot_interval_minutes INT DEFAULT 30,
  max_pax_per_slot INT NOT NULL DEFAULT 50,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS reservation_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID UNIQUE REFERENCES units(id) ON DELETE CASCADE,
  min_advance_hours INT DEFAULT 2,
  max_advance_days INT DEFAULT 60,
  tolerance_minutes INT DEFAULT 30,
  min_pax INT DEFAULT 1,
  max_pax INT DEFAULT 20,
  custom_fields JSONB DEFAULT '[]',
  cancellation_policy TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS date_blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  block_date DATE NOT NULL,
  start_time TIME,
  end_time TIME,
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id),
  environment_id UUID REFERENCES environments(id),
  customer_id UUID REFERENCES customers(id),
  reservation_date DATE NOT NULL,
  reservation_time TIME NOT NULL,
  pax INT NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending','confirmed','seated','no_show','cancelled')),
  custom_data JSONB DEFAULT '{}',
  confirmation_code TEXT UNIQUE,
  notes TEXT,
  source TEXT DEFAULT 'online',
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE OR REPLACE FUNCTION generate_confirmation_code()
RETURNS TEXT AS $$
DECLARE
  chars TEXT := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code TEXT := 'FH-';
  i INT;
BEGIN
  FOR i IN 1..6 LOOP
    code := code || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  END LOOP;
  RETURN code;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION set_confirmation_code()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.confirmation_code IS NULL THEN
    LOOP
      NEW.confirmation_code := generate_confirmation_code();
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM reservations WHERE confirmation_code = NEW.confirmation_code
      );
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_set_confirmation_code ON reservations;
CREATE TRIGGER tr_set_confirmation_code
  BEFORE INSERT ON reservations
  FOR EACH ROW EXECUTE FUNCTION set_confirmation_code();

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_reservations_updated_at ON reservations;
CREATE TRIGGER tr_reservations_updated_at
  BEFORE UPDATE ON reservations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TABLE IF NOT EXISTS webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT,
  events TEXT[] NOT NULL DEFAULT '{}',
  is_active BOOLEAN DEFAULT true,
  last_status INT,
  last_triggered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS webhook_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  webhook_id UUID REFERENCES webhooks(id) ON DELETE CASCADE,
  reservation_id UUID REFERENCES reservations(id) ON DELETE SET NULL,
  event TEXT NOT NULL,
  payload JSONB,
  response_status INT,
  response_body TEXT,
  triggered_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS follow_up_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  unit_id UUID REFERENCES units(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  trigger_event TEXT NOT NULL,
  offset_minutes INT NOT NULL DEFAULT 0,
  channel TEXT NOT NULL DEFAULT 'whatsapp',
  message_template TEXT NOT NULL,
  is_active BOOLEAN DEFAULT true
);

CREATE TABLE IF NOT EXISTS reminder_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID REFERENCES reservations(id) ON DELETE CASCADE,
  rule_id UUID REFERENCES follow_up_rules(id) ON DELETE CASCADE,
  channel TEXT,
  status TEXT DEFAULT 'pending',
  sent_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS admin_users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT DEFAULT 'operator' CHECK (role IN ('admin','manager','operator')),
  unit_ids UUID[],
  created_at TIMESTAMPTZ DEFAULT now()
);

-- SEED
INSERT INTO units (name, slug, address, phone) VALUES
  ('Full House Boa Vista', 'boa-vista', 'Rua da Boa Vista, 123 - Niterói, RJ', '(21) 99000-0001'),
  ('Full House Colubandê', 'colubande', 'Av. Colubandê, 456 - São Gonçalo, RJ', '(21) 99000-0002'),
  ('Full House Araruama', 'araruama', 'Rua Principal, 789 - Araruama, RJ', '(22) 99000-0003'),
  ('Full House Niterói', 'niteroi', 'Rua Icaraí, 321 - Niterói, RJ', '(21) 99000-0004')
ON CONFLICT (slug) DO NOTHING;

INSERT INTO environments (unit_id, name, capacity)
SELECT id, 'Salão Principal', 80 FROM units
ON CONFLICT DO NOTHING;

INSERT INTO environments (unit_id, name, capacity)
SELECT id, 'Espaço Família', 40 FROM units
ON CONFLICT DO NOTHING;

INSERT INTO time_slots (unit_id, day_of_week, open_time, close_time, slot_interval_minutes, max_pax_per_slot)
SELECT u.id, d.day, '18:00'::time, '22:00'::time, 30, 60
FROM units u
CROSS JOIN (VALUES (5), (6), (0)) AS d(day)
ON CONFLICT DO NOTHING;

INSERT INTO reservation_rules (unit_id, min_advance_hours, max_advance_days, tolerance_minutes, min_pax, max_pax, cancellation_policy)
SELECT id, 2, 60, 30, 1, 20, 'A reserva pode ser cancelada com até 4 horas de antecedência.'
FROM units
ON CONFLICT (unit_id) DO NOTHING;

-- RLS
ALTER TABLE units ENABLE ROW LEVEL SECURITY;
ALTER TABLE environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE time_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservation_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE date_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE follow_up_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_users ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_units') THEN
    CREATE POLICY "public_read_units" ON units FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_environments') THEN
    CREATE POLICY "public_read_environments" ON environments FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_time_slots') THEN
    CREATE POLICY "public_read_time_slots" ON time_slots FOR SELECT USING (is_active = true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_reservation_rules') THEN
    CREATE POLICY "public_read_reservation_rules" ON reservation_rules FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_insert_customers') THEN
    CREATE POLICY "public_insert_customers" ON customers FOR INSERT WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_customers') THEN
    CREATE POLICY "public_read_customers" ON customers FOR SELECT USING (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_insert_reservations') THEN
    CREATE POLICY "public_insert_reservations" ON reservations FOR INSERT WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'public_read_reservations') THEN
    CREATE POLICY "public_read_reservations" ON reservations FOR SELECT USING (true);
  END IF;
  -- Service full access
  CREATE POLICY "service_all_units" ON units FOR ALL USING (true); EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Simpler approach for service policies
DO $$ 
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['units','environments','time_slots','reservation_rules','date_blocks','reservations','customers','webhooks','webhook_logs','follow_up_rules','reminder_logs','admin_users'] LOOP
    BEGIN
      EXECUTE format('CREATE POLICY "svc_all_%s" ON %I FOR ALL USING (true)', tbl, tbl);
    EXCEPTION WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;

-- INDEXES
CREATE INDEX IF NOT EXISTS idx_reservations_date ON reservations(reservation_date);
CREATE INDEX IF NOT EXISTS idx_reservations_unit_date ON reservations(unit_id, reservation_date);
CREATE INDEX IF NOT EXISTS idx_reservations_status ON reservations(status);
CREATE INDEX IF NOT EXISTS idx_reservations_code ON reservations(confirmation_code);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_webhook_logs_webhook ON webhook_logs(webhook_id);

-- Verify
SELECT 'Migration complete!' as status, count(*) as units_count FROM units;
-- ================================================================
-- Migration 002: User role update + Push Subscriptions
-- ================================================================

-- 1. Update admin_users role constraint to include 'viewer'
ALTER TABLE admin_users DROP CONSTRAINT IF EXISTS admin_users_role_check;
ALTER TABLE admin_users ADD CONSTRAINT admin_users_role_check 
  CHECK (role IN ('admin','manager','operator','viewer'));

-- 2. Push subscriptions table for PWA notifications
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_user_id UUID REFERENCES admin_users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  CREATE POLICY "svc_all_push_subscriptions" ON push_subscriptions FOR ALL USING (true);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_push_subs_admin_user ON push_subscriptions(admin_user_id);

SELECT 'Migration 002 complete!' as status;
-- ================================================================
-- Migration 003: Ajustes para Environments e novas funcionalidades
-- Cole no SQL Editor: https://supabase.com/dashboard/project/bqroijjherbnhsdsnaor/sql/new
-- ================================================================

-- 1. Adicionar colunas que faltam na tabela environments
ALTER TABLE environments
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ DEFAULT now();

-- 2. Renomear capacity -> max_capacity para consistência
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'environments' AND column_name = 'capacity'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'environments' AND column_name = 'max_capacity'
  ) THEN
    ALTER TABLE environments RENAME COLUMN capacity TO max_capacity;
  END IF;
END $$;

-- 3. Garantir RLS desabilitado para acesso admin (as tabelas já devem estar sem RLS)
-- Se precisar habilitar RLS no futuro, adicione policies aqui.


-- Migration: 20260318000001_reservas_triggers.sql
-- ================================================================
-- CRM Database Unification & Triggers
-- ================================================================

-- 1. Bridge the isolated Units directly to the CRM Organizations
ALTER TABLE units ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE;

-- 2. Inject CRM contact mapping into Reservations natively
ALTER TABLE reservations ADD COLUMN IF NOT EXISTS contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_reservations_contact_id ON reservations(contact_id);

-- 3. Trigger that auto-syncs or creates the Contact Lead on the CRM when a reservation becomes confirmed
CREATE OR REPLACE FUNCTION sync_reservation_to_crm_contact() RETURNS TRIGGER AS $$
DECLARE
  v_phone TEXT;
  v_org_id UUID;
  v_name TEXT;
  v_contact_id UUID;
BEGIN
  -- Fetch the customer and the organization details linked to the event
  SELECT phone, name INTO v_phone, v_name FROM customers WHERE id = NEW.customer_id;
  SELECT organization_id INTO v_org_id FROM units WHERE id = NEW.unit_id;
  
  IF v_org_id IS NOT NULL AND v_phone IS NOT NULL THEN
     -- Check if this Contact already exists via the WhatsApp / CRM platform
     SELECT id INTO v_contact_id FROM contacts WHERE phone = v_phone AND organization_id = v_org_id LIMIT 1;
     
     IF v_contact_id IS NULL THEN
        INSERT INTO contacts (organization_id, phone, name, stage, temperature, lead_source)
        VALUES (v_org_id, v_phone, v_name, 'CUSTOMER', 'warm', 'reservation_system')
        RETURNING id INTO v_contact_id;
     ELSE
        UPDATE contacts 
        SET stage = 'CUSTOMER', 
            temperature = 'warm', 
            last_interaction = now() 
        WHERE id = v_contact_id;
     END IF;
     
     NEW.contact_id := v_contact_id;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS tr_sync_reservation_contact ON reservations;
CREATE TRIGGER tr_sync_reservation_contact
BEFORE INSERT OR UPDATE OF status ON reservations
FOR EACH ROW
WHEN (NEW.status = 'confirmed')
EXECUTE FUNCTION sync_reservation_to_crm_contact();


-- Migration: 20260331000000_whitelabel_foundation.sql
-- =============================================================================
-- WHITE-LABEL FOUNDATION
-- =============================================================================

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS legal_name TEXT,
  ADD COLUMN IF NOT EXISTS setup_completed_at TIMESTAMPTZ;

UPDATE public.organizations
SET slug = regexp_replace(
  regexp_replace(lower(unaccent(coalesce(name, 'crm'))), '[^a-z0-9]+', '-', 'g'),
  '(^-+|-+$)',
  '',
  'g'
)
WHERE slug IS NULL OR btrim(slug) = '';

CREATE UNIQUE INDEX IF NOT EXISTS organizations_slug_unique
  ON public.organizations (slug)
  WHERE deleted_at IS NULL AND slug IS NOT NULL;

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS brand_name TEXT,
  ADD COLUMN IF NOT EXISTS brand_logo_url TEXT,
  ADD COLUMN IF NOT EXISTS brand_tagline TEXT,
  ADD COLUMN IF NOT EXISTS brand_primary_color TEXT DEFAULT '#16a34a',
  ADD COLUMN IF NOT EXISTS brand_accent_color TEXT DEFAULT '#0f172a',
  ADD COLUMN IF NOT EXISTS support_email TEXT,
  ADD COLUMN IF NOT EXISTS support_phone TEXT,
  ADD COLUMN IF NOT EXISTS reservation_url TEXT,
  ADD COLUMN IF NOT EXISTS ai_assistant_name TEXT DEFAULT 'CRM Pilot',
  ADD COLUMN IF NOT EXISTS ai_assistant_role TEXT DEFAULT 'Assistente comercial',
  ADD COLUMN IF NOT EXISTS owner_name TEXT,
  ADD COLUMN IF NOT EXISTS owner_email TEXT,
  ADD COLUMN IF NOT EXISTS owner_phone TEXT,
  ADD COLUMN IF NOT EXISTS default_locale TEXT DEFAULT 'pt-BR',
  ADD COLUMN IF NOT EXISTS timezone TEXT DEFAULT 'America/Sao_Paulo',
  ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN NOT NULL DEFAULT false;

UPDATE public.organization_settings s
SET
  brand_name = COALESCE(NULLIF(s.brand_name, ''), o.name),
  owner_email = COALESCE(NULLIF(s.owner_email, ''), NULL),
  updated_at = now()
FROM public.organizations o
WHERE o.id = s.organization_id
  AND (s.brand_name IS NULL OR btrim(s.brand_name) = '');

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paused_reason TEXT,
  ADD COLUMN IF NOT EXISTS last_sign_in_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;

UPDATE public.profiles
SET status = 'active'
WHERE status IS NULL OR btrim(status) = '';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'profiles_status_check'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_status_check
      CHECK (status IN ('active', 'paused', 'invited'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.admin_impersonation_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  admin_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  target_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  target_email TEXT,
  reason TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_impersonation_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage impersonation logs" ON public.admin_impersonation_logs;
CREATE POLICY "Admins can manage impersonation logs"
  ON public.admin_impersonation_logs
  FOR ALL
  TO authenticated
  USING (
    auth.uid() IN (
      SELECT id
      FROM public.profiles
      WHERE organization_id = admin_impersonation_logs.organization_id
        AND role = 'admin'
    )
  )
  WITH CHECK (
    auth.uid() IN (
      SELECT id
      FROM public.profiles
      WHERE organization_id = admin_impersonation_logs.organization_id
        AND role = 'admin'
    )
  );


-- Migration: 20260331010000_tenant_operation_profiles.sql
-- =============================================================================
-- TENANT OPERATION PROFILES
-- =============================================================================

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS tenant_profile TEXT NOT NULL DEFAULT 'whitelabel',
  ADD COLUMN IF NOT EXISTS reservation_integration_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reservation_supabase_url TEXT,
  ADD COLUMN IF NOT EXISTS reservation_supabase_key TEXT,
  ADD COLUMN IF NOT EXISTS reservation_webhook_secret TEXT,
  ADD COLUMN IF NOT EXISTS pipeline_snapshot JSONB,
  ADD COLUMN IF NOT EXISTS pipeline_snapshot_updated_at TIMESTAMPTZ;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'organization_settings_tenant_profile_check'
  ) THEN
    ALTER TABLE public.organization_settings
      ADD CONSTRAINT organization_settings_tenant_profile_check
      CHECK (tenant_profile IN ('whitelabel', 'fullhouse'));
  END IF;
END $$;

UPDATE public.organization_settings
SET
  reservation_integration_enabled = true,
  updated_at = now()
WHERE COALESCE(reservation_integration_enabled, false) = false
  AND (
    NULLIF(btrim(COALESCE(reservation_supabase_url, '')), '') IS NOT NULL
    OR NULLIF(btrim(COALESCE(reservation_url, '')), '') IS NOT NULL
  );

UPDATE public.organization_settings s
SET
  tenant_profile = 'fullhouse',
  updated_at = now()
FROM public.organizations o
WHERE o.id = s.organization_id
  AND s.tenant_profile <> 'fullhouse'
  AND (
    lower(COALESCE(s.brand_name, '')) LIKE '%fullhouse%'
    OR lower(COALESCE(o.name, '')) LIKE '%fullhouse%'
    OR lower(COALESCE(s.reservation_url, '')) LIKE '%fullhouse%'
  );

WITH board_snapshots AS (
  SELECT
    b.organization_id,
    jsonb_agg(
      jsonb_build_object(
        'id', b.id,
        'key', b.key,
        'name', b.name,
        'description', b.description,
        'linkedLifecycleStage', b.linked_lifecycle_stage,
        'nextBoardId', b.next_board_id,
        'wonStageId', b.won_stage_id,
        'lostStageId', b.lost_stage_id,
        'wonStayInStage', COALESCE(b.won_stay_in_stage, false),
        'lostStayInStage', COALESCE(b.lost_stay_in_stage, false),
        'defaultProductId', b.default_product_id,
        'template', b.template,
        'goal', CASE
          WHEN b.goal_description IS NULL
            AND b.goal_kpi IS NULL
            AND b.goal_target_value IS NULL
            AND b.goal_type IS NULL
            THEN NULL
          ELSE jsonb_strip_nulls(jsonb_build_object(
            'description', b.goal_description,
            'kpi', b.goal_kpi,
            'targetValue', b.goal_target_value,
            'type', b.goal_type
          ))
        END,
        'agentPersona', CASE
          WHEN b.agent_name IS NULL
            AND b.agent_role IS NULL
            AND b.agent_behavior IS NULL
            THEN NULL
          ELSE jsonb_strip_nulls(jsonb_build_object(
            'name', b.agent_name,
            'role', b.agent_role,
            'behavior', b.agent_behavior
          ))
        END,
        'entryTrigger', b.entry_trigger,
        'stages', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', bs.id,
              'label', COALESCE(bs.label, bs.name),
              'color', bs.color,
              'linkedLifecycleStage', bs.linked_lifecycle_stage
            )
            ORDER BY bs."order"
          )
          FROM public.board_stages bs
          WHERE bs.board_id = b.id
        ), '[]'::jsonb)
      )
      ORDER BY b.position, b.created_at
    ) AS boards_json
  FROM public.boards b
  GROUP BY b.organization_id
)
UPDATE public.organization_settings s
SET
  pipeline_snapshot = jsonb_build_object(
    'version', 1,
    'source', 'migration',
    'savedAt', now(),
    'boards', COALESCE(bs.boards_json, '[]'::jsonb)
  ),
  pipeline_snapshot_updated_at = now(),
  updated_at = now()
FROM board_snapshots bs
WHERE bs.organization_id = s.organization_id
  AND s.pipeline_snapshot IS NULL;

UPDATE public.organization_settings
SET
  pipeline_snapshot = jsonb_build_object(
    'version', 1,
    'source', 'migration',
    'savedAt', now(),
    'boards', '[]'::jsonb
  ),
  pipeline_snapshot_updated_at = COALESCE(pipeline_snapshot_updated_at, now()),
  updated_at = now()
WHERE pipeline_snapshot IS NULL;


-- Migration: 20260425000000_pole_audit_system.sql
-- =============================================================================
-- POLE AUDIT SYSTEM (University Niche)
-- =============================================================================
-- Purpose: Store AI-generated audits for each WhatsApp pole (instance).
-- Segmented by instance_id to allow per-pole analysis.

CREATE TABLE IF NOT EXISTS public.whatsapp_pole_audits (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    instance_id UUID NOT NULL REFERENCES public.whatsapp_instances(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
    
    -- Audit Period
    audit_date DATE NOT NULL DEFAULT CURRENT_DATE,
    
    -- AI Analysis Results
    quality_score INTEGER CHECK (quality_score BETWEEN 0 AND 100),
    avg_response_time_minutes DECIMAL(10,2),
    
    -- Structured Insights
    main_bottlenecks JSONB DEFAULT '[]'::jsonb, -- List of identified issues (e.g., "slow reply", "no price mention")
    positive_points JSONB DEFAULT '[]'::jsonb,
    conversion_opportunities JSONB DEFAULT '[]'::jsonb,
    
    -- Descriptive AI Feedback
    summary_report TEXT,
    action_plan TEXT,
    
    -- Metadata
    analyzed_messages_count INTEGER,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index for fast lookup by pole and date
CREATE INDEX IF NOT EXISTS idx_pole_audits_instance_date 
    ON public.whatsapp_pole_audits(instance_id, audit_date DESC);

-- RLS: Organization members can see audits
ALTER TABLE public.whatsapp_pole_audits ENABLE ROW LEVEL SECURITY;

CREATE POLICY "whatsapp_pole_audits_select" ON public.whatsapp_pole_audits
    FOR SELECT USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles WHERE id = auth.uid()
        )
    );

-- Only admins/agency can insert/update (backend will handle this via service role usually, but for local testing: )
CREATE POLICY "whatsapp_pole_audits_all_admin" ON public.whatsapp_pole_audits
    FOR ALL USING (
        organization_id IN (
            SELECT organization_id FROM public.profiles 
            WHERE id = auth.uid() AND role = 'admin'
        )
    );

-- =============================================================================
-- UPDATE PROFILES WITH AGENCY ROLE
-- =============================================================================
-- Adding 'agency' to allowed roles if not already there (logic depends on how roles are handled)
-- For now, let's just make sure we can distinguish the agency owner.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_agency_owner BOOLEAN DEFAULT false;


