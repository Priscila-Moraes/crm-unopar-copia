import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { normalizePhoneE164 } from '@/lib/phone';

export const maxDuration = 60;

const BackfillContactsSchema = z
  .object({
    instanceId: z.string().uuid().optional(),
    days: z.number().int().min(1).max(90).default(30),
    limit: z.number().int().min(1).max(200).default(50),
  })
  .strict();

const EXECUTION_BUDGET_MS = 50_000;

type CandidateConversation = {
  id: string;
  instance_id: string;
  contact_name: string | null;
  phone: string | null;
  last_message_at: string | null;
};

type ContactRow = {
  id: string;
  name: string;
  phone: string | null;
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function getContext(req: Request) {
  if (!isAllowedOrigin(req)) {
    return { ok: false as const, response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false as const, response: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
  }

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('organization_id, role')
    .eq('id', user.id)
    .single();

  if (error || !profile?.organization_id) {
    return { ok: false as const, response: NextResponse.json({ error: 'Profile not found' }, { status: 404 }) };
  }

  return {
    ok: true as const,
    userId: user.id,
    organizationId: profile.organization_id as string,
    role: profile.role as string,
  };
}

function phoneVariants(phone: string): string[] {
  const raw = phone.trim();
  const digits = raw.replace(/\D/g, '');
  const normalized = normalizePhoneE164(raw);

  return Array.from(new Set([
    raw,
    digits,
    digits ? `+${digits}` : '',
    normalized,
  ].filter(Boolean)));
}

async function hasIncomingMessage(
  admin: ReturnType<typeof createStaticAdminClient>,
  organizationId: string,
  conversationId: string,
): Promise<boolean> {
  const { data, error } = await admin
    .from('whatsapp_messages')
    .select('id')
    .eq('organization_id', organizationId)
    .eq('conversation_id', conversationId)
    .eq('from_me', false)
    .limit(1);

  if (error) throw error;
  return Boolean(data?.length);
}

async function findExistingContact(
  admin: ReturnType<typeof createStaticAdminClient>,
  organizationId: string,
  phone: string,
): Promise<ContactRow | null> {
  const variants = phoneVariants(phone);
  if (!variants.length) return null;

  const { data, error } = await admin
    .from('contacts')
    .select('id, name, phone')
    .eq('organization_id', organizationId)
    .in('phone', variants)
    .is('deleted_at', null)
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle<ContactRow>();

  if (error) throw error;
  return data ?? null;
}

async function createContactForConversation(
  admin: ReturnType<typeof createStaticAdminClient>,
  input: {
    organizationId: string;
    userId: string;
    conversation: CandidateConversation;
  },
): Promise<ContactRow> {
  const { organizationId, userId, conversation } = input;
  const phone = String(conversation.phone || '').trim();
  const name = String(conversation.contact_name || phone).trim() || phone;

  const { data, error } = await admin
    .from('contacts')
    .insert({
      organization_id: organizationId,
      name,
      phone,
      source: 'whatsapp',
      status: 'ACTIVE',
      stage: 'LEAD',
      owner_id: userId,
    })
    .select('id, name, phone')
    .single<ContactRow>();

  if (error || !data) throw error ?? new Error('Contact creation returned no data');
  return data;
}

export async function POST(req: Request) {
  const startedAt = Date.now();
  const ctx = await getContext(req);
  if (!ctx.ok) return ctx.response;

  if (ctx.role !== 'admin' && ctx.role !== 'gestor') {
    return json({ error: { code: 'FORBIDDEN', message: 'Apenas admin ou gestor pode criar contatos históricos em lote.' } }, 403);
  }

  try {
    const raw = await req.json().catch(() => ({}));
    const input = BackfillContactsSchema.parse(raw ?? {});
    const admin = createStaticAdminClient();
    const since = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000).toISOString();

    if (input.instanceId) {
      const { data: instance, error: instanceError } = await admin
        .from('whatsapp_instances')
        .select('id')
        .eq('id', input.instanceId)
        .eq('organization_id', ctx.organizationId)
        .maybeSingle();

      if (instanceError) throw instanceError;
      if (!instance) {
        return json({ error: { code: 'INSTANCE_NOT_FOUND', message: 'Polo de WhatsApp não encontrado para esta organização.' } }, 404);
      }
    }

    const candidateLimit = Math.min(Math.max(input.limit * 5, input.limit), 1000);
    let conversationQuery = admin
      .from('whatsapp_conversations')
      .select('id, instance_id, contact_name, phone, last_message_at')
      .eq('organization_id', ctx.organizationId)
      .is('contact_id', null)
      .eq('is_group', false)
      .not('phone', 'is', null)
      .neq('phone', '')
      .gte('last_message_at', since)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .limit(candidateLimit);

    if (input.instanceId) conversationQuery = conversationQuery.eq('instance_id', input.instanceId);

    const { data: conversations, error: conversationsError } = await conversationQuery;
    if (conversationsError) throw conversationsError;

    const results: Array<{
      conversationId: string;
      status: 'created' | 'linked' | 'skipped' | 'failed';
      contactId?: string;
      phone?: string | null;
      reason?: string;
    }> = [];
    let created = 0;
    let linked = 0;
    let skipped = 0;
    let failed = 0;
    let stoppedEarly = false;

    for (const conversation of (conversations ?? []) as CandidateConversation[]) {
      if (results.filter((item) => item.status === 'created' || item.status === 'linked').length >= input.limit) break;
      if (Date.now() - startedAt > EXECUTION_BUDGET_MS) {
        stoppedEarly = true;
        break;
      }

      const phone = String(conversation.phone || '').trim();
      if (!phone) {
        skipped++;
        results.push({ conversationId: conversation.id, status: 'skipped', reason: 'missing_phone', phone: conversation.phone });
        continue;
      }

      try {
        const incoming = await hasIncomingMessage(admin, ctx.organizationId, conversation.id);
        if (!incoming) {
          skipped++;
          results.push({ conversationId: conversation.id, status: 'skipped', reason: 'no_incoming_message', phone });
          continue;
        }

        const existingContact = await findExistingContact(admin, ctx.organizationId, phone);
        const contact = existingContact ?? await createContactForConversation(admin, {
          organizationId: ctx.organizationId,
          userId: ctx.userId,
          conversation,
        });

        const { data: updatedConversation, error: updateError } = await admin
          .from('whatsapp_conversations')
          .update({ contact_id: contact.id })
          .eq('id', conversation.id)
          .eq('organization_id', ctx.organizationId)
          .is('contact_id', null)
          .select('id')
          .maybeSingle();

        if (updateError) throw updateError;
        if (!updatedConversation) {
          skipped++;
          results.push({ conversationId: conversation.id, status: 'skipped', contactId: contact.id, reason: 'conversation_already_linked', phone });
          continue;
        }

        if (existingContact) {
          linked++;
          results.push({ conversationId: conversation.id, status: 'linked', contactId: contact.id, phone });
        } else {
          created++;
          results.push({ conversationId: conversation.id, status: 'created', contactId: contact.id, phone });
        }
      } catch (error) {
        failed++;
        const message = error instanceof Error ? error.message : String(error);
        results.push({ conversationId: conversation.id, status: 'failed', reason: message, phone });
      }
    }

    return json({
      ok: true,
      days: input.days,
      limit: input.limit,
      scanned: conversations?.length ?? 0,
      processed: created + linked,
      created,
      linked,
      skipped,
      failed,
      stoppedEarly,
      results,
    });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return json({ error: { code: 'INVALID_INPUT', message: 'Dados inválidos para backfill de contatos.' } }, 400);
    }

    const message = error instanceof Error ? error.message : String(error);
    console.error('[api/whatsapp/conversations/backfill-contacts] Error:', error);
    return json({ error: { code: 'INTERNAL_ERROR', message } }, 500);
  }
}
