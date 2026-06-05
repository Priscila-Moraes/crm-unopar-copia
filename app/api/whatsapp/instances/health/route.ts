import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import {
  createSupabaseWhatsAppInstanceHealthStore,
  getWhatsAppInstanceHealth,
} from '@/lib/evolution/instanceHealth';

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

export async function GET() {
  const ctx = await getContext();
  if (!ctx.ok) return ctx.response;

  if (ctx.role !== 'admin' && ctx.role !== 'gestor') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const data = await getWhatsAppInstanceHealth(
      createSupabaseWhatsAppInstanceHealthStore(ctx.supabase),
      ctx.organizationId,
    );

    return NextResponse.json({ data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erro ao carregar saúde dos polos.';
    console.error('[whatsapp/instances/health] Error:', error);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
