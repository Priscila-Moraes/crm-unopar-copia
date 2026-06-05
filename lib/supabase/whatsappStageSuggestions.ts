import type { SupabaseClient } from '@supabase/supabase-js';
import type { WhatsAppStageSuggestion } from '@/types/whatsapp';

function isMissingTableError(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(
    error?.code === '42P01'
      || error?.code === 'PGRST205'
      || error?.message?.toLowerCase().includes('whatsapp_stage_suggestions'),
  );
}

export async function getLatestPendingStageSuggestion(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<WhatsAppStageSuggestion | null> {
  const { data, error } = await supabase
    .from('whatsapp_stage_suggestions')
    .select('*, board:boards(id, name), to_stage:board_stages!whatsapp_stage_suggestions_to_stage_id_fkey(id, label, order)')
    .eq('conversation_id', conversationId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
  return data ?? null;
}

export async function createStageSuggestion(
  supabase: SupabaseClient,
  input: {
    conversation_id: string;
    organization_id: string;
    deal_id?: string | null;
    board_id: string;
    from_stage_id?: string | null;
    to_stage_id: string;
    to_stage_label: string;
    confidence: number;
    reason?: string | null;
    source_message_id?: string | null;
  },
): Promise<WhatsAppStageSuggestion | null> {
  const now = new Date().toISOString();
  const supersede = await supabase
    .from('whatsapp_stage_suggestions')
    .update({ status: 'superseded', updated_at: now })
    .eq('conversation_id', input.conversation_id)
    .eq('status', 'pending');

  if (supersede.error) {
    if (isMissingTableError(supersede.error)) return null;
    throw supersede.error;
  }

  const { data, error } = await supabase
    .from('whatsapp_stage_suggestions')
    .insert({
      ...input,
      confidence: Math.max(0, Math.min(1, input.confidence)),
      created_by: 'ai',
      updated_at: now,
    })
    .select('*, board:boards(id, name), to_stage:board_stages!whatsapp_stage_suggestions_to_stage_id_fkey(id, label, order)')
    .single();

  if (error) {
    if (isMissingTableError(error)) return null;
    throw error;
  }
  return data ?? null;
}
