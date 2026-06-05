import { NextResponse } from 'next/server';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

/**
 * POST /api/contacts/sync-temperatures
 *
 * Bulk syncs lead temperatures from whatsapp_lead_scores to contacts table.
 * Useful for retroactive sync when contacts were created before lead scoring.
 */
export async function POST(request: Request) {
  if (!isAllowedOrigin(request)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const authSupabase = await createClient();
  const {
    data: { user },
  } = await authSupabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { data: profile, error: profileError } = await authSupabase
    .from('profiles')
    .select('organization_id, role')
    .eq('id', user.id)
    .single();

  if (profileError || !profile?.organization_id) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 });
  }

  if (profile.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const supabase = createStaticAdminClient();

  // Get all lead scores that have a contact_id
  const { data: scores, error } = await supabase
    .from('whatsapp_lead_scores')
    .select('contact_id, temperature, score, buying_stage')
    .eq('organization_id', profile.organization_id)
    .not('contact_id', 'is', null);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  let synced = 0;
  for (const score of scores ?? []) {
    if (!score.contact_id) continue;
    const { error: updateErr } = await supabase
      .from('contacts')
      .update({
        temperature: score.temperature,
        lead_score: score.score,
        buying_stage: score.buying_stage,
      })
      .eq('id', score.contact_id)
      .eq('organization_id', profile.organization_id);

    if (!updateErr) synced++;
  }

  // Also try to link unlinked conversations
  const { data: unlinked } = await supabase
    .from('whatsapp_lead_scores')
    .select('id, conversation_id, temperature, score, buying_stage')
    .eq('organization_id', profile.organization_id)
    .is('contact_id', null);

  let linked = 0;
  for (const score of unlinked ?? []) {
    // Get conversation's contact_id
    const { data: conv } = await supabase
      .from('whatsapp_conversations')
      .select('contact_id')
      .eq('id', score.conversation_id)
      .eq('organization_id', profile.organization_id)
      .single();

    if (conv?.contact_id) {
      // Update lead score with contact_id
      await supabase
        .from('whatsapp_lead_scores')
        .update({ contact_id: conv.contact_id })
        .eq('id', score.id)
        .eq('organization_id', profile.organization_id);

      // Sync to contact
      await supabase
        .from('contacts')
        .update({
          temperature: score.temperature,
          lead_score: score.score,
          buying_stage: score.buying_stage,
        })
        .eq('id', conv.contact_id)
        .eq('organization_id', profile.organization_id);

      linked++;
    }
  }

  return NextResponse.json({ ok: true, synced, linked });
}
