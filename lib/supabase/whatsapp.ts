/**
 * Supabase service layer for WhatsApp entities.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  WhatsAppInstance,
  WhatsAppInstanceCreate,
  WhatsAppConversation,
  WhatsAppMessage,
  WhatsAppAIConfig,
  WhatsAppAIConfigUpdate,
  WhatsAppAILog,
  AILogAction,
} from '@/types/whatsapp';

// =============================================================================
// INSTANCES
// =============================================================================

export async function getInstances(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<WhatsAppInstance[]> {
  const { data, error } = await supabase
    .from('whatsapp_instances')
    .select('*')
    .eq('organization_id', organizationId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function getInstance(
  supabase: SupabaseClient,
  instanceId: string,
): Promise<WhatsAppInstance | null> {
  const { data, error } = await supabase
    .from('whatsapp_instances')
    .select('*')
    .eq('id', instanceId)
    .single();

  if (error && error.code !== 'PGRST116') throw error;
  return data ?? null;
}

export async function createInstance(
  supabase: SupabaseClient,
  organizationId: string,
  input: WhatsAppInstanceCreate,
): Promise<WhatsAppInstance> {
  const { data, error } = await supabase
    .from('whatsapp_instances')
    .insert({
      organization_id: organizationId,
      ...input,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateInstance(
  supabase: SupabaseClient,
  instanceId: string,
  updates: Partial<WhatsAppInstance>,
): Promise<WhatsAppInstance> {
  const { data, error } = await supabase
    .from('whatsapp_instances')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', instanceId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteInstance(
  supabase: SupabaseClient,
  instanceId: string,
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_instances')
    .delete()
    .eq('id', instanceId);

  if (error) throw error;
}

// =============================================================================
// CONVERSATIONS
// =============================================================================

export async function getConversations(
  supabase: SupabaseClient,
  organizationId: string,
  options?: {
    instanceId?: string;
    status?: string;
    search?: string;
    includeEmpty?: boolean;
    limit?: number;
    offset?: number;
  },
): Promise<WhatsAppConversation[]> {
  let query = supabase
    .from('whatsapp_conversations')
    .select('*, contact:contacts(id, name, email, phone)')
    .eq('organization_id', organizationId)
    .order('last_message_at', { ascending: false, nullsFirst: false });

  if (options?.instanceId) {
    query = query.eq('instance_id', options.instanceId);
  }
  if (options?.status) {
    query = query.eq('status', options.status);
  }
  if (options?.search) {
    query = query.or(
      `contact_name.ilike.%${options.search}%,phone.ilike.%${options.search}%`,
    );
  }
  if (!options?.includeEmpty && !options?.search) {
    query = query.not('last_message_text', 'is', null);
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }
  if (options?.offset) {
    query = query.range(options.offset, options.offset + (options?.limit ?? 50) - 1);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function getConversation(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<WhatsAppConversation | null> {
  const { data, error } = await supabase
    .from('whatsapp_conversations')
    .select('*, contact:contacts(id, name, email, phone)')
    .eq('id', conversationId)
    .single();

  if (error && error.code !== 'PGRST116') throw error;
  return data ?? null;
}

export async function getOrCreateConversation(
  supabase: SupabaseClient,
  organizationId: string,
  instanceId: string,
  phone: string,
  contactName?: string,
  contactPhoto?: string,
  isGroup?: boolean,
): Promise<WhatsAppConversation> {
  // Try to find existing conversation
  const { data: existing } = await supabase
    .from('whatsapp_conversations')
    .select('*, contact:contacts(id, name, email, phone)')
    .eq('instance_id', instanceId)
    .eq('phone', phone)
    .single();

  if (existing) {
    // Update contact info if provided
    if (contactName || contactPhoto) {
      const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (contactName) updates.contact_name = contactName;
      if (contactPhoto) updates.contact_photo = contactPhoto;
      await supabase
        .from('whatsapp_conversations')
        .update(updates)
        .eq('id', existing.id);
    }
    return existing;
  }

  // Create new conversation
  const { data, error } = await supabase
    .from('whatsapp_conversations')
    .insert({
      instance_id: instanceId,
      organization_id: organizationId,
      phone,
      contact_name: contactName,
      contact_photo: contactPhoto,
      is_group: isGroup ?? false,
    })
    .select('*, contact:contacts(id, name, email, phone)')
    .single();

  if (error) throw error;
  return data;
}

export async function updateConversation(
  supabase: SupabaseClient,
  conversationId: string,
  updates: Partial<WhatsAppConversation>,
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversations')
    .update({ ...updates, updated_at: new Date().toISOString() })
    .eq('id', conversationId);

  if (error) throw error;
}

export async function markConversationRead(
  supabase: SupabaseClient,
  conversationId: string,
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_conversations')
    .update({ unread_count: 0, updated_at: new Date().toISOString() })
    .eq('id', conversationId);

  if (error) throw error;
}

// =============================================================================
// MESSAGES
// =============================================================================

export async function getMessages(
  supabase: SupabaseClient,
  conversationId: string,
  options?: { limit?: number; before?: string },
): Promise<WhatsAppMessage[]> {
  let query = supabase
    .from('whatsapp_messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (options?.before) {
    query = query.lt('created_at', options.before);
  }
  if (options?.limit) {
    query = query.limit(options.limit);
  }

  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function insertMessage(
  supabase: SupabaseClient,
  message: Omit<WhatsAppMessage, 'id' | 'created_at'>,
): Promise<WhatsAppMessage> {
  const { data, error } = await supabase
    .from('whatsapp_messages')
    .insert(message)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateMessageStatus(
  supabase: SupabaseClient,
  evolutionMessageId: string,
  status: string,
): Promise<void> {
  const { error } = await supabase
    .from('whatsapp_messages')
    .update({ status })
    .eq('evolution_message_id', evolutionMessageId);

  if (error) throw error;
}

// =============================================================================
// AI CONFIG
// =============================================================================

const MONITOR_ONLY_SENTINEL = '__CRM_MONITOR_ONLY__';
const DEFAULT_UNOPAR_AUDIT_PROMPT =
  'Você é uma IA de auditoria silenciosa do CRM UNOPAR. Analise as conversas do WhatsApp entre vendedores e leads, identifique sinais de etapa do funil, objeções, modalidade de interesse, curso, valores, documentos, inscrição, pagamento, matrícula ou perda. Não envie mensagens ao aluno. Seu papel é apoiar a gestão: atualizar dados do contato, classificar etiquetas, pontuar o lead e mover o card no Kanban conforme a conversa.';

function getPoloLabelFromInstanceName(instanceName: string): string {
  return instanceName.replace(/\s*-\s*WhatsApp\s*$/i, '').trim() || instanceName.trim() || 'Polo';
}

export async function getAIConfig(
  supabase: SupabaseClient,
  instanceId: string,
): Promise<WhatsAppAIConfig | null> {
  const { data, error } = await supabase
    .from('whatsapp_ai_config')
    .select('*')
    .eq('instance_id', instanceId)
    .single();

  if (error && error.code !== 'PGRST116') throw error;
  if (!data) return null;

  return {
    ...data,
    reply_mode: (data as any).reply_mode ?? (Boolean((data as any).monitor_only) || data.away_message === MONITOR_ONLY_SENTINEL ? 'copilot' : 'auto_reply'),
    stage_move_mode: (data as any).stage_move_mode ?? 'auto_move',
    stage_move_min_confidence: Number((data as any).stage_move_min_confidence ?? 0.60),
    monitor_only: Boolean((data as any).monitor_only) || data.away_message === MONITOR_ONLY_SENTINEL,
    follow_up_sequence: Array.isArray((data as any).follow_up_sequence) ? (data as any).follow_up_sequence : undefined,
  } as WhatsAppAIConfig;
}

export async function upsertAIConfig(
  supabase: SupabaseClient,
  instanceId: string,
  organizationId: string,
  updates: WhatsAppAIConfigUpdate,
): Promise<WhatsAppAIConfig> {
  const { monitor_only, follow_up_sequence: _followUpSequence, ...dbUpdates } = updates;

  if (typeof monitor_only === 'boolean') {
    dbUpdates.away_message = monitor_only ? MONITOR_ONLY_SENTINEL : '';
    if (!(dbUpdates as any).reply_mode) {
      (dbUpdates as any).reply_mode = monitor_only ? 'copilot' : 'auto_reply';
    }
  }

  let { data, error } = await supabase
    .from('whatsapp_ai_config')
    .upsert(
      {
        instance_id: instanceId,
        organization_id: organizationId,
        ...dbUpdates,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'instance_id' },
    )
    .select()
    .single();

  if (error && (error.code === '42703' || error.message?.includes('reply_mode') || error.message?.includes('stage_move'))) {
    const {
      reply_mode: _replyMode,
      stage_move_mode: _stageMoveMode,
      stage_move_min_confidence: _stageMoveMinConfidence,
      ...legacyUpdates
    } = dbUpdates as Record<string, unknown>;

    const retry = await supabase
      .from('whatsapp_ai_config')
      .upsert(
        {
          instance_id: instanceId,
          organization_id: organizationId,
          ...legacyUpdates,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'instance_id' },
      )
      .select()
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error) throw error;
  return {
    ...data,
    reply_mode: (data as any).reply_mode ?? (Boolean((data as any).monitor_only) || data.away_message === MONITOR_ONLY_SENTINEL ? 'copilot' : 'auto_reply'),
    stage_move_mode: (data as any).stage_move_mode ?? 'auto_move',
    stage_move_min_confidence: Number((data as any).stage_move_min_confidence ?? 0.60),
    monitor_only: Boolean((data as any).monitor_only) || data.away_message === MONITOR_ONLY_SENTINEL,
    follow_up_sequence: Array.isArray((data as any).follow_up_sequence) ? (data as any).follow_up_sequence : undefined,
  } as WhatsAppAIConfig;
}

export async function ensureAuditAIConfigForInstance(
  supabase: SupabaseClient,
  instance: WhatsAppInstance,
): Promise<WhatsAppAIConfig> {
  const existing = await getAIConfig(supabase, instance.id);
  if (existing) return existing;

  const { data: template, error } = await supabase
    .from('whatsapp_ai_config')
    .select('*')
    .eq('organization_id', instance.organization_id)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') throw error;

  const poloLabel = getPoloLabelFromInstanceName(instance.name);
  const base = (template ?? {}) as Partial<WhatsAppAIConfig>;

  return upsertAIConfig(supabase, instance.id, instance.organization_id, {
    agent_name: base.agent_name ?? 'Analista de Atendimento',
    agent_role: base.agent_role ?? 'Auditor silencioso de conversas e movimentação do Kanban',
    agent_tone: base.agent_tone ?? 'professional',
    system_prompt: base.system_prompt ?? DEFAULT_UNOPAR_AUDIT_PROMPT,
    reply_delay_ms: base.reply_delay_ms ?? 2000,
    max_messages_per_conversation: base.max_messages_per_conversation ?? 50,
    auto_pause_on_human_reply: base.auto_pause_on_human_reply ?? true,
    greeting_message: '',
    transfer_message: base.transfer_message ?? '',
    working_hours_start: base.working_hours_start ?? null,
    working_hours_end: base.working_hours_end ?? null,
    working_days: Array.isArray(base.working_days) ? base.working_days : [1, 2, 3, 4, 5, 6],
    outside_hours_message: base.outside_hours_message ?? '',
    auto_create_contact: base.auto_create_contact ?? true,
    auto_create_deal: base.auto_create_deal ?? true,
    default_board_id: base.default_board_id ?? null,
    default_stage_id: base.default_stage_id ?? null,
    default_tags: [poloLabel, 'WhatsApp', 'Auditoria IA'],
    memory_enabled: base.memory_enabled ?? true,
    follow_up_enabled: false,
    auto_label_enabled: base.auto_label_enabled ?? true,
    lead_scoring_enabled: base.lead_scoring_enabled ?? true,
    summary_enabled: base.summary_enabled ?? true,
    smart_pause_enabled: base.smart_pause_enabled ?? true,
    monitor_only: true,
    reply_mode: 'copilot',
    stage_move_mode: base.stage_move_mode ?? 'auto_move',
    stage_move_min_confidence: Number(base.stage_move_min_confidence ?? 0.60),
    follow_up_default_delay_minutes: base.follow_up_default_delay_minutes ?? 30,
    follow_up_max_per_conversation: base.follow_up_max_per_conversation ?? 1,
    follow_up_quiet_hours_start: base.follow_up_quiet_hours_start ?? null,
    follow_up_quiet_hours_end: base.follow_up_quiet_hours_end ?? null,
  });
}

// =============================================================================
// AI LOGS
// =============================================================================

export async function insertAILog(
  supabase: SupabaseClient,
  log: {
    conversation_id: string;
    organization_id: string;
    action: AILogAction;
    details?: Record<string, unknown>;
    message_id?: string;
    triggered_by?: string;
  },
): Promise<WhatsAppAILog> {
  const { data, error } = await supabase
    .from('whatsapp_ai_logs')
    .insert({
      ...log,
      details: log.details ?? {},
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getAILogs(
  supabase: SupabaseClient,
  conversationId: string,
  limit = 50,
): Promise<WhatsAppAILog[]> {
  const { data, error } = await supabase
    .from('whatsapp_ai_logs')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) throw error;
  return data ?? [];
}
