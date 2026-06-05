import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireWhatsAppConversationAccess } from '@/lib/api/whatsappAuth';
import {
  getMemories,
  getLeadScore,
  getConversationLabels,
  getFollowUps,
  getLatestSummary,
  getOperationalIntelligence,
} from '@/lib/supabase/whatsappIntelligence';
import { getLatestPendingStageSuggestion } from '@/lib/supabase/whatsappStageSuggestions';

type Params = { params: Promise<{ id: string }> };

async function getConversationPipelineContext(
  supabase: SupabaseClient,
  conversationId: string,
) {
  const { data: conversation } = await supabase
    .from('whatsapp_conversations')
    .select('contact_id, organization_id')
    .eq('id', conversationId)
    .maybeSingle();

  if (!conversation?.contact_id) return null;

  const { data: deal } = await supabase
    .from('deals')
    .select('id, title, board_id, stage_id, updated_at, is_won, is_lost')
    .eq('contact_id', conversation.contact_id)
    .eq('organization_id', conversation.organization_id)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!deal) return null;

  const [{ data: stage }, { data: board }] = await Promise.all([
    deal.stage_id
      ? supabase
          .from('board_stages')
          .select('id, label, order')
          .eq('id', deal.stage_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    deal.board_id
      ? supabase
          .from('boards')
          .select('id, name')
          .eq('id', deal.board_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  return {
    dealId: deal.id,
    dealTitle: deal.title,
    boardId: deal.board_id,
    boardName: board?.name ?? null,
    stageId: deal.stage_id,
    stageLabel: stage?.label ?? null,
    stageOrder: stage?.order ?? null,
    isWon: Boolean(deal.is_won),
    isLost: Boolean(deal.is_lost),
    updatedAt: deal.updated_at,
  };
}

/**
 * GET /api/whatsapp/conversations/[id]/intelligence
 *
 * Returns ALL intelligence data for a conversation in one call:
 * - Memories
 * - Lead score
 * - Labels
 * - Follow-ups
 * - Latest summary
 * - Latest pending pipeline stage suggestion
 * - Operational enrollment intelligence
 */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(_request, id);
  if (!access.ok) return access.response;
  const queryClient = access.context.admin;

  // Fetch all intelligence data in parallel
  const [memories, leadScore, labels, followUps, summary, pipeline, stageSuggestion, operationalIntelligence] = await Promise.all([
    getMemories(queryClient, id),
    getLeadScore(queryClient, id),
    getConversationLabels(queryClient, id),
    getFollowUps(queryClient, id),
    getLatestSummary(queryClient, id),
    getConversationPipelineContext(queryClient, id),
    getLatestPendingStageSuggestion(queryClient, id),
    getOperationalIntelligence(queryClient, id),
  ]);

  return NextResponse.json({
    data: {
      memories,
      leadScore,
      labels,
      followUps,
      summary,
      pipeline,
      stageSuggestion,
      operationalIntelligence,
    },
  });
}
