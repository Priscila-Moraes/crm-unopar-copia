import { NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { ensureAuditAIConfigForInstance, getInstances, updateInstance } from '@/lib/supabase/whatsapp';
import { getEvolutionGlobalConfig, generateInstanceName } from '@/lib/evolution/helpers';
import * as evolution from '@/lib/evolution/client';
import type { WhatsAppInstance, WhatsAppInstanceStatus } from '@/types/whatsapp';

const CreateInstanceSchema = z.object({
  name: z.string().min(1).max(100),
});

type EvolutionInstanceResult = evolution.CreateInstanceResponse | evolution.FetchInstanceItem;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getEvolutionInstanceApiKey(result: EvolutionInstanceResult | null | undefined): string | null {
  if (!result) return null;
  const hashApiKey = 'hash' in result ? result.hash?.apikey : null;
  return hashApiKey || result.token || result.apikey || null;
}

function getEvolutionInstanceId(result: EvolutionInstanceResult | null | undefined, fallback: string): string {
  if (!result) return fallback;
  const createdInstanceId = 'instance' in result ? result.instance?.instanceId : null;
  const fetchedInstanceId = 'instanceId' in result ? result.instanceId : null;
  return createdInstanceId || fetchedInstanceId || result.id || fallback;
}

function getEvolutionInstanceName(result: EvolutionInstanceResult | null | undefined, fallback: string): string {
  if (!result) return fallback;
  const createdInstanceName = 'instance' in result ? result.instance?.instanceName : null;
  const fetchedInstanceName = 'instanceName' in result ? result.instanceName : null;
  return createdInstanceName || fetchedInstanceName || result.name || fallback;
}

function getEvolutionInstanceStatus(result: EvolutionInstanceResult | null | undefined): WhatsAppInstanceStatus {
  const status = result?.connectionStatus || (result && 'status' in result ? result.status : null);
  if (status === 'open' || status === 'connected') return 'connected';
  if (status === 'connecting') return 'connecting';
  if (status === 'banned') return 'banned';
  if (status === 'close' || status === 'disconnected') return 'disconnected';
  return 'disconnected';
}

function getStoredStatusFromConnectionState(state: string | null | undefined): WhatsAppInstanceStatus {
  if (state === 'open') return 'connected';
  if (state === 'connecting') return 'connecting';
  return 'disconnected';
}

async function syncInstanceLiveStatus(
  supabase: Awaited<ReturnType<typeof createClient>>,
  baseUrl: string,
  instance: WhatsAppInstance,
): Promise<WhatsAppInstance> {
  if (!instance.instance_token || instance.instance_token === 'pending') return instance;

  const creds: evolution.EvolutionCredentials = {
    baseUrl,
    apiKey: instance.instance_token,
    instanceName: instance.evolution_instance_name || instance.instance_id,
  };

  try {
    const liveStatus = await evolution.getConnectionState(creds);
    const nextStatus = getStoredStatusFromConnectionState(liveStatus?.instance?.state);

    const updates: Partial<WhatsAppInstance> = {};
    if (nextStatus !== instance.status) updates.status = nextStatus;
    if (nextStatus === 'connected' && !instance.connected_at) {
      updates.connected_at = new Date().toISOString();
    }

    return Object.keys(updates).length > 0 ? updateInstance(supabase, instance.id, updates) : instance;
  } catch (err) {
    console.warn('[whatsapp] Could not refresh Evolution connection state:', {
      instance: instance.name,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return instance;
  }
}

function normalizeFetchedInstances(payload: unknown): evolution.FetchInstanceItem[] {
  if (Array.isArray(payload)) {
    return payload.flatMap((item) => normalizeFetchedInstances(item));
  }

  if (!isRecord(payload)) return [];

  const candidates = [payload.instances, payload.data];
  const nested = candidates.flatMap((candidate) => normalizeFetchedInstances(candidate));

  const nestedInstance = isRecord(payload.instance) ? payload.instance : {};
  const directItem = { ...payload, ...nestedInstance } as evolution.FetchInstanceItem;
  const hashApiKey =
    isRecord(payload.hash) && typeof payload.hash.apikey === 'string' ? payload.hash.apikey : directItem.apikey;
  directItem.apikey = hashApiKey;

  const hasInstanceShape =
    typeof directItem.name === 'string' ||
    typeof directItem.instanceName === 'string' ||
    typeof directItem.instanceId === 'string' ||
    typeof directItem.id === 'string';

  return hasInstanceShape ? [directItem, ...nested] : nested;
}

function findFetchedInstance(payload: unknown, instanceName: string): evolution.FetchInstanceItem | null {
  const instances = normalizeFetchedInstances(payload);
  return (
    instances.find((item) => {
      const names = [item.name, item.instanceName, item.instanceId, item.id].filter(Boolean);
      return names.includes(instanceName);
    }) ?? null
  );
}

async function fetchExistingEvolutionInstance(
  baseUrl: string,
  globalApiKey: string,
  instanceName: string,
): Promise<evolution.FetchInstanceItem | null> {
  try {
    const response = (await evolution.fetchInstances(baseUrl, globalApiKey, instanceName)) as unknown;
    return findFetchedInstance(response, instanceName);
  } catch (err) {
    console.error('[whatsapp] Failed to fetch existing Evolution API instance:', err);
    return null;
  }
}

async function getUserContext() {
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
    userId: user.id,
    organizationId: profile.organization_id,
    role: profile.role,
  };
}

export async function GET() {
  const ctx = await getUserContext();
  if (!ctx.ok) return ctx.response;

  try {
    const instances = await getInstances(ctx.supabase, ctx.organizationId);
    let syncedInstances = instances;

    try {
      const { baseUrl } = await getEvolutionGlobalConfig(ctx.supabase, ctx.organizationId);
      syncedInstances = await Promise.all(
        instances.map((instance) => syncInstanceLiveStatus(ctx.supabase, baseUrl, instance)),
      );
    } catch (err) {
      console.warn('[whatsapp] Could not sync Evolution statuses for instance list:', err);
    }

    return NextResponse.json({ data: syncedInstances });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Unknown error';
    const isTableMissing = msg.includes('whatsapp_instances') || msg.includes('relation') || msg.includes('42P01');
    if (isTableMissing) {
      return NextResponse.json(
        { error: 'Tabelas do WhatsApp não encontradas. Execute a migration do Supabase.' },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const ctx = await getUserContext();
  if (!ctx.ok) return ctx.response;
  if (ctx.role !== 'admin') {
    return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = CreateInstanceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 });
  }

  const { name } = parsed.data;

  let baseUrl: string;
  let globalApiKey: string;
  try {
    ({ baseUrl, globalApiKey } = await getEvolutionGlobalConfig(ctx.supabase, ctx.organizationId));
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Evolution API não configurada.' },
      { status: 400 },
    );
  }

  const instanceName = generateInstanceName(ctx.organizationId, name);

  const { data: existingDbInstance, error: existingDbError } = await ctx.supabase
    .from('whatsapp_instances')
    .select('*')
    .eq('organization_id', ctx.organizationId)
    .or(`evolution_instance_name.eq.${instanceName},instance_id.eq.${instanceName}`)
    .maybeSingle();

  if (existingDbError) {
    return NextResponse.json(
      { error: existingDbError.message || 'Falha ao verificar instância existente no banco de dados.' },
      { status: 500 },
    );
  }

  let createdPendingRecord = false;
  let dbInstance = existingDbInstance;

  if (!dbInstance) {
    const { data: createdDbInstance, error: dbError } = await ctx.supabase
      .from('whatsapp_instances')
      .insert({
        organization_id: ctx.organizationId,
        name,
        instance_id: instanceName,
        instance_token: 'pending',
        evolution_instance_name: instanceName,
        status: 'disconnected',
      })
      .select()
      .single();

    if (dbError || !createdDbInstance) {
      return NextResponse.json(
        { error: dbError?.message || 'Falha ao criar registro no banco de dados.' },
        { status: 500 },
      );
    }

    createdPendingRecord = true;
    dbInstance = createdDbInstance;
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null);
  const webhookUrl = appUrl ? `${appUrl.replace(/\/+$/, '')}/api/whatsapp/webhook/${dbInstance.id}` : undefined;

  let evoResult: EvolutionInstanceResult | null = await fetchExistingEvolutionInstance(baseUrl, globalApiKey, instanceName);

  if (!evoResult) {
    try {
      evoResult = await evolution.createInstance(baseUrl, globalApiKey, {
        instanceName,
        integration: 'WHATSAPP-BAILEYS',
        qrcode: false,
        rejectCall: true,
        msgCall: 'Não posso atender ligações no momento. Por favor, envie uma mensagem.',
        groupsIgnore: true,
        alwaysOnline: true,
        readMessages: true,
        readStatus: true,
        syncFullHistory: true,
        ...(webhookUrl
          ? {
              webhook: {
                url: webhookUrl,
                webhookByEvents: false,
                webhookBase64: true,
                events: ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE', 'QRCODE_UPDATED', 'SEND_MESSAGE'],
              },
            }
          : {}),
      });
    } catch (err) {
      console.error('[whatsapp] Failed to create Evolution API instance:', err);
      evoResult = await fetchExistingEvolutionInstance(baseUrl, globalApiKey, instanceName);

      if (!evoResult) {
        if (createdPendingRecord) {
          await ctx.supabase.from('whatsapp_instances').delete().eq('id', dbInstance.id);
        }

        return NextResponse.json({ error: 'Falha ao criar instância na Evolution API.' }, { status: 502 });
      }
    }
  }

  const existingToken =
    typeof dbInstance.instance_token === 'string' && dbInstance.instance_token !== 'pending'
      ? dbInstance.instance_token
      : null;
  const instanceApiKey = getEvolutionInstanceApiKey(evoResult) || existingToken;

  if (!instanceApiKey) {
    console.error('[whatsapp] Evolution API did not return an instance token', {
      instanceName,
      responseKeys: Object.keys(evoResult ?? {}),
      instanceKeys: evoResult && 'instance' in evoResult && evoResult.instance ? Object.keys(evoResult.instance) : [],
      hashKeys: evoResult && 'hash' in evoResult && evoResult.hash ? Object.keys(evoResult.hash) : [],
    });

    if (createdPendingRecord) {
      await ctx.supabase.from('whatsapp_instances').delete().eq('id', dbInstance.id);
    }

    return NextResponse.json(
      { error: 'A instância existe na Evolution, mas a API não retornou a chave de conexão para salvar no CRM.' },
      { status: 502 },
    );
  }

  const { data: updatedInstance, error: updateError } = await ctx.supabase
    .from('whatsapp_instances')
    .update({
      instance_id: getEvolutionInstanceId(evoResult, instanceName),
      evolution_instance_name: getEvolutionInstanceName(evoResult, instanceName),
      instance_token: instanceApiKey,
      webhook_url: webhookUrl,
      status: getEvolutionInstanceStatus(evoResult),
      updated_at: new Date().toISOString(),
    })
    .eq('id', dbInstance.id)
    .select()
    .single();

  if (updateError || !updatedInstance) {
    console.error('[whatsapp] Failed to sync Evolution API instance locally:', updateError);
    return NextResponse.json(
      { error: updateError?.message || 'A instância existe na Evolution, mas o CRM não conseguiu salvar localmente.' },
      { status: 500 },
    );
  }

  const instanceCreds: evolution.EvolutionCredentials = {
    baseUrl,
    apiKey: instanceApiKey,
    instanceName: updatedInstance.evolution_instance_name || instanceName,
  };

  if (webhookUrl) {
    await evolution
      .setWebhook(instanceCreds, {
        enabled: true,
        url: webhookUrl,
        webhookByEvents: false,
        webhookBase64: true,
        events: ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE', 'QRCODE_UPDATED', 'SEND_MESSAGE'],
      })
      .catch((err) => console.error('[whatsapp] Failed to configure webhook:', err));
  }

  await evolution
    .setWebSocket(instanceCreds, {
      enabled: true,
      events: ['MESSAGES_UPSERT', 'MESSAGES_UPDATE', 'CONNECTION_UPDATE', 'QRCODE_UPDATED', 'SEND_MESSAGE'],
    })
    .catch((err) => console.error('[whatsapp] Failed to configure WebSocket:', err));

  await evolution
    .setSettings(instanceCreds, {
      rejectCall: true,
      msgCall: 'Não posso atender ligações no momento. Por favor, envie uma mensagem.',
      groupsIgnore: true,
      alwaysOnline: true,
      readMessages: true,
      readStatus: true,
      syncFullHistory: true,
    })
    .catch((err) => console.error('[whatsapp] Failed to configure instance settings:', err));

  let finalInstance = updatedInstance as WhatsAppInstance;
  try {
    await ensureAuditAIConfigForInstance(ctx.supabase, finalInstance);
    const liveStatus = await evolution.getConnectionState(instanceCreds).catch(() => null);
    const finalStatus = liveStatus
      ? getStoredStatusFromConnectionState(liveStatus.instance?.state)
      : getEvolutionInstanceStatus(evoResult);

    finalInstance = await updateInstance(ctx.supabase, finalInstance.id, {
      ai_enabled: true,
      status: finalStatus,
      ...(finalStatus === 'connected' && !finalInstance.connected_at
        ? { connected_at: new Date().toISOString() }
        : {}),
    });
  } catch (err) {
    console.error('[whatsapp] Failed to ensure default audit AI config:', err);
  }

  return NextResponse.json({ data: finalInstance }, { status: 201 });
}
