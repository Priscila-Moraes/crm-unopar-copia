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

async function resolveContactForConversation(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    conversation: Awaited<ReturnType<typeof getConversation>>;
  },
) {
  const { organizationId, conversation } = input;
  if (!conversation) return null;

  if (conversation.contact_id) {
    return {
      contactId: conversation.contact_id,
      contactName: `WhatsApp - ${conversation.contact_name || conversation.phone}`,
    };
  }

  const { data: existing } = await supabase
    .from('contacts')
    .select('id, name')
    .eq('organization_id', organizationId)
    .eq('phone', conversation.phone)
    .maybeSingle();

  if (existing?.id) {
    await supabase
      .from('whatsapp_conversations')
      .update({ contact_id: existing.id })
      .eq('id', conversation.id);
    return {
      contactId: existing.id,
      contactName: `WhatsApp - ${existing.name || conversation.contact_name || conversation.phone}`,
    };
  }

  const { data: created, error } = await supabase
    .from('contacts')
    .insert({
      organization_id: organizationId,
      name: conversation.contact_name || conversation.phone,
      phone: conversation.phone,
      source: 'whatsapp',
      status: 'ACTIVE',
    })
    .select('id, name')
    .single();

  if (error || !created) return null;

  await supabase
    .from('whatsapp_conversations')
    .update({ contact_id: created.id })
    .eq('id', conversation.id);

  return {
    contactId: created.id,
    contactName: `WhatsApp - ${created.name || conversation.contact_name || conversation.phone}`,
  };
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

  const { data: targetStage } = await admin
    .from('board_stages')
    .select('id, label, board_id')
    .eq('id', suggestion.to_stage_id)
    .eq('board_id', suggestion.board_id)
    .maybeSingle();

  if (!targetStage) {
    return NextResponse.json({ error: 'Etapa sugerida não existe mais.' }, { status: 422 });
  }

  const contact = await resolveContactForConversation(admin, {
    organizationId: profile.organization_id,
    conversation,
  });

  if (!contact) {
    return NextResponse.json({ error: 'Não foi possível identificar ou criar o contato.' }, { status: 422 });
  }

  let { data: deal } = await admin
    .from('deals')
    .select('id, board_id, stage_id, custom_fields')
    .eq('organization_id', profile.organization_id)
    .eq('contact_id', contact.contactId)
    .eq('board_id', suggestion.board_id)
    .eq('is_won', false)
    .eq('is_lost', false)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const now = new Date().toISOString();

  if (!deal) {
    const { data: firstStage } = await admin
      .from('board_stages')
      .select('id')
      .eq('board_id', suggestion.board_id)
      .order('order', { ascending: true })
      .limit(1)
      .maybeSingle();

    const { data: createdDeal, error: createDealError } = await admin
      .from('deals')
      .insert({
        organization_id: profile.organization_id,
        title: contact.contactName,
        board_id: suggestion.board_id,
        stage_id: firstStage?.id ?? suggestion.to_stage_id,
        contact_id: contact.contactId,
        tags: ['whatsapp', 'unopar'],
        priority: 'medium',
        is_won: false,
        is_lost: false,
        last_stage_change_date: now,
        custom_fields: {
          lastStageMoveOrigin: 'human_ai_suggestion',
          lastAiStageSuggestionId: suggestion.id,
        },
        created_at: now,
        updated_at: now,
      })
      .select('id, board_id, stage_id, custom_fields')
      .single();

    if (createDealError || !createdDeal) {
      return NextResponse.json(
        { error: createDealError?.message || 'Não foi possível criar o negócio.' },
        { status: 500 },
      );
    }

    deal = createdDeal;
  }

  const previousStageId = deal.stage_id;
  const isWon = /matriculad|ganh|fechad|conclu/i.test(targetStage.label);
  const isLost = /perdid|nao avanc|não avanc|sem interesse/i.test(targetStage.label);

  const { data: updatedDeal, error: moveError } = await admin
    .from('deals')
    .update({
      stage_id: suggestion.to_stage_id,
      is_won: isWon,
      is_lost: isLost,
      last_stage_change_date: now,
      custom_fields: {
        ...(deal.custom_fields || {}),
        lastStageMoveOrigin: 'human_ai_suggestion',
        lastHumanStageMoveAt: now,
        lastAiStageSuggestionId: suggestion.id,
        lastAiStageMoveToStageLabel: targetStage.label,
      },
      updated_at: now,
    })
    .eq('id', deal.id)
    .eq('organization_id', profile.organization_id)
    .select('id, board_id, stage_id')
    .single();

  if (moveError || !updatedDeal) {
    return NextResponse.json(
      { error: moveError?.message || 'Não foi possível mover o card.' },
      { status: 500 },
    );
  }

  const { error: updateSuggestionError } = await admin
    .from('whatsapp_stage_suggestions')
    .update({
      status: 'accepted',
      deal_id: updatedDeal.id,
      from_stage_id: previousStageId,
      resolved_by: user.id,
      resolved_at: now,
      updated_at: now,
    })
    .eq('id', suggestion.id);

  if (updateSuggestionError) {
    return NextResponse.json({ error: updateSuggestionError.message }, { status: 500 });
  }

  await insertAILog(admin, {
    conversation_id: conversation.id,
    organization_id: profile.organization_id,
    action: 'stage_suggestion_accepted',
    details: {
      suggestion_id: suggestion.id,
      deal_id: updatedDeal.id,
      board_id: suggestion.board_id,
      from_stage_id: previousStageId,
      to_stage_id: suggestion.to_stage_id,
      to_stage_label: targetStage.label,
      source: 'human_confirmed_ai_stage_suggestion',
    },
    triggered_by: `user:${user.id}`,
  });

  return NextResponse.json({
    data: {
      dealId: updatedDeal.id,
      boardId: updatedDeal.board_id,
      stageId: updatedDeal.stage_id,
      contactId: contact.contactId,
      suggestionId: suggestion.id,
    },
  });
}
