import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

const InternalContactSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(40).optional(),
    matchPattern: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(300).optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Boolean(value.phone?.trim() || value.matchPattern?.trim()), {
    message: 'Informe telefone ou padrão de identificação.',
    path: ['phone'],
  });

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function getManagerContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { ok: false as const, response: json({ error: 'Unauthorized' }, 401) };

  const { data: profile, error } = await supabase
    .from('profiles')
    .select('organization_id, role')
    .eq('id', user.id)
    .single();

  if (error || !profile?.organization_id) {
    return { ok: false as const, response: json({ error: 'Profile not found' }, 404) };
  }

  return {
    ok: true as const,
    supabase,
    organizationId: profile.organization_id as string,
    role: profile.role as string,
  };
}

export async function GET() {
  const ctx = await getManagerContext();
  if (!ctx.ok) return ctx.response;

  const { data, error } = await ctx.supabase
    .from('whatsapp_internal_contacts')
    .select('id, name, phone, match_pattern, active, notes, created_at, updated_at')
    .eq('organization_id', ctx.organizationId)
    .order('active', { ascending: false })
    .order('name', { ascending: true });

  if (error) return json({ error: error.message }, 500);

  return json({ data: data ?? [] });
}

export async function POST(req: Request) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const ctx = await getManagerContext();
  if (!ctx.ok) return ctx.response;
  if (ctx.role !== 'admin' && ctx.role !== 'gestor') {
    return json({ error: 'Forbidden' }, 403);
  }

  const raw = await req.json().catch(() => null);
  const parsed = InternalContactSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const payload = parsed.data;
  const { data, error } = await ctx.supabase
    .from('whatsapp_internal_contacts')
    .insert({
      organization_id: ctx.organizationId,
      name: payload.name,
      phone: payload.phone?.trim() || null,
      match_pattern: payload.matchPattern?.trim() || null,
      notes: payload.notes?.trim() || null,
      active: payload.active ?? true,
    })
    .select('id, name, phone, match_pattern, active, notes, created_at, updated_at')
    .single();

  if (error) return json({ error: error.message }, 500);

  return json({ data }, 201);
}
