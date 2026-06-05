import { NextResponse } from 'next/server';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { ensurePdfMessageAnalysis, isPdfDocument } from '@/lib/evolution/documentAnalysis';
import { processIncomingMessage } from '@/lib/evolution/aiAgent';
import type { WhatsAppConversation, WhatsAppMessage } from '@/types/whatsapp';

type Params = { params: Promise<{ id: string }> };

export async function POST(_request: Request, { params }: Params) {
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
    .select(`
      id,
      conversation_id,
      organization_id,
      evolution_message_id,
      from_me,
      text_body,
      message_type,
      media_mime_type,
      media_filename,
      media_caption,
      status,
      created_at,
      whatsapp_timestamp
    `)
    .eq('id', id)
    .single();

  if (messageError || !message || message.organization_id !== profile.organization_id) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 });
  }

  if (message.message_type !== 'document' || !isPdfDocument(message)) {
    return NextResponse.json({ error: 'Only PDF documents can be analyzed' }, { status: 400 });
  }

  const { data: conversation, error: conversationError } = await admin
    .from('whatsapp_conversations')
    .select('*')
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
    .select('id, organization_id, instance_token, evolution_instance_name, ai_enabled')
    .eq('id', conversation.instance_id)
    .single();

  if (instanceError || !instance || instance.organization_id !== profile.organization_id) {
    return NextResponse.json({ error: 'Instance not found' }, { status: 404 });
  }

  const { data: orgSettings } = await admin
    .from('organization_settings')
    .select('evolution_api_url')
    .eq('organization_id', profile.organization_id)
    .single();

  if (!orgSettings?.evolution_api_url) {
    return NextResponse.json({ error: 'Evolution API URL not configured' }, { status: 500 });
  }

  const analysis = await ensurePdfMessageAnalysis(
    admin,
    profile.organization_id,
    {
      organization_id: instance.organization_id,
      instance_token: instance.instance_token,
      evolution_instance_name: instance.evolution_instance_name,
      evolution_api_url: orgSettings.evolution_api_url,
    },
    {
      id: message.id,
      conversation_id: message.conversation_id,
      evolution_message_id: message.evolution_message_id || undefined,
      from_me: Boolean(message.from_me),
      text_body: message.text_body || undefined,
      media_mime_type: message.media_mime_type || undefined,
      media_filename: message.media_filename || undefined,
      media_caption: message.media_caption || undefined,
    },
  );

  if (analysis.status === 'analyzed' && instance.ai_enabled && conversation.ai_active) {
    await processIncomingMessage({
      supabase: admin,
      conversation: conversation as WhatsAppConversation,
      instance: {
        id: instance.id,
        organization_id: instance.organization_id,
        instance_token: instance.instance_token,
        evolution_instance_name: instance.evolution_instance_name,
        evolution_api_url: orgSettings.evolution_api_url,
      },
      incomingMessage: {
        ...(message as WhatsAppMessage),
        text_body: analysis.storedText,
      },
      force: true,
    });
  }

  return NextResponse.json({ data: analysis });
}
