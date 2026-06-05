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
