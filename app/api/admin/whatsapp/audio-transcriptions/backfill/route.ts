import { z } from 'zod';
import { createStaticAdminClient } from '@/lib/supabase/server';
import { AITaskHttpError, requireAITaskContext } from '@/lib/ai/tasks/server';
import { ensureAudioMessageTranscription } from '@/lib/evolution/audioTranscription';

export const maxDuration = 60;

const BackfillSchema = z
  .object({
    instanceId: z.string().uuid().optional(),
    days: z.number().int().min(1).max(30).default(7),
    limit: z.number().int().min(1).max(5).default(5),
  })
  .strict();

const EXECUTION_BUDGET_MS = 45_000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function POST(req: Request) {
  try {
    const startedAt = Date.now();
    const { supabase, userId, organizationId } = await requireAITaskContext(req);

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Perfil não encontrado.' } }, 404);
    }

    if (profile.role !== 'admin' && profile.role !== 'gestor') {
      return json({ error: { code: 'FORBIDDEN', message: 'Apenas admin ou gestor pode transcrever áudios em lote.' } }, 403);
    }

    const raw = await req.json().catch(() => ({}));
    const input = BackfillSchema.parse(raw ?? {});
    const admin = createStaticAdminClient();

    const { data: orgSettings, error: orgError } = await admin
      .from('organization_settings')
      .select('evolution_api_url, ai_openai_key')
      .eq('organization_id', organizationId)
      .single();

    if (orgError || !orgSettings?.evolution_api_url) {
      return json({ error: { code: 'EVOLUTION_NOT_CONFIGURED', message: 'Evolution API não configurada para esta organização.' } }, 400);
    }

    if (!orgSettings?.ai_openai_key) {
      return json({ error: { code: 'OPENAI_KEY_NOT_CONFIGURED', message: 'Chave OpenAI não configurada para transcrever áudios.' } }, 400);
    }

    let instanceQuery = admin
      .from('whatsapp_instances')
      .select('id, organization_id, instance_id, instance_token, evolution_instance_name, name')
      .eq('organization_id', organizationId);

    if (input.instanceId) instanceQuery = instanceQuery.eq('id', input.instanceId);

    const { data: instances, error: instancesError } = await instanceQuery;
    if (instancesError) throw instancesError;

    if (!instances || instances.length === 0) {
      return json({ error: { code: 'INSTANCE_NOT_FOUND', message: 'Nenhuma instância encontrada para transcrever.' } }, 404);
    }

    const instanceById = new Map(instances.map((instance) => [instance.id, instance]));
    const since = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000).toISOString();

    let messageQuery = admin
      .from('whatsapp_messages')
      .select(`
        id,
        conversation_id,
        organization_id,
        evolution_message_id,
        from_me,
        text_body,
        created_at,
        whatsapp_timestamp,
        whatsapp_conversations!inner(instance_id)
      `)
      .eq('organization_id', organizationId)
      .eq('message_type', 'audio')
      .gte('whatsapp_timestamp', since)
      .or('text_body.is.null,text_body.eq.')
      .order('created_at', { ascending: false })
      .limit(input.limit);

    if (input.instanceId) {
      messageQuery = messageQuery.eq('whatsapp_conversations.instance_id', input.instanceId);
    }

    const { data: messages, error: messagesError } = await messageQuery;
    if (messagesError) throw messagesError;

    const pendingMessages = (messages || []).filter((message) => !String(message.text_body || '').trim());

    const results: Array<{
      messageId: string;
      conversationId: string;
      status: string;
      reason?: string;
      speaker: 'Aluno' | 'Vendedor';
    }> = [];
    let stoppedEarly = false;

    for (const message of pendingMessages) {
      if (Date.now() - startedAt > EXECUTION_BUDGET_MS) {
        stoppedEarly = true;
        break;
      }

      const conversation = message.whatsapp_conversations as { instance_id?: string } | null;
      const instanceId = conversation?.instance_id;
      const instance = instanceId ? instanceById.get(instanceId) : null;

      if (!instance) {
        results.push({
          messageId: message.id,
          conversationId: message.conversation_id,
          status: 'skipped',
          reason: 'instance_not_found',
          speaker: message.from_me ? 'Vendedor' : 'Aluno',
        });
        continue;
      }

      const result = await ensureAudioMessageTranscription(
        admin,
        organizationId,
        {
          evolution_api_url: orgSettings.evolution_api_url,
          instance_token: instance.instance_token,
          evolution_instance_name: instance.evolution_instance_name || instance.instance_id,
          organization_id: organizationId,
        },
        {
          id: message.id,
          conversation_id: message.conversation_id,
          evolution_message_id: message.evolution_message_id || undefined,
          from_me: Boolean(message.from_me),
          text_body: message.text_body || undefined,
        },
      );

      results.push({
        messageId: message.id,
        conversationId: message.conversation_id,
        status: result.status,
        reason: result.status === 'failed' || result.status === 'pending' ? result.reason : undefined,
        speaker: message.from_me ? 'Vendedor' : 'Aluno',
      });
    }

    let remainingQuery = admin
      .from('whatsapp_messages')
      .select('id, whatsapp_conversations!inner(instance_id)', { count: 'exact', head: true })
      .eq('organization_id', organizationId)
      .eq('message_type', 'audio')
      .gte('whatsapp_timestamp', since)
      .or('text_body.is.null,text_body.eq.');

    if (input.instanceId) {
      remainingQuery = remainingQuery.eq('whatsapp_conversations.instance_id', input.instanceId);
    }

    const { count: remainingPending } = await remainingQuery;

    return json({
      ok: true,
      days: input.days,
      scanned: messages?.length ?? 0,
      pending: pendingMessages.length,
      remainingPending: remainingPending ?? 0,
      processed: results.length,
      transcribed: results.filter((item) => item.status === 'transcribed').length,
      failed: results.filter((item) => item.status === 'failed').length,
      skipped: results.filter((item) => item.status === 'skipped').length,
      stoppedEarly,
      results,
    });
  } catch (error: unknown) {
    if (error instanceof AITaskHttpError) return error.toResponse();
    if (error instanceof z.ZodError) {
      return json({ error: { code: 'INVALID_INPUT', message: 'Dados inválidos para backfill de áudio.' } }, 400);
    }

    const message = error instanceof Error ? error.message : String(error);
    console.error('[api/admin/whatsapp/audio-transcriptions/backfill] Error:', error);
    return json({ error: { code: 'INTERNAL_ERROR', message } }, 500);
  }
}
