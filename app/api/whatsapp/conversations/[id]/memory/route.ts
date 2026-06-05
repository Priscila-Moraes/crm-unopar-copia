import { NextResponse } from 'next/server';
import { requireWhatsAppConversationAccess } from '@/lib/api/whatsappAuth';
import { getMemories, deleteMemory } from '@/lib/supabase/whatsappIntelligence';

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/whatsapp/conversations/[id]/memory - Get all memories for a conversation
 * DELETE /api/whatsapp/conversations/[id]/memory?memoryId=xxx - Delete a memory
 */
export async function GET(_request: Request, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(_request, id);
  if (!access.ok) return access.response;

  const memories = await getMemories(access.context.admin, id);
  return NextResponse.json({ data: memories });
}

export async function DELETE(request: Request, { params }: Params) {
  const { id: _id } = await params;
  const access = await requireWhatsAppConversationAccess(request, _id, {
    requireSameOrigin: true,
  });
  if (!access.ok) return access.response;

  const { searchParams } = new URL(request.url);
  const memoryId = searchParams.get('memoryId');

  if (!memoryId) return NextResponse.json({ error: 'memoryId is required' }, { status: 400 });

  const { data: memory, error } = await access.context.admin
    .from('whatsapp_chat_memory')
    .select('id')
    .eq('id', memoryId)
    .eq('conversation_id', _id)
    .eq('organization_id', access.context.organizationId)
    .maybeSingle();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!memory) return NextResponse.json({ error: 'Memory not found' }, { status: 404 });

  await deleteMemory(access.context.admin, memoryId);
  return NextResponse.json({ ok: true });
}
