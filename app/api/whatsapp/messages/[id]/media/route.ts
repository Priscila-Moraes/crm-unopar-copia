import { NextResponse } from 'next/server';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { getEvolutionCredentials } from '@/lib/evolution/helpers';
import * as evolution from '@/lib/evolution/client';

type Params = { params: Promise<{ id: string }> };

const SUPPORTED_MEDIA_TYPES = new Set(['image', 'sticker', 'video', 'audio', 'document']);

function decodeBase64Payload(value: string): Buffer {
  const payload = value.includes(',') ? value.split(',').pop() || '' : value;
  return Buffer.from(payload, 'base64');
}

function sanitizeFilename(filename?: string | null): string {
  const clean = (filename || 'documento')
    .replace(/[\r\n"]/g, '')
    .trim()
    .slice(0, 140);
  return clean || 'documento';
}

export async function GET(_request: Request, { params }: Params) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('organization_id')
    .eq('id', user.id)
    .single();

  if (profileError || !profile?.organization_id) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  }

  const { id } = await params;
  const admin = createStaticAdminClient();

  const { data: message, error: messageError } = await admin
    .from('whatsapp_messages')
    .select('id, organization_id, conversation_id, evolution_message_id, media_mime_type, media_filename, message_type')
    .eq('id', id)
    .single();

  if (messageError || !message || message.organization_id !== profile.organization_id) {
    return NextResponse.json({ error: 'Media not found' }, { status: 404 });
  }

  if (!SUPPORTED_MEDIA_TYPES.has(message.message_type)) {
    return NextResponse.json({ error: 'Unsupported media type' }, { status: 400 });
  }

  if (!message.evolution_message_id) {
    return NextResponse.json({ error: 'Evolution message id missing' }, { status: 404 });
  }

  const { data: conversation, error: conversationError } = await admin
    .from('whatsapp_conversations')
    .select('id, organization_id, instance_id')
    .eq('id', message.conversation_id)
    .single();

  if (
    conversationError ||
    !conversation ||
    conversation.organization_id !== profile.organization_id ||
    !conversation.instance_id
  ) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  const { data: instance, error: instanceError } = await admin
    .from('whatsapp_instances')
    .select('id, organization_id, instance_id, instance_token, evolution_instance_name')
    .eq('id', conversation.instance_id)
    .single();

  if (instanceError || !instance || instance.organization_id !== profile.organization_id) {
    return NextResponse.json({ error: 'Instance not found' }, { status: 404 });
  }

  try {
    const creds = await getEvolutionCredentials(admin, instance);
    const media = await evolution.getBase64FromMedia(creds, message.evolution_message_id);

    if (!media?.base64) {
      return NextResponse.json({ error: 'Media unavailable' }, { status: 404 });
    }

    const contentType = media.mimetype || message.media_mime_type || 'application/octet-stream';
    const isPdf = contentType.toLowerCase().includes('pdf');
    const bytes = decodeBase64Payload(media.base64);

    return new Response(new Uint8Array(bytes), {
      headers: {
        'content-type': contentType,
        'content-disposition': `${isPdf ? 'inline' : 'attachment'}; filename="${sanitizeFilename(message.media_filename)}"`,
        'cache-control': 'private, max-age=300',
      },
    });
  } catch (error) {
    console.error('[api/whatsapp/messages/media] Failed to fetch media:', error);
    return NextResponse.json({ error: 'Unable to fetch media' }, { status: 502 });
  }
}
