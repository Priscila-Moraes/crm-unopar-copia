-- UNOPAR maturity layer inspired by the Clara/Talk The Talk CRM.
-- Adds persistent AI copilot stage suggestions, operational intelligence,
-- and configurable internal contacts excluded from manager analysis.

ALTER TABLE public.whatsapp_ai_config
  ADD COLUMN IF NOT EXISTS reply_mode TEXT NOT NULL DEFAULT 'copilot';

ALTER TABLE public.whatsapp_ai_config
  ADD COLUMN IF NOT EXISTS stage_move_mode TEXT NOT NULL DEFAULT 'auto_move';

ALTER TABLE public.whatsapp_ai_config
  ADD COLUMN IF NOT EXISTS stage_move_min_confidence NUMERIC(5,4) NOT NULL DEFAULT 0.85;

ALTER TABLE public.whatsapp_ai_config
  DROP CONSTRAINT IF EXISTS whatsapp_ai_config_reply_mode_check;

ALTER TABLE public.whatsapp_ai_config
  ADD CONSTRAINT whatsapp_ai_config_reply_mode_check
  CHECK (reply_mode IN ('disabled', 'copilot', 'auto_reply'));

ALTER TABLE public.whatsapp_ai_config
  DROP CONSTRAINT IF EXISTS whatsapp_ai_config_stage_move_mode_check;

ALTER TABLE public.whatsapp_ai_config
  ADD CONSTRAINT whatsapp_ai_config_stage_move_mode_check
  CHECK (stage_move_mode IN ('suggest_only', 'auto_move'));

CREATE TABLE IF NOT EXISTS public.whatsapp_stage_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  deal_id UUID REFERENCES public.deals(id) ON DELETE SET NULL,
  board_id UUID NOT NULL REFERENCES public.boards(id) ON DELETE CASCADE,
  from_stage_id UUID REFERENCES public.board_stages(id) ON DELETE SET NULL,
  to_stage_id UUID NOT NULL REFERENCES public.board_stages(id) ON DELETE CASCADE,
  to_stage_label TEXT NOT NULL,
  confidence NUMERIC(5,4) NOT NULL DEFAULT 0,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'dismissed', 'superseded')),
  source_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL DEFAULT 'ai',
  resolved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_stage_suggestions ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_stage_suggestions_conversation
  ON public.whatsapp_stage_suggestions(conversation_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_stage_suggestions_org
  ON public.whatsapp_stage_suggestions(organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_whatsapp_stage_suggestions_board
  ON public.whatsapp_stage_suggestions(board_id, status);

DROP POLICY IF EXISTS "whatsapp_stage_suggestions_select" ON public.whatsapp_stage_suggestions;
DROP POLICY IF EXISTS "whatsapp_stage_suggestions_insert" ON public.whatsapp_stage_suggestions;
DROP POLICY IF EXISTS "whatsapp_stage_suggestions_update" ON public.whatsapp_stage_suggestions;

CREATE POLICY "whatsapp_stage_suggestions_select" ON public.whatsapp_stage_suggestions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_stage_suggestions.organization_id
        AND role IN ('admin', 'gestor', 'vendedor', 'cliente')
    )
  );

CREATE POLICY "whatsapp_stage_suggestions_insert" ON public.whatsapp_stage_suggestions
  FOR INSERT WITH CHECK (
    organization_id IN (
      SELECT organization_id FROM public.profiles WHERE id = auth.uid()
    )
  );

CREATE POLICY "whatsapp_stage_suggestions_update" ON public.whatsapp_stage_suggestions
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_stage_suggestions.organization_id
        AND role IN ('admin', 'gestor', 'vendedor')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_stage_suggestions.organization_id
        AND role IN ('admin', 'gestor', 'vendedor')
    )
  );

CREATE TABLE IF NOT EXISTS public.whatsapp_operational_intelligence (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.whatsapp_conversations(id) ON DELETE CASCADE UNIQUE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES public.contacts(id) ON DELETE SET NULL,
  lead_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  sales_profile JSONB NOT NULL DEFAULT '{}'::jsonb,
  pipeline_decision JSONB NOT NULL DEFAULT '{}'::jsonb,
  learned_patterns JSONB NOT NULL DEFAULT '[]'::jsonb,
  confidence NUMERIC(5,4) NOT NULL DEFAULT 0,
  last_source_message_id UUID REFERENCES public.whatsapp_messages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_operational_intelligence ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_operational_intelligence_conversation
  ON public.whatsapp_operational_intelligence(conversation_id);

CREATE INDEX IF NOT EXISTS idx_whatsapp_operational_intelligence_org
  ON public.whatsapp_operational_intelligence(organization_id, updated_at DESC);

DROP POLICY IF EXISTS "whatsapp_operational_intelligence_select" ON public.whatsapp_operational_intelligence;
DROP POLICY IF EXISTS "whatsapp_operational_intelligence_insert" ON public.whatsapp_operational_intelligence;
DROP POLICY IF EXISTS "whatsapp_operational_intelligence_update" ON public.whatsapp_operational_intelligence;

CREATE POLICY "whatsapp_operational_intelligence_select" ON public.whatsapp_operational_intelligence
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_operational_intelligence.organization_id
    )
  );

CREATE POLICY "whatsapp_operational_intelligence_insert" ON public.whatsapp_operational_intelligence
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_operational_intelligence.organization_id
        AND role IN ('admin', 'gestor', 'vendedor')
    )
  );

CREATE POLICY "whatsapp_operational_intelligence_update" ON public.whatsapp_operational_intelligence
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_operational_intelligence.organization_id
        AND role IN ('admin', 'gestor', 'vendedor')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_operational_intelligence.organization_id
        AND role IN ('admin', 'gestor', 'vendedor')
    )
  );

CREATE TABLE IF NOT EXISTS public.whatsapp_internal_contacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT,
  match_pattern TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE public.whatsapp_internal_contacts ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_whatsapp_internal_contacts_org
  ON public.whatsapp_internal_contacts(organization_id, active);

DROP POLICY IF EXISTS "whatsapp_internal_contacts_select" ON public.whatsapp_internal_contacts;
DROP POLICY IF EXISTS "whatsapp_internal_contacts_write" ON public.whatsapp_internal_contacts;

CREATE POLICY "whatsapp_internal_contacts_select" ON public.whatsapp_internal_contacts
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_internal_contacts.organization_id
    )
  );

CREATE POLICY "whatsapp_internal_contacts_write" ON public.whatsapp_internal_contacts
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_internal_contacts.organization_id
        AND role IN ('admin', 'gestor')
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE id = auth.uid()
        AND organization_id = whatsapp_internal_contacts.organization_id
        AND role IN ('admin', 'gestor')
    )
  );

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
    'memory_extracted',
    'follow_up_scheduled',
    'follow_up_sent',
    'follow_up_cancelled',
    'follow_up_chained',
    'label_assigned',
    'label_removed',
    'lead_score_updated',
    'summary_generated',
    'intent_detected',
    'smart_paused',
    'smart_resumed',
    'stage_auto_changed',
    'deal_auto_updated',
    'custom_fields_updated',
    'follow_up_chain_stopped',
    'stage_suggestion_created',
    'stage_suggestion_accepted',
    'stage_suggestion_dismissed'
  ));
