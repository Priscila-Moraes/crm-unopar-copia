import { z } from 'zod';
import { AITaskHttpError, requireAITaskContext } from '@/lib/ai/tasks/server';
import { PoleAuditError, processPoleAudit } from '@/lib/audits/poleAuditProcessor';

export const maxDuration = 60;

const AuditRequestSchema = z
  .object({
    instanceId: z.string().uuid(),
  })
  .strict();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

/**
 * Processa a auditoria de um polo com a IA configurada para a organização.
 */
export async function POST(req: Request) {
  try {
    const { model, supabase, userId, organizationId } = await requireAITaskContext(req);
    const body = await req.json().catch(() => null);
    const { instanceId } = AuditRequestSchema.parse(body);

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return json({ error: { code: 'PROFILE_NOT_FOUND', message: 'Perfil não encontrado.' } }, 404);
    }

    if (profile.role !== 'admin' && profile.role !== 'gestor') {
      return json({ error: { code: 'FORBIDDEN', message: 'Apenas admin ou gestor pode rodar auditoria de polos.' } }, 403);
    }

    const audit = await processPoleAudit({
      model,
      instanceId,
      organizationId,
    });

    return json({ ok: true, audit });
  } catch (error: unknown) {
    if (error instanceof AITaskHttpError) return error.toResponse();
    if (error instanceof PoleAuditError) {
      return json({ error: { code: error.code, message: error.message } }, error.status);
    }
    if (error instanceof z.ZodError) {
      return json({ error: { code: 'INVALID_INPUT', message: 'Dados inválidos para auditoria.' } }, 400);
    }

    const message = error instanceof Error ? error.message : String(error);
    console.error('[api/admin/audit/process-pole] Error:', error);
    return json({ error: { code: 'INTERNAL_ERROR', message } }, 500);
  }
}
