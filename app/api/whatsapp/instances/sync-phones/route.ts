import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createSupabaseInstancePhoneSyncStore,
  syncWhatsAppInstancePhones,
} from '@/lib/evolution/instancePhoneSync';

export const maxDuration = 60;

async function getContext() {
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
    supabase,
    organizationId: profile.organization_id as string,
    role: profile.role as string,
  };
}

export async function POST() {
  const ctx = await getContext();
  if (!ctx.ok) return ctx.response;

  if (ctx.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  try {
    const result = await syncWhatsAppInstancePhones(
      createSupabaseInstancePhoneSyncStore(ctx.supabase),
      ctx.organizationId,
    );

    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao sincronizar números das instâncias.';
    console.error('[whatsapp/instances/sync-phones] Error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
