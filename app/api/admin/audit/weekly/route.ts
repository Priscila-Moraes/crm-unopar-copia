import { NextResponse } from 'next/server';
import { PoleAuditError, processPoleAudit, resolveOrganizationAuditModel } from '@/lib/audits/poleAuditProcessor';
import { createStaticAdminClient } from '@/lib/supabase/server';

export const maxDuration = 60;

type WeeklyAuditResult = {
  instanceId: string;
  poleName: string;
  status: 'created' | 'skipped' | 'failed';
  auditId?: string;
  score?: number;
  code?: string;
  message?: string;
};

function getWeekWindowUtc() {
  const now = new Date();
  const day = now.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - daysSinceMonday);

  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 7);

  return {
    start,
    end,
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

function getRunLimit() {
  const rawLimit = Number.parseInt(process.env.WEEKLY_POLE_AUDIT_LIMIT || '', 10);
  if (!Number.isFinite(rawLimit) || rawLimit <= 0) return 14;
  return Math.min(rawLimit, 30);
}

async function runWeeklyAudits(request: Request) {
  const authHeader = request.headers.get('authorization');
  const cronSecret = process.env.CRON_SECRET;

  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const startedAt = Date.now();
  const timeBudgetMs = 52_000;
  const runLimit = getRunLimit();
  const url = new URL(request.url);
  const force = url.searchParams.get('force') === 'true';
  const weekWindow = getWeekWindowUtc();
  const admin = createStaticAdminClient();
  const modelCache = new Map<string, Awaited<ReturnType<typeof resolveOrganizationAuditModel>>>();
  const results: WeeklyAuditResult[] = [];

  const { data: instances, error: instancesError } = await admin
    .from('whatsapp_instances')
    .select('id, name, organization_id, status')
    .eq('status', 'connected')
    .order('created_at', { ascending: true });

  if (instancesError) {
    console.error('[weekly-pole-audit] Could not load instances:', instancesError);
    return NextResponse.json({ error: instancesError.message }, { status: 500 });
  }

  for (const instance of instances || []) {
    if (results.filter((item) => item.status === 'created').length >= runLimit) break;
    if (Date.now() - startedAt > timeBudgetMs) {
      results.push({
        instanceId: instance.id,
        poleName: instance.name || 'Polo sem nome',
        status: 'skipped',
        code: 'TIME_BUDGET_REACHED',
        message: 'Limite de tempo da rotina atingido. Os demais polos ficam para a próxima execução.',
      });
      break;
    }

    const poleName = instance.name || 'Polo sem nome';

    if (!force) {
      const { data: existingAudits, error: existingError } = await admin
        .from('whatsapp_pole_audits')
        .select('id')
        .eq('instance_id', instance.id)
        .eq('organization_id', instance.organization_id)
        .gte('created_at', weekWindow.startIso)
        .lt('created_at', weekWindow.endIso)
        .limit(1);

      if (existingError) {
        results.push({
          instanceId: instance.id,
          poleName,
          status: 'failed',
          code: 'AUDIT_LOOKUP_FAILED',
          message: existingError.message,
        });
        continue;
      }

      if (existingAudits && existingAudits.length > 0) {
        results.push({
          instanceId: instance.id,
          poleName,
          status: 'skipped',
          code: 'ALREADY_AUDITED_THIS_WEEK',
          message: 'Este polo já tem auditoria registrada nesta semana.',
        });
        continue;
      }
    }

    try {
      let resolvedModel = modelCache.get(instance.organization_id);
      if (!resolvedModel) {
        resolvedModel = await resolveOrganizationAuditModel(instance.organization_id);
        modelCache.set(instance.organization_id, resolvedModel);
      }

      const audit = await processPoleAudit({
        model: resolvedModel.model,
        instanceId: instance.id,
        organizationId: instance.organization_id,
      });

      results.push({
        instanceId: instance.id,
        poleName,
        status: 'created',
        auditId: audit.id,
        score: audit.quality_score,
      });
    } catch (error) {
      if (error instanceof PoleAuditError && error.code === 'NO_MESSAGES') {
        results.push({
          instanceId: instance.id,
          poleName,
          status: 'skipped',
          code: error.code,
          message: error.message,
        });
        continue;
      }

      results.push({
        instanceId: instance.id,
        poleName,
        status: 'failed',
        code: error instanceof PoleAuditError ? error.code : 'AUDIT_FAILED',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return NextResponse.json({
    ok: true,
    force,
    week: {
      startsAt: weekWindow.startIso,
      endsAt: weekWindow.endIso,
    },
    limit: runLimit,
    created: results.filter((item) => item.status === 'created').length,
    skipped: results.filter((item) => item.status === 'skipped').length,
    failed: results.filter((item) => item.status === 'failed').length,
    results,
  });
}

export async function GET(request: Request) {
  return runWeeklyAudits(request);
}

export async function POST(request: Request) {
  return runWeeklyAudits(request);
}
