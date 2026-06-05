import type { SupabaseClient } from '@supabase/supabase-js';
import * as evolution from '@/lib/evolution/client';

export type SyncPhoneInstance = {
  id: string;
  name: string;
  instance_id: string;
  instance_token: string;
  evolution_instance_name?: string | null;
  phone?: string | null;
};

export type InstancePhoneSyncStore = {
  getEvolutionApiUrl(organizationId: string): Promise<string | null>;
  listActiveInstances(organizationId: string): Promise<SyncPhoneInstance[]>;
  updateInstancePhone(instanceId: string, phone: string): Promise<void>;
};

type FetchInstancesFn = (
  baseUrl: string,
  apiKey: string,
  instanceName?: string,
) => Promise<unknown>;

export type InstancePhoneSyncResultItem = {
  instanceId: string;
  name: string;
  status: 'updated' | 'skipped' | 'failed';
  phone?: string;
  reason?: string;
};

export type InstancePhoneSyncResult = {
  ok: true;
  scanned: number;
  updated: number;
  skipped: number;
  failed: number;
  results: InstancePhoneSyncResultItem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizePhoneCandidate(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;

  const raw = String(value).trim();
  if (!raw || raw === '0') return null;

  const beforeJidSuffix = raw.includes('@') ? raw.split('@')[0] : raw;
  const digits = beforeJidSuffix.replace(/\D/g, '');

  if (digits.length < 8 || /^0+$/.test(digits)) return null;
  return digits;
}

export function extractPhoneFromEvolutionInstance(payload: unknown): string | null {
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const phone = extractPhoneFromEvolutionInstance(item);
      if (phone) return phone;
    }
    return null;
  }

  if (!isRecord(payload)) return null;

  const nestedRecords = [payload.instance, payload.data, payload.me].filter(isRecord);
  const candidates = [
    payload.ownerJid,
    payload.owner,
    payload.number,
    payload.phone,
    payload.jid,
    payload.wuid,
    ...nestedRecords.flatMap((record) => [
      record.ownerJid,
      record.owner,
      record.number,
      record.phone,
      record.jid,
      record.wuid,
      record.id,
    ]),
  ];

  for (const candidate of candidates) {
    const phone = normalizePhoneCandidate(candidate);
    if (phone) return phone;
  }

  return null;
}

function normalizeFetchedInstances(payload: unknown): Record<string, unknown>[] {
  if (Array.isArray(payload)) {
    return payload.flatMap((item) => normalizeFetchedInstances(item));
  }

  if (!isRecord(payload)) return [];

  const nested = [payload.instances, payload.data].flatMap((item) => normalizeFetchedInstances(item));
  const instanceRecord = isRecord(payload.instance) ? payload.instance : {};
  const direct = { ...payload, ...instanceRecord };

  const hasInstanceShape =
    typeof direct.name === 'string' ||
    typeof direct.instanceName === 'string' ||
    typeof direct.instanceId === 'string' ||
    typeof direct.id === 'string' ||
    Boolean(extractPhoneFromEvolutionInstance(direct));

  return hasInstanceShape ? [direct, ...nested] : nested;
}

function findFetchedInstance(payload: unknown, instanceName: string): Record<string, unknown> | null {
  const instances = normalizeFetchedInstances(payload);

  return (
    instances.find((item) => {
      const names = [item.name, item.instanceName, item.instanceId, item.id].filter(
        (value): value is string => typeof value === 'string',
      );
      return names.includes(instanceName);
    }) ??
    (instances.length === 1 ? instances[0] : null)
  );
}

function getInstanceName(instance: SyncPhoneInstance): string {
  return instance.evolution_instance_name || instance.instance_id;
}

export async function syncWhatsAppInstancePhones(
  store: InstancePhoneSyncStore,
  organizationId: string,
  options: { fetchInstances?: FetchInstancesFn } = {},
): Promise<InstancePhoneSyncResult> {
  const fetchInstances = options.fetchInstances ?? evolution.fetchInstances;
  const baseUrl = await store.getEvolutionApiUrl(organizationId);

  if (!baseUrl) {
    throw new Error('Evolution API URL não configurada para esta organização.');
  }

  const instances = await store.listActiveInstances(organizationId);
  const results: InstancePhoneSyncResultItem[] = [];

  for (const instance of instances) {
    if (!instance.instance_token || instance.instance_token === 'pending') {
      results.push({
        instanceId: instance.id,
        name: instance.name,
        status: 'skipped',
        reason: 'missing_instance_token',
      });
      continue;
    }

    const instanceName = getInstanceName(instance);

    try {
      const payload = await fetchInstances(baseUrl, instance.instance_token, instanceName);
      const fetchedInstance = findFetchedInstance(payload, instanceName);
      const phone = extractPhoneFromEvolutionInstance(fetchedInstance ?? payload);

      if (!phone) {
        results.push({
          instanceId: instance.id,
          name: instance.name,
          status: 'skipped',
          reason: 'phone_not_found',
        });
        continue;
      }

      if (instance.phone === phone) {
        results.push({
          instanceId: instance.id,
          name: instance.name,
          status: 'skipped',
          phone,
          reason: 'unchanged',
        });
        continue;
      }

      await store.updateInstancePhone(instance.id, phone);
      results.push({
        instanceId: instance.id,
        name: instance.name,
        status: 'updated',
        phone,
      });
    } catch (error) {
      results.push({
        instanceId: instance.id,
        name: instance.name,
        status: 'failed',
        reason: error instanceof Error ? error.message : 'unknown_error',
      });
    }
  }

  return {
    ok: true,
    scanned: instances.length,
    updated: results.filter((item) => item.status === 'updated').length,
    skipped: results.filter((item) => item.status === 'skipped').length,
    failed: results.filter((item) => item.status === 'failed').length,
    results,
  };
}

export function createSupabaseInstancePhoneSyncStore(supabase: SupabaseClient): InstancePhoneSyncStore {
  return {
    async getEvolutionApiUrl(organizationId) {
      const { data, error } = await supabase
        .from('organization_settings')
        .select('evolution_api_url')
        .eq('organization_id', organizationId)
        .single();

      if (error) throw error;
      return data?.evolution_api_url ?? null;
    },

    async listActiveInstances(organizationId) {
      const { data, error } = await supabase
        .from('whatsapp_instances')
        .select('id, name, instance_id, instance_token, evolution_instance_name, phone')
        .eq('organization_id', organizationId)
        .in('status', ['connected', 'connecting'])
        .neq('instance_token', 'pending')
        .order('created_at', { ascending: true });

      if (error) throw error;
      return data ?? [];
    },

    async updateInstancePhone(instanceId, phone) {
      const { error } = await supabase
        .from('whatsapp_instances')
        .update({ phone, updated_at: new Date().toISOString() })
        .eq('id', instanceId);

      if (error) throw error;
    },
  };
}
