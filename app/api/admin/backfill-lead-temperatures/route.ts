import { z } from 'zod';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { getLeadTemperature } from '@/lib/supabase/whatsappIntelligence';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

export const dynamic = 'force-dynamic';

const BackfillSchema = z.object({
  days: z.number().int().min(1).max(90).default(30),
  instance_id: z.string().uuid().optional(),
  dryRun: z.boolean().default(false),
});

function json<T>(body: T, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return json({ error: 'Unauthorized' }, 401);

  const { data: me } = await supabase
    .from('profiles')
    .select('role, organization_id')
    .eq('id', user.id)
    .single();

  if (!me?.organization_id || me.role !== 'admin') {
    return json({ error: 'Forbidden' }, 403);
  }

  const raw = await req.json().catch(() => ({}));
  const parsed = BackfillSchema.safeParse(raw);
  if (!parsed.success) return json({ error: 'Invalid payload' }, 400);

  const { days, instance_id, dryRun } = parsed.data;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const admin = createStaticAdminClient();

  let convQuery = admin
    .from('whatsapp_conversations')
    .select('id, contact_id, instance_id')
    .eq('organization_id', me.organization_id)
    .gte('last_message_at', since);

  if (instance_id) {
    convQuery = convQuery.eq('instance_id', instance_id);
  }

  const { data: conversations, error: convErr } = await convQuery;
  if (convErr) return json({ error: convErr.message }, 500);

  const convMap = new Map<string, string | null>(
    (conversations ?? []).map((conversation) => [conversation.id, conversation.contact_id ?? null]),
  );

  const { data: allScores, error: scoresErr } = await admin
    .from('whatsapp_lead_scores')
    .select('id, score, temperature, contact_id, conversation_id')
    .eq('organization_id', me.organization_id);

  if (scoresErr) return json({ error: scoresErr.message }, 500);

  const scores = (allScores ?? []).filter((score) => convMap.has(score.conversation_id));

  const scanned = scores.length;
  let wouldChange = 0;
  let recalculated = 0;
  let synced = 0;
  const errors: string[] = [];

  for (const row of scores) {
    const correct = getLeadTemperature(row.score);
    if (correct === row.temperature) continue;

    wouldChange++;

    if (dryRun) continue;

    const { error: scoreErr } = await admin
      .from('whatsapp_lead_scores')
      .update({ temperature: correct, updated_at: new Date().toISOString() })
      .eq('id', row.id);

    if (scoreErr) {
      errors.push(`score ${row.id}: ${scoreErr.message}`);
      continue;
    }

    recalculated++;

    const contactId = row.contact_id ?? convMap.get(row.conversation_id) ?? null;
    if (!contactId) continue;

    const { error: contactErr } = await admin
      .from('contacts')
      .update({ temperature: correct })
      .eq('id', contactId);

    if (!contactErr) {
      synced++;
    } else {
      errors.push(`contact ${contactId}: ${contactErr.message}`);
    }
  }

  return json({ ok: true, dryRun, scanned, wouldChange, recalculated, synced, errors });
}
