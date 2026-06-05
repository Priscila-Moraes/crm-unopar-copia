import { NextResponse, type NextRequest } from 'next/server';
import { requireWhatsAppConversationAccess } from '@/lib/api/whatsappAuth';
import { getMessages, markConversationRead } from '@/lib/supabase/whatsapp';

type Params = { params: Promise<{ id: string }> };

/** Get messages for a conversation */
export async function GET(request: NextRequest, { params }: Params) {
  const { id } = await params;
  const access = await requireWhatsAppConversationAccess(request, id);
  if (!access.ok) return access.response;
  const { admin, conversation } = access.context;

  const searchParams = request.nextUrl.searchParams;
  const messages = await getMessages(admin, id, {
    limit: Number(searchParams.get('limit')) || 100,
    before: searchParams.get('before') ?? undefined,
  });

  // Mark as read
  if ((conversation.unread_count ?? 0) > 0) {
    await markConversationRead(admin, id);
  }

  return NextResponse.json({ data: messages });
}
