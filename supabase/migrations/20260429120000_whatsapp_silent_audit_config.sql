-- Keep WhatsApp AI analysis separate from customer-facing replies.
-- monitor_only lets the AI read conversations and update CRM/pipeline data
-- without sending messages to the student.

ALTER TABLE public.whatsapp_ai_config
    ADD COLUMN IF NOT EXISTS monitor_only BOOLEAN DEFAULT false,
    ADD COLUMN IF NOT EXISTS follow_up_sequence JSONB DEFAULT '[]'::jsonb;
