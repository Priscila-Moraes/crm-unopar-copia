import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { isAllowedOrigin } from '@/lib/security/sameOrigin';

type Params = { params: Promise<{ id: string }> };

const UpdateInternalContactSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(40).optional(),
    matchPattern: z.string().trim().max(120).optional(),
    notes: z.string().trim().max(300).optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Informe ao menos um campo para atualizar.',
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

  if (profile.role !== 'admin' && profile.role !== 'gestor') {
    return { ok: false as const, response: json({ error: 'Forbidden' }, 403) };
  }

  return {
    ok: true as const,
    supabase,
    organizationId: profile.organization_id as string,
  };
}

export async function PATCH(req: Request, { params }: Params) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const ctx = await getManagerContext();
  if (!ctx.ok) return ctx.response;

  const raw = await req.json().catch(() => null);
  const parsed = UpdateInternalContactSchema.safeParse(raw);
  if (!parsed.success) {
    return json({ error: 'Invalid payload', details: parsed.error.flatten() }, 400);
  }

  const { id } = await params;
  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.name !== undefined) updates.name = parsed.data.name;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone.trim() || null;
  if (parsed.data.matchPattern !== undefined) updates.match_pattern = parsed.data.matchPattern.trim() || null;
  if (parsed.data.notes !== undefined) updates.notes = parsed.data.notes.trim() || null;
  if (parsed.data.active !== undefined) updates.active = parsed.data.active;

  const { data, error } = await ctx.supabase
    .from('whatsapp_internal_contacts')
    .update(updates)
    .eq('id', id)
    .eq('organization_id', ctx.organizationId)
    .select('id, name, phone, match_pattern, active, notes, created_at, updated_at')
    .single();

  if (error) return json({ error: error.message }, 500);

  return json({ data });
}

export async function DELETE(req: Request, { params }: Params) {
  if (!isAllowedOrigin(req)) return json({ error: 'Forbidden' }, 403);

  const ctx = await getManagerContext();
  if (!ctx.ok) return ctx.response;

  const { id } = await params;
  const { error } = await ctx.supabase
    .from('whatsapp_internal_contacts')
    .delete()
    .eq('id', id)
    .eq('organization_id', ctx.organizationId);

  if (error) return json({ error: error.message }, 500);

  return json({ ok: true });
}
