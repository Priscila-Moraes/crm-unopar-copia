import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { getConversation, insertAILog } from '@/lib/supabase/whatsapp';

type Params = { params: Promise<{ id: string; suggestionId: string }> };

async function getProfile(supabase: SupabaseClient, userId: string) {
  const { data } = await supabase
    .from('profiles')
    .select('organization_id, role')
    .eq('id', userId)
    .maybeSingle();
  return data;
}

async function getOptionalClientBoardId(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('client_board_id')
    .eq('id', userId)
    .maybeSingle();

  if (error) return null;
  return typeof data?.client_board_id === 'string' ? data.client_board_id : null;
}

export async function POST(_request: Request, { params }: Params) {
  const { id: conversationId, suggestionId } = await params;
  const supabase = await createClient();
  const admin = createStaticAdminClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const profile = await getProfile(admin, user.id);
  if (!profile?.organization_id) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  }

  const conversation = await getConversation(admin, conversationId);
  if (!conversation || conversation.organization_id !== profile.organization_id) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  const { data: suggestion, error: suggestionError } = await admin
    .from('whatsapp_stage_suggestions')
    .select('*')
    .eq('id', suggestionId)
    .eq('conversation_id', conversationId)
    .eq('organization_id', profile.organization_id)
    .eq('status', 'pending')
    .maybeSingle();

  if (suggestionError) {
    return NextResponse.json({ error: suggestionError.message }, { status: 500 });
  }
  if (!suggestion) {
    return NextResponse.json({ error: 'Sugestão não encontrada ou já resolvida.' }, { status: 404 });
  }

  if (profile.role === 'cliente') {
    const clientBoardId = await getOptionalClientBoardId(admin, user.id);
    if (clientBoardId && clientBoardId !== suggestion.board_id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  const now = new Date().toISOString();
  const { data: resolvedSuggestion, error } = await admin
    .from('whatsapp_stage_suggestions')
    .update({
      status: 'dismissed',
      resolved_by: user.id,
      resolved_at: now,
      updated_at: now,
    })
    .eq('id', suggestion.id)
    .eq('status', 'pending')
    .select('id, status')
    .single();

  if (error || !resolvedSuggestion) {
    return NextResponse.json(
      { error: error?.message || 'Não foi possível ignorar a sugestão.' },
      { status: 500 },
    );
  }

  await insertAILog(admin, {
    conversation_id: conversation.id,
    organization_id: profile.organization_id,
    action: 'stage_suggestion_dismissed',
    details: {
      suggestion_id: suggestion.id,
      board_id: suggestion.board_id,
      to_stage_id: suggestion.to_stage_id,
      to_stage_label: suggestion.to_stage_label,
    },
    triggered_by: `user:${user.id}`,
  });

  return NextResponse.json({ data: { suggestionId: resolvedSuggestion.id, status: resolvedSuggestion.status } });
}
