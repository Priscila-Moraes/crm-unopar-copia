import { NextResponse } from 'next/server';
import { requireWhatsAppConversationAccess } from '@/lib/api/whatsappAuth';
import { getConversationLabels, assignLabel, removeLabel } from '@/lib/supabase/whatsappIntelligence';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/whatsapp/conversations/[id]/labels - Get labels for a conversation
 * POST /api/whatsapp/conversations/[id]/labels - Assign a label
 * DELETE /api/whatsapp/conversations/[id]/labels - Remove a label
 */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(_request, id);
  if (!access.ok) return access.response;

  const labels = await getConversationLabels(access.context.admin, id);
  return NextResponse.json({ data: labels });
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(request, id, {
    requireSameOrigin: true,
  });
  if (!access.ok) return access.response;

  const body = await request.json();
  const { labelId } = body;

  if (!labelId) return NextResponse.json({ error: 'labelId is required' }, { status: 400 });

  const { data: label, error } = await access.context.admin
    .from('whatsapp_labels')
    .select('id')
    .eq('id', labelId)
    .eq('organization_id', access.context.organizationId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!label) return NextResponse.json({ error: 'Label not found' }, { status: 404 });

  const result = await assignLabel(
    access.context.admin,
    id,
    labelId,
    access.context.organizationId,
    `user:${access.context.user.id}`,
  );
  return NextResponse.json({ data: result });
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(request, id, {
    requireSameOrigin: true,
  });
  if (!access.ok) return access.response;

  const { searchParams } = new URL(request.url);
  const labelId = searchParams.get('labelId');

  if (!labelId) return NextResponse.json({ error: 'labelId is required' }, { status: 400 });

  const { data: label, error } = await access.context.admin
    .from('whatsapp_labels')
    .select('id')
    .eq('id', labelId)
    .eq('organization_id', access.context.organizationId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!label) return NextResponse.json({ error: 'Label not found' }, { status: 404 });

  await removeLabel(access.context.admin, id, labelId);
  return NextResponse.json({ ok: true });
}
