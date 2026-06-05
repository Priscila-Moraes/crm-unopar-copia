import type { SupabaseClient } from '@supabase/supabase-js';

export type WhatsAppInstanceHealthStatus = 'connected' | 'disconnected';

export type WhatsAppInstanceHealth = {
  id: string;
  name: string;
  status: WhatsAppInstanceHealthStatus;
  conversas: number;
  mensagens: number;
  contatosCriados: number;
  ultimaMensagem: string | null;
  ultimaAuditoria: {
    score: number | null;
    data: string | null;
  } | null;
};

export type WhatsAppInstanceHealthSource = {
  id: string;
  name: string;
  status?: string | null;
};

export type WhatsAppInstanceHealthStore = {
  listInstances(organizationId: string): Promise<WhatsAppInstanceHealthSource[]>;
  countConversations(organizationId: string, instanceId: string): Promise<number>;
  countConversationsWithContacts(organizationId: string, instanceId: string): Promise<number>;
  countMessages(organizationId: string, instanceId: string): Promise<number>;
  getLatestMessageAt(organizationId: string, instanceId: string): Promise<string | null>;
  getLatestAudit(
    organizationId: string,
    instanceId: string,
  ): Promise<WhatsAppInstanceHealth['ultimaAuditoria']>;
};

type LatestMessageRow = {
  created_at?: string | null;
  whatsapp_timestamp?: string | null;
};

type LatestAuditRow = {
  quality_score?: number | null;
  audit_date?: string | null;
  created_at?: string | null;
};

function normalizeStatus(status: string | null | undefined): WhatsAppInstanceHealthStatus {
  return status === 'connected' ? 'connected' : 'disconnected';
}

function countValue(count: number | null): number {
  return count ?? 0;
}

export async function getWhatsAppInstanceHealth(
  store: WhatsAppInstanceHealthStore,
  organizationId: string,
): Promise<WhatsAppInstanceHealth[]> {
  const instances = await store.listInstances(organizationId);

  return Promise.all(
    instances.map(async (instance) => {
      const [conversas, contatosCriados, mensagens, ultimaMensagem, ultimaAuditoria] = await Promise.all([
        store.countConversations(organizationId, instance.id),
        store.countConversationsWithContacts(organizationId, instance.id),
        store.countMessages(organizationId, instance.id),
        store.getLatestMessageAt(organizationId, instance.id),
        store.getLatestAudit(organizationId, instance.id),
      ]);

      return {
        id: instance.id,
        name: instance.name,
        status: normalizeStatus(instance.status),
        conversas,
        mensagens,
        contatosCriados,
        ultimaMensagem,
        ultimaAuditoria,
      };
    }),
  );
}

export function createSupabaseWhatsAppInstanceHealthStore(
  supabase: SupabaseClient,
): WhatsAppInstanceHealthStore {
  return {
    async listInstances(organizationId) {
      const { data, error } = await supabase
        .from('whatsapp_instances')
        .select('id, name, status')
        .eq('organization_id', organizationId)
        .order('name');

      if (error) throw error;
      return data ?? [];
    },

    async countConversations(organizationId, instanceId) {
      const { count, error } = await supabase
        .from('whatsapp_conversations')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('instance_id', instanceId);

      if (error) throw error;
      return countValue(count);
    },

    async countConversationsWithContacts(organizationId, instanceId) {
      const { count, error } = await supabase
        .from('whatsapp_conversations')
        .select('id', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('instance_id', instanceId)
        .not('contact_id', 'is', null);

      if (error) throw error;
      return countValue(count);
    },

    async countMessages(organizationId, instanceId) {
      const { count, error } = await supabase
        .from('whatsapp_messages')
        .select('id, whatsapp_conversations!inner(instance_id)', { count: 'exact', head: true })
        .eq('organization_id', organizationId)
        .eq('whatsapp_conversations.instance_id', instanceId);

      if (error) throw error;
      return countValue(count);
    },

    async getLatestMessageAt(organizationId, instanceId) {
      const { data, error } = await supabase
        .from('whatsapp_messages')
        .select('created_at, whatsapp_timestamp, whatsapp_conversations!inner(instance_id)')
        .eq('organization_id', organizationId)
        .eq('whatsapp_conversations.instance_id', instanceId)
        .order('whatsapp_timestamp', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<LatestMessageRow>();

      if (error) throw error;
      return data?.whatsapp_timestamp || data?.created_at || null;
    },

    async getLatestAudit(organizationId, instanceId) {
      const { data, error } = await supabase
        .from('whatsapp_pole_audits')
        .select('quality_score, audit_date, created_at')
        .eq('organization_id', organizationId)
        .eq('instance_id', instanceId)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<LatestAuditRow>();

      if (error) throw error;
      if (!data) return null;

      return {
        score: data.quality_score ?? null,
        data: data.audit_date || data.created_at || null,
      };
    },
  };
}
