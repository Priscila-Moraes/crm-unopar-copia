import { useState, useEffect, useMemo, useCallback } from 'react';
import { Activity, DealView, Contact } from '@/types';
import type { ParsedAction } from '@/types/aiActions';
import { useToast } from '@/context/ToastContext';
import { usePersistedState } from '@/hooks/usePersistedState';
import {
  useActivities,
  useCreateActivity,
  useUpdateActivity,
  useDeleteActivity,
} from '@/lib/query/hooks/useActivitiesQuery';
import { useAuth } from '@/context/AuthContext';
import { useContacts, useCreateContact, useUpdateContact } from '@/lib/query/hooks/useContactsQuery';
import {
  useDealsView,
  useCreateDeal,
  useUpdateDeal,
} from '@/lib/query/hooks/useDealsQuery';
import { useDefaultBoard } from '@/lib/query/hooks/useBoardsQuery';
import { useRealtimeSync } from '@/lib/realtime/useRealtimeSync';
import { useHiddenSuggestionIds, useRecordSuggestionInteraction } from '@/lib/query/hooks/useAISuggestionsQuery';
import { SuggestionType } from '@/lib/supabase/aiSuggestions';
import { isDebugMode, generateFakeContacts, fakeDeal } from '@/lib/debug';
import { supabase } from '@/lib/supabase/client';
import { useWhatsAppConversations, useWhatsAppInstances } from '@/lib/query/whatsapp';
import type { WhatsAppConversation } from '@/types/whatsapp';
import { getLeadIdleInfo } from '../utils/leadIdleTime';

const ALL_INSTANCES = 'ALL';
const INBOX_CONVERSATION_LIMIT = 500;
const QUICK_FILTER_BATCH_SIZE = 200;

const normalizeText = (value: unknown) =>
  String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

const normalizePhone = (value: unknown) => String(value ?? '').replace(/\D/g, '');

const stripWhatsAppSuffix = (value: unknown) =>
  String(value ?? '').replace(/\s*-\s*WhatsApp\s*$/i, '').trim();

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : null;

const readRecordValue = (source: unknown, keys: string[]) => {
  const record = asRecord(source);
  if (!record) return undefined;

  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }

  return undefined;
};

const readNestedRecordValue = (source: unknown, keys: string[]) => {
  const directValue = readRecordValue(source, keys);
  if (directValue !== undefined) return directValue;

  const record = asRecord(source);
  if (!record) return undefined;

  const nestedSources = [record.customFields, record.custom_fields];
  for (const nestedSource of nestedSources) {
    const nestedValue = readRecordValue(nestedSource, keys);
    if (nestedValue !== undefined) return nestedValue;
  }

  return undefined;
};

const chunkArray = <T,>(items: T[], size: number): T[][] => {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const getConversationTimestamp = (conversation: WhatsAppConversation) => {
  const timestamp = Date.parse(conversation.last_message_at || conversation.updated_at || conversation.created_at || '');
  return Number.isFinite(timestamp) ? timestamp : 0;
};

const normalizeRiskLevel = (value: unknown) => {
  const normalized = normalizeText(value).replace(/[\s-]+/g, '_');
  if (['high', 'alto', 'alta', 'critical', 'critico', 'critica'].includes(normalized)) return 'high';
  if (['medium', 'medio', 'media'].includes(normalized)) return 'medium';
  if (['low', 'baixo', 'baixa'].includes(normalized)) return 'low';
  return normalized;
};

const readOperationalRiskLevel = (row: OperationalSignalRow) => {
  const riskValue =
    readRecordValue(row, ['risk_level', 'riskLevel', 'risk']) ??
    readRecordValue(row.lead_profile, ['risk_level', 'riskLevel', 'risk']) ??
    readRecordValue(row.sales_profile, ['risk_level', 'riskLevel', 'risk']) ??
    readRecordValue(row.pipeline_decision, ['risk_level', 'riskLevel', 'risk', 'priority', 'urgency']);

  return normalizeRiskLevel(riskValue);
};

type LeadScoreSignalRow = {
  conversation_id: string;
  score: number | null;
};

type OperationalSignalRow = {
  conversation_id: string;
  lead_profile: Record<string, unknown> | null;
  sales_profile: Record<string, unknown> | null;
  pipeline_decision: Record<string, unknown> | null;
};

type RecentInboundSignalRow = {
  conversation_id: string;
};

type ConversationSignals = {
  leadScoresByConversation: Map<string, number>;
  riskLevelsByConversation: Map<string, string>;
  recentInboundConversationIds: Set<string>;
  loaded: boolean;
};

const createEmptyConversationSignals = (): ConversationSignals => ({
  leadScoresByConversation: new Map(),
  riskLevelsByConversation: new Map(),
  recentInboundConversationIds: new Set(),
  loaded: false,
});

// Tipos para sugestões de IA (BIRTHDAY removido - será implementado em widget separado)
export type AISuggestionType = 'UPSELL' | 'RESCUE' | 'STALLED';

export interface AISuggestion {
  id: string;
  type: AISuggestionType;
  title: string;
  description: string;
  priority: 'high' | 'medium' | 'low';
  data: {
    deal?: DealView;
    contact?: Contact;
    instanceId?: string | null;
    instanceName?: string;
    stageLabel?: string;
    daysSinceUpdate?: number | null;
    actionLabel?: string;
  };
  createdAt: string;
}

export type ViewMode = 'overview' | 'list' | 'focus';
export type InboxQuickFilter = 'atrasados' | 'hoje' | 'criticos' | 'pendencias' | null;

export type InboxQuickFilterCounts = Record<Exclude<InboxQuickFilter, null>, number>;

export interface InboxFilteredConversation {
  id: string;
  contactName: string;
  phone: string;
  instanceId: string;
  instanceName: string;
  contactId?: string | null;
  lastMessageAt?: string;
  lastMessageText?: string;
  leadScore?: number | null;
  riskLevel?: string | null;
}

// Item unificado para o modo Focus (atividade ou sugestão)
export interface FocusItem {
  id: string;
  type: 'activity' | 'suggestion';
  priority: number; // 0 = mais urgente
  data: Activity | AISuggestion;
}

/**
 * Hook React `useInboxController` que encapsula uma lógica reutilizável.
 * @returns {{ isLoading: boolean; viewMode: ViewMode; setViewMode: Dispatch<SetStateAction<ViewMode>>; briefing: string | null; isGeneratingBriefing: boolean; ... 23 more ...; handleSelectActivity: (id: string) => void; }} Retorna um valor do tipo `{ isLoading: boolean; viewMode: ViewMode; setViewMode: Dispatch<SetStateAction<ViewMode>>; briefing: string | null; isGeneratingBriefing: boolean; ... 23 more ...; handleSelectActivity: (id: string) => void; }`.
 */
export const useInboxController = () => {
  // Auth (single-tenant com multiusuário). Mantemos profile para permissões/owner.
  const { profile } = useAuth();

  // State para modo de visualização (persiste no localStorage)
  const [viewMode, setViewMode] = usePersistedState<ViewMode>('inbox_view_mode', 'overview');
  const [selectedInstanceId, setSelectedInstanceId] = usePersistedState<string>('inbox_selected_instance_id', ALL_INSTANCES);
  const [activeFilter, setActiveFilter] = useState<InboxQuickFilter>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [conversationSignals, setConversationSignals] = useState<ConversationSignals>(() => createEmptyConversationSignals());

  // TanStack Query hooks
  const { data: activities = [], isLoading: activitiesLoading } = useActivities();
  const { data: contacts = [], isLoading: contactsLoading } = useContacts();
  const { data: deals = [], isLoading: dealsLoading } = useDealsView();
  const { data: instances = [], isLoading: instancesLoading } = useWhatsAppInstances();
  const { data: conversations = [], isLoading: conversationsLoading } = useWhatsAppConversations({
    includeEmpty: true,
    instanceId: selectedInstanceId === ALL_INSTANCES ? undefined : selectedInstanceId,
    limit: INBOX_CONVERSATION_LIMIT,
  });
  const { data: defaultBoard } = useDefaultBoard();

  const createActivityMutation = useCreateActivity();
  const updateActivityMutation = useUpdateActivity();
  const deleteActivityMutation = useDeleteActivity();
  const createContactMutation = useCreateContact();
  const updateContactMutation = useUpdateContact();
  const createDealMutation = useCreateDeal();
  const updateDealMutation = useUpdateDeal();

  // Enable realtime sync
  useRealtimeSync('activities');
  useRealtimeSync('deals');

  const activeBoardId = defaultBoard?.id || '';
  const activeBoard = defaultBoard;

  const { showToast } = useToast();

  // Persisted AI suggestion interactions
  const { data: hiddenSuggestionIds = new Set<string>() } = useHiddenSuggestionIds();
  const recordInteraction = useRecordSuggestionInteraction();

  // State para briefing
  const [briefing, setBriefing] = useState<string | null>(null);
  const [isGeneratingBriefing, setIsGeneratingBriefing] = useState(false);

  const isLoading =
    activitiesLoading ||
    contactsLoading ||
    dealsLoading ||
    instancesLoading ||
    conversationsLoading;

  // --- Datas de referência ---
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const tomorrow = useMemo(() => {
    const d = new Date(today);
    d.setDate(d.getDate() + 1);
    return d;
  }, [today]);

  const thirtyDaysAgo = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d;
  }, []);

  const instancesById = useMemo(
    () => new Map(instances.map(instance => [instance.id, instance])),
    [instances]
  );

  const dealsById = useMemo(
    () => new Map(deals.map(deal => [deal.id, deal])),
    [deals]
  );

  const contactsById = useMemo(
    () => new Map(contacts.map(contact => [contact.id, contact])),
    [contacts]
  );

  const selectedInstanceName = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return 'Todos os polos';
    return instancesById.get(selectedInstanceId)?.name || 'Polo selecionado';
  }, [instancesById, selectedInstanceId]);

  useEffect(() => {
    if (selectedInstanceId !== ALL_INSTANCES && instances.length > 0 && !instancesById.has(selectedInstanceId)) {
      setSelectedInstanceId(ALL_INSTANCES);
    }
  }, [instances.length, instancesById, selectedInstanceId, setSelectedInstanceId]);

  useEffect(() => {
    setBriefing(null);
  }, [selectedInstanceId]);

  const conversationInstanceByContactId = useMemo(() => {
    const map = new Map<string, string>();

    for (const conversation of conversations) {
      if (conversation.contact_id) map.set(conversation.contact_id, conversation.instance_id);
      if (conversation.contact?.id) map.set(conversation.contact.id, conversation.instance_id);
    }

    return map;
  }, [conversations]);

  const conversationInstanceByPhone = useMemo(() => {
    const map = new Map<string, string>();

    for (const conversation of conversations) {
      const phone = normalizePhone(conversation.phone);
      const contactPhone = normalizePhone(conversation.contact?.phone);

      if (phone) map.set(phone, conversation.instance_id);
      if (contactPhone) map.set(contactPhone, conversation.instance_id);
    }

    return map;
  }, [conversations]);

  const conversationInstanceByName = useMemo(() => {
    const map = new Map<string, string>();

    for (const conversation of conversations) {
      const contactName = normalizeText(conversation.contact_name || conversation.contact?.name);
      if (contactName) map.set(contactName, conversation.instance_id);
    }

    return map;
  }, [conversations]);

  const instanceSearchTerms = useMemo(
    () =>
      instances.map(instance => ({
        id: instance.id,
        terms: [
          instance.name,
          stripWhatsAppSuffix(instance.name),
          instance.phone,
          instance.instance_id,
          instance.evolution_instance_name,
        ]
          .map(normalizeText)
          .filter(term => term.length >= 3),
      })),
    [instances]
  );

  const findInstanceByText = useCallback(
    (value: unknown) => {
      const text = normalizeText(value);
      if (!text) return null;

      const match = instanceSearchTerms.find(instance =>
        instance.terms.some(term => text.includes(term) || term.includes(text))
      );

      return match?.id || null;
    },
    [instanceSearchTerms]
  );

  const findInstanceByPhone = useCallback(
    (value: unknown) => {
      const phone = normalizePhone(value);
      if (!phone) return null;

      return (
        conversationInstanceByPhone.get(phone) ||
        instances.find(instance => {
          const instancePhone = normalizePhone(instance.phone);
          return instancePhone && (phone.endsWith(instancePhone) || instancePhone.endsWith(phone));
        })?.id ||
        null
      );
    },
    [conversationInstanceByPhone, instances]
  );

  const resolveContactInstanceId = useCallback(
    (contact?: Contact | null): string | null => {
      if (!contact) return null;

      const directValue = readNestedRecordValue(contact, [
        'whatsappInstanceId',
        'whatsapp_instance_id',
        'instanceId',
        'instance_id',
        'poloInstanceId',
        'polo_instance_id',
      ]);
      if (typeof directValue === 'string' && instancesById.has(directValue)) return directValue;

      const phoneMatch = findInstanceByPhone(contact.phone);
      if (phoneMatch) return phoneMatch;

      const idMatch = conversationInstanceByContactId.get(contact.id);
      if (idMatch) return idMatch;

      const nameMatch = conversationInstanceByName.get(normalizeText(contact.name));
      if (nameMatch) return nameMatch;

      const textValue = readNestedRecordValue(contact, [
        'polo',
        'Polo',
        'unidade',
        'campus',
        'instanceName',
        'instance_name',
      ]);

      return findInstanceByText(textValue || contact.notes || contact.name);
    },
    [
      conversationInstanceByContactId,
      conversationInstanceByName,
      findInstanceByPhone,
      findInstanceByText,
      instancesById,
    ]
  );

  const resolveDealInstanceId = useCallback(
    (deal?: DealView | null): string | null => {
      if (!deal) return null;

      const directValue = readNestedRecordValue(deal, [
        'whatsappInstanceId',
        'whatsapp_instance_id',
        'instanceId',
        'instance_id',
        'poloInstanceId',
        'polo_instance_id',
      ]);
      if (typeof directValue === 'string' && instancesById.has(directValue)) return directValue;

      const contactMatch = resolveContactInstanceId(contactsById.get(deal.contactId));
      if (contactMatch) return contactMatch;

      const textValue = readNestedRecordValue(deal, [
        'polo',
        'Polo',
        'unidade',
        'campus',
        'instanceName',
        'instance_name',
      ]);

      return findInstanceByText([
        textValue,
        deal.title,
        deal.contactName,
        deal.contactEmail,
        deal.companyName,
        deal.clientCompanyName,
        deal.tags?.join(' '),
      ].filter(Boolean).join(' '));
    },
    [contactsById, findInstanceByText, instancesById, resolveContactInstanceId]
  );

  const resolveActivityInstanceId = useCallback(
    (activity: Activity): string | null => {
      const directValue = readNestedRecordValue(activity, [
        'whatsappInstanceId',
        'whatsapp_instance_id',
        'instanceId',
        'instance_id',
        'poloInstanceId',
        'polo_instance_id',
      ]);
      if (typeof directValue === 'string' && instancesById.has(directValue)) return directValue;

      const dealMatch = resolveDealInstanceId(activity.dealId ? dealsById.get(activity.dealId) : undefined);
      if (dealMatch) return dealMatch;

      const contactMatch = resolveContactInstanceId(activity.contactId ? contactsById.get(activity.contactId) : undefined);
      if (contactMatch) return contactMatch;

      const participantMatch = activity.participantContactIds
        ?.map(id => resolveContactInstanceId(contactsById.get(id)))
        .find(Boolean);
      if (participantMatch) return participantMatch;

      return findInstanceByText([
        activity.title,
        activity.description,
        activity.dealTitle,
      ].filter(Boolean).join(' '));
    },
    [contactsById, dealsById, findInstanceByText, instancesById, resolveContactInstanceId, resolveDealInstanceId]
  );

  const scopedActivities = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return activities;
    return activities.filter(activity => resolveActivityInstanceId(activity) === selectedInstanceId);
  }, [activities, resolveActivityInstanceId, selectedInstanceId]);

  const scopedContacts = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return contacts;
    return contacts.filter(contact => resolveContactInstanceId(contact) === selectedInstanceId);
  }, [contacts, resolveContactInstanceId, selectedInstanceId]);

  const scopedDeals = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return deals;
    return deals.filter(deal => resolveDealInstanceId(deal) === selectedInstanceId);
  }, [deals, resolveDealInstanceId, selectedInstanceId]);

  const scopedConversations = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return conversations;
    return conversations.filter(conversation => conversation.instance_id === selectedInstanceId);
  }, [conversations, selectedInstanceId]);

  const scopedConversationIdsKey = useMemo(
    () => scopedConversations.map(conversation => conversation.id).join('|'),
    [scopedConversations]
  );

  useEffect(() => {
    const conversationIds = scopedConversationIdsKey ? scopedConversationIdsKey.split('|').filter(Boolean) : [];

    if (!supabase || conversationIds.length === 0) {
      setConversationSignals(createEmptyConversationSignals());
      return;
    }

    let isMounted = true;

    const loadConversationSignals = async () => {
      const leadScoresByConversation = new Map<string, number>();
      const riskLevelsByConversation = new Map<string, string>();
      const recentInboundConversationIds = new Set<string>();
      const recentInboundCutoff = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

      for (const ids of chunkArray(conversationIds, QUICK_FILTER_BATCH_SIZE)) {
        const [scoresResult, operationalResult, inboundResult] = await Promise.all([
          supabase
            .from('whatsapp_lead_scores')
            .select('conversation_id, score')
            .in('conversation_id', ids),
          supabase
            .from('whatsapp_operational_intelligence')
            .select('*')
            .in('conversation_id', ids),
          supabase
            .from('whatsapp_messages')
            .select('conversation_id')
            .in('conversation_id', ids)
            .eq('from_me', false)
            .or(`whatsapp_timestamp.gte.${recentInboundCutoff},created_at.gte.${recentInboundCutoff}`),
        ]);

        if (scoresResult.error) {
          console.warn('Inbox quick filters optional query failed: whatsapp_lead_scores', scoresResult.error);
        } else {
          for (const row of (scoresResult.data ?? []) as LeadScoreSignalRow[]) {
            if (typeof row.score === 'number') leadScoresByConversation.set(row.conversation_id, row.score);
          }
        }

        if (operationalResult.error) {
          console.warn('Inbox quick filters optional query failed: whatsapp_operational_intelligence', operationalResult.error);
        } else {
          for (const row of (operationalResult.data ?? []) as OperationalSignalRow[]) {
            const riskLevel = readOperationalRiskLevel(row);
            if (riskLevel) riskLevelsByConversation.set(row.conversation_id, riskLevel);
          }
        }

        if (inboundResult.error) {
          console.warn('Inbox quick filters optional query failed: whatsapp_messages', inboundResult.error);
        } else {
          for (const row of (inboundResult.data ?? []) as RecentInboundSignalRow[]) {
            recentInboundConversationIds.add(row.conversation_id);
          }
        }
      }

      if (!isMounted) return;
      setConversationSignals({
        leadScoresByConversation,
        riskLevelsByConversation,
        recentInboundConversationIds,
        loaded: true,
      });
    };

    loadConversationSignals();

    return () => {
      isMounted = false;
    };
  }, [scopedConversationIdsKey]);

  const getSuggestionInstanceName = useCallback(
    (instanceId?: string | null) => {
      if (!instanceId) return selectedInstanceName;
      return instancesById.get(instanceId)?.name || selectedInstanceName;
    },
    [instancesById, selectedInstanceName]
  );

  /**
   * Performance: avoid parsing/sorting dates three times.
   * We bucket activities in one pass using timestamps, then sort once per bucket.
   */
  const activityBuckets = useMemo(() => {
    const overdue: Array<{ a: Activity; ts: number }> = [];
    const todayList: Array<{ a: Activity; ts: number }> = [];
    const upcoming: Array<{ a: Activity; ts: number }> = [];

    const todayTs = today.getTime();
    const tomorrowTs = tomorrow.getTime();

    for (const a of scopedActivities) {
      if (a.completed) continue;
      const ts = Date.parse(a.date);
      if (ts < todayTs) overdue.push({ a, ts });
      else if (ts < tomorrowTs) todayList.push({ a, ts });
      else upcoming.push({ a, ts });
    }

    overdue.sort((x, y) => x.ts - y.ts);
    todayList.sort((x, y) => x.ts - y.ts);
    upcoming.sort((x, y) => x.ts - y.ts);

    return {
      overdue: overdue.map(x => x.a),
      today: todayList.map(x => x.a),
      upcoming: upcoming.map(x => x.a),
    };
  }, [scopedActivities, today, tomorrow]);

  // --- Atividades Filtradas ---
  const overdueActivities = activityBuckets.overdue;
  const todayActivities = activityBuckets.today;
  const upcomingActivities = activityBuckets.upcoming;

  // Separar Compromissos (CALL, MEETING) vs Tarefas (TASK, EMAIL, NOTE)
  const todayMeetings = useMemo(
    () => todayActivities.filter(a => a.type === 'CALL' || a.type === 'MEETING'),
    [todayActivities]
  );

  const todayTasks = useMemo(
    () => todayActivities.filter(a => a.type !== 'CALL' && a.type !== 'MEETING'),
    [todayActivities]
  );

  // --- Sugestões de IA (do Radar) ---
  const currentMonth = new Date().getMonth() + 1;

  // Aniversariantes do mês
  const birthdaysThisMonth = useMemo(
    () =>
      scopedContacts.filter(c => {
        if (!c.birthDate) return false;
        const birthMonth = parseInt(c.birthDate.split('-')[1]);
        return birthMonth === currentMonth;
      }),
    [scopedContacts, currentMonth]
  );

  // Negócios estagnados (> 7 dias sem update)
  const stalledDeals = useMemo(
    () =>
      scopedDeals.filter(d => {
        const isClosed = d.isWon || d.isLost;
        const idleInfo = getLeadIdleInfo(d.updatedAt);
        return !isClosed && idleInfo !== null && idleInfo.days >= 7;
      }),
    [scopedDeals]
  );

  // Oportunidades de Upsell (ganhos há > 30 dias)
  const upsellDeals = useMemo(
    () =>
      scopedDeals.filter(d => {
        const isWon = d.isWon;
        const lastUpdateTs = Date.parse(d.updatedAt);
        return isWon && lastUpdateTs < thirtyDaysAgo.getTime();
      }),
    [scopedDeals, thirtyDaysAgo]
  );

  // Clientes em risco de churn (inativos há > 30 dias)
  const rescueContacts = useMemo(
    () =>
      scopedContacts.filter(c => {
        // Padrão de mercado: considerar apenas clientes ativos (não leads)
        if (c.status !== 'ACTIVE' || c.stage !== 'CUSTOMER') return false;

        const createdAtTs = Date.parse(c.createdAt);

        // Sem histórico: carência de 30d após criação
        if (!c.lastInteraction && !c.lastPurchaseDate) {
          return createdAtTs < thirtyDaysAgo.getTime();
        }

        // Com histórico: pega a data mais recente entre interação e compra
        const lastInteractionTs = c.lastInteraction ? Date.parse(c.lastInteraction) : null;
        const lastPurchaseTs = c.lastPurchaseDate ? Date.parse(c.lastPurchaseDate) : null;
        const lastActivityTs =
          lastInteractionTs != null && lastPurchaseTs != null
            ? Math.max(lastInteractionTs, lastPurchaseTs)
            : lastInteractionTs ?? lastPurchaseTs;

        return lastActivityTs !== null && lastActivityTs < thirtyDaysAgo.getTime();
      }),
    [scopedContacts, thirtyDaysAgo]
  );

  // Smart Scoring: Calculate priority based on value, probability, and time
  // Performance: keep scoring fn stable to avoid invalidating memoized pipelines.
  const calculateDealScore = useCallback((deal: DealView, type: 'STALLED' | 'UPSELL'): number => {
    const value = deal.value || 0;
    const probability = deal.probability || 50;
    const daysSinceUpdate = getLeadIdleInfo(deal.updatedAt)?.days ?? 0;

    // Base score from value (log scale to handle big differences)
    const valueScore = Math.log10(Math.max(value, 1)) * 10;

    // Probability factor (higher prob = higher urgency for stalled, lower for upsell)
    const probFactor = type === 'STALLED' ? probability / 100 : (100 - probability) / 100;

    // Time decay: older = more urgent
    const timeFactor = Math.min(daysSinceUpdate / 30, 2); // Cap at 2x for very old deals

    return (valueScore * probFactor * (1 + timeFactor));
  }, []);

  // Gerar sugestões de IA como objetos com scoring inteligente
  const aiSuggestions = useMemo((): AISuggestion[] => {
    const suggestions: AISuggestion[] = [];
    const nowIso = new Date().toISOString();

    // Stalled/Rescue - Score and rank
    const scoredStalledDeals = stalledDeals
      .map(deal => ({ deal, score: calculateDealScore(deal, 'STALLED') }))
      .sort((a, b) => b.score - a.score);

    scoredStalledDeals.forEach(({ deal, score }) => {
      const id = `stalled-${deal.id}`;
      if (!hiddenSuggestionIds.has(id)) {
        const idleInfo = getLeadIdleInfo(deal.updatedAt);
        const instanceId = resolveDealInstanceId(deal);
        const instanceName = getSuggestionInstanceName(instanceId);
        const stageLabel = deal.stageLabel || 'etapa atual';

        suggestions.push({
          id,
          type: 'STALLED',
          title: `Lead parado ${idleInfo?.label ?? '—'}`,
          description: `${instanceName} • ${deal.title} parado em ${stageLabel}`,
          priority: score > 30 ? 'high' : score > 15 ? 'medium' : 'low',
          data: {
            deal,
            instanceId,
            instanceName,
            stageLabel,
            daysSinceUpdate: idleInfo?.days ?? null,
            actionLabel: 'Criar retomada',
          },
          createdAt: nowIso,
        });
      }
    });

    // Upsell - Score and rank
    const scoredUpsellDeals = upsellDeals
      .map(deal => ({ deal, score: calculateDealScore(deal, 'UPSELL') }))
      .sort((a, b) => b.score - a.score);

    scoredUpsellDeals.forEach(({ deal, score }) => {
      const id = `upsell-${deal.id}`;
      if (!hiddenSuggestionIds.has(id)) {
        const daysSinceClose = Math.floor((Date.now() - Date.parse(deal.updatedAt)) / (1000 * 60 * 60 * 24));
        const instanceId = resolveDealInstanceId(deal);
        const instanceName = getSuggestionInstanceName(instanceId);

        suggestions.push({
          id,
          type: 'UPSELL',
          title: 'Oportunidade de matrícula',
          description: `${instanceName} • ${deal.title} com sinais para acompanhamento`,
          priority: score > 25 ? 'high' : score > 10 ? 'medium' : 'low',
          data: {
            deal,
            instanceId,
            instanceName,
            daysSinceUpdate: daysSinceClose,
            actionLabel: 'Acompanhar matrícula',
          },
          createdAt: nowIso,
        });
      }
    });

    // Clientes em risco de churn (RESCUE)
    rescueContacts.forEach(contact => {
      const id = `rescue-${contact.id}`;
      if (!hiddenSuggestionIds.has(id)) {
        const lastDate = contact.lastInteraction || contact.lastPurchaseDate;
        const daysSince = lastDate
          ? Math.floor((Date.now() - Date.parse(lastDate)) / (1000 * 60 * 60 * 24))
          : null;
        const instanceId = resolveContactInstanceId(contact);
        const instanceName = getSuggestionInstanceName(instanceId);

        suggestions.push({
          id,
          type: 'RESCUE',
          title: 'Lead sem retorno',
          description: daysSince
            ? `${instanceName} • ${contact.name} sem interação há ${daysSince} dias`
            : `${instanceName} • ${contact.name} sem histórico recente`,
          priority: daysSince && daysSince > 60 ? 'high' : 'medium',
          data: {
            contact,
            instanceId,
            instanceName,
            daysSinceUpdate: daysSince,
            actionLabel: 'Retomar',
          },
          createdAt: nowIso,
        });
      }
    });

    return suggestions.sort((a, b) => {
      const priorityOrder = { high: 0, medium: 1, low: 2 };
      return priorityOrder[a.priority] - priorityOrder[b.priority];
    });
  }, [
    upsellDeals,
    stalledDeals,
    rescueContacts,
    hiddenSuggestionIds,
    calculateDealScore,
    resolveDealInstanceId,
    resolveContactInstanceId,
    getSuggestionInstanceName,
  ]);

  const inboxFilterBuckets = useMemo(() => {
    const buckets: Record<Exclude<InboxQuickFilter, null>, InboxFilteredConversation[]> = {
      atrasados: [],
      hoje: [],
      criticos: [],
      pendencias: [],
    };
    const now = Date.now();
    const twentyFourHoursAgo = now - 24 * 60 * 60 * 1000;
    const todayTs = today.getTime();
    const recentInboundConversationIds = conversationSignals.recentInboundConversationIds;
    const signalsLoaded = conversationSignals.loaded;

    for (const conversation of scopedConversations) {
      const lastMessageAt = getConversationTimestamp(conversation);
      const contactId = conversation.contact_id || conversation.contact?.id || null;
      const hasContact = Boolean(contactId);
      const leadScore = conversationSignals.leadScoresByConversation.get(conversation.id) ?? null;
      const riskLevel = conversationSignals.riskLevelsByConversation.get(conversation.id) ?? null;
      const instanceName = instancesById.get(conversation.instance_id)?.name || 'Polo não identificado';
      const item: InboxFilteredConversation = {
        id: conversation.id,
        contactName: conversation.contact_name || conversation.contact?.name || conversation.phone || 'Lead sem nome',
        phone: conversation.phone,
        instanceId: conversation.instance_id,
        instanceName,
        contactId,
        lastMessageAt: conversation.last_message_at,
        lastMessageText: conversation.last_message_text,
        leadScore,
        riskLevel,
      };

      if (hasContact && lastMessageAt < twentyFourHoursAgo) {
        buckets.atrasados.push(item);
      }
      if (lastMessageAt >= todayTs) {
        buckets.hoje.push(item);
      }
      if (riskLevel === 'high' || (typeof leadScore === 'number' && leadScore < 30)) {
        buckets.criticos.push(item);
      }
      if (hasContact && signalsLoaded && !recentInboundConversationIds.has(conversation.id)) {
        buckets.pendencias.push(item);
      }
    }

    for (const key of Object.keys(buckets) as Array<Exclude<InboxQuickFilter, null>>) {
      buckets[key].sort((a, b) => {
        const aTs = Date.parse(a.lastMessageAt || '');
        const bTs = Date.parse(b.lastMessageAt || '');
        return (Number.isFinite(bTs) ? bTs : 0) - (Number.isFinite(aTs) ? aTs : 0);
      });
    }

    return buckets;
  }, [conversationSignals, instancesById, scopedConversations, today]);

  const inboxQuickFilterCounts = useMemo<InboxQuickFilterCounts>(
    () => ({
      atrasados: inboxFilterBuckets.atrasados.length,
      hoje: inboxFilterBuckets.hoje.length,
      criticos: inboxFilterBuckets.criticos.length,
      pendencias: inboxFilterBuckets.pendencias.length,
    }),
    [inboxFilterBuckets]
  );

  const filteredInboxConversations = activeFilter ? inboxFilterBuckets[activeFilter] : [];

  const toggleQuickFilter = useCallback((filter: Exclude<InboxQuickFilter, null>) => {
    setActiveFilter(activeFilter === filter ? null : filter);
  }, [activeFilter]);

  const clearQuickFilter = useCallback(() => {
    setActiveFilter(null);
  }, []);

  // --- Gerar Briefing via Edge Function (sem necessidade de API key no localStorage) ---
  useEffect(() => {
    let isMounted = true;
    const fetchBriefing = async () => {
      if (briefing) return;

      // Skip AI call if there's nothing to analyze (database empty or no pending items)
      const hasData = birthdaysThisMonth.length > 0 || stalledDeals.length > 0 ||
        overdueActivities.length > 0 || upsellDeals.length > 0;

      if (!hasData) {
        setBriefing(`Caixa de Entrada limpa em ${selectedInstanceName}. Nenhuma pendência no momento.`);
        return;
      }

      setIsGeneratingBriefing(true);

      try {
        const radarData = {
          birthdays: birthdaysThisMonth.map(c => ({ name: c.name, birthDate: c.birthDate })),
          stalledDeals: stalledDeals.length,
          overdueActivities: overdueActivities.length,
          upsellDeals: upsellDeals.length,
        };

        const { generateDailyBriefing } = await import('@/lib/ai/tasksClient');
        const text = await generateDailyBriefing(radarData);

        if (isMounted) {
          setBriefing(text || 'Nenhuma pendência crítica. Bom trabalho!');
        }
      } catch (error: any) {
        if (isMounted) {
          // Fallback message if AI proxy fails
          const fallback = `Você tem ${overdueActivities.length} atividades atrasadas, ${stalledDeals.length} leads parados e ${upsellDeals.length} oportunidades de matrícula em ${selectedInstanceName}.`;
          setBriefing(fallback);
        }
      } finally {
        if (isMounted) {
          setIsGeneratingBriefing(false);
        }
      }
    };

    fetchBriefing();
    return () => {
      isMounted = false;
    };
  }, [birthdaysThisMonth.length, stalledDeals.length, overdueActivities.length, upsellDeals.length, selectedInstanceName]);

  // --- Handlers para Atividades ---

  const handleCreateAction = (action: ParsedAction) => {
    createActivityMutation.mutate({
      activity: {
        title: action.title,
        type: action.type,
        description: '',
        date: action.date || new Date().toISOString(),
        dealId: '',
        dealTitle: '',
        completed: false,
        user: { name: 'Eu', avatar: '' },
      },
    });

    showToast(`Atividade criada: ${action.title}`, 'success');
  };

  const handleCompleteActivity = (id: string) => {
    const activity = activities.find(a => a.id === id);
    if (activity) {
      updateActivityMutation.mutate(
        { id, updates: { completed: !activity.completed } },
        {
          onSuccess: () => {
            showToast(activity.completed ? 'Atividade reaberta' : 'Atividade concluída!', 'success');
          },
        }
      );
    }
  };

  const handleSnoozeActivity = (id: string, days: number = 1) => {
    const activity = activities.find(a => a.id === id);
    if (activity) {
      const newDate = new Date(activity.date);
      newDate.setDate(newDate.getDate() + days);
      updateActivityMutation.mutate(
        { id, updates: { date: newDate.toISOString() } },
        {
          onSuccess: () => {
            showToast(`Adiado para ${newDate.toLocaleDateString('pt-BR')}`, 'success');
          },
        }
      );
    }
  };

  const handleDiscardActivity = (id: string) => {
    deleteActivityMutation.mutate(id, {
      onSuccess: () => {
        showToast('Atividade removida', 'info');
      },
    });
  };

  // --- Handlers para Sugestões de IA ---

  const handleAcceptSuggestion = (suggestion: AISuggestion) => {
    switch (suggestion.type) {
      case 'UPSELL':
        if (suggestion.data.deal) {
          const deal = suggestion.data.deal;

          const due = new Date();
          due.setDate(due.getDate() + 1);
          due.setHours(10, 0, 0, 0);

          createActivityMutation.mutate({
            activity: {
              title: `Acompanhar matrícula: ${deal.title}`,
              type: 'TASK',
              description: `Acompanhar oportunidade no polo ${suggestion.data.instanceName || selectedInstanceName}. Conferir valores, documentação e próximo passo com o aluno.`,
              date: due.toISOString(),
              dealId: deal.id,
              contactId: deal.contactId,
              clientCompanyId: deal.clientCompanyId,
              participantContactIds: deal.contactId ? [deal.contactId] : [],
              dealTitle: deal.title,
              completed: false,
              user: { name: 'Eu', avatar: '' },
            },
          });
          showToast('Tarefa criada para acompanhar matrícula', 'success');
        }
        break;

      case 'STALLED':
        if (suggestion.data.deal) {
          const deal = suggestion.data.deal;

          // Transforme “deal parado” em trabalho rastreável (não só um update vazio).
          const due = new Date();
          due.setDate(due.getDate() + 1);
          due.setHours(10, 0, 0, 0);

          createActivityMutation.mutate({
            activity: {
              title: `Retomar lead: ${deal.title}`,
              type: 'TASK',
              description: `Lead parado em ${suggestion.data.stageLabel || deal.stageLabel || 'etapa atual'} no polo ${suggestion.data.instanceName || selectedInstanceName}. Conferir conversa e destravar próximo passo.`,
              date: due.toISOString(),
              dealId: deal.id,
              contactId: deal.contactId,
              clientCompanyId: deal.clientCompanyId,
              participantContactIds: deal.contactId ? [deal.contactId] : [],
              dealTitle: deal.title,
              completed: false,
              user: { name: 'Eu', avatar: '' },
            },
          });

          showToast('Tarefa de retomada criada', 'success');
        }
        break;

      case 'RESCUE':
        if (suggestion.data.contact) {
          const c = suggestion.data.contact;
          const due = new Date();
          due.setDate(due.getDate() + 1);
          due.setHours(10, 0, 0, 0);

          createActivityMutation.mutate({
            activity: {
              title: `Retomar lead: ${c.name}`,
              type: 'TASK',
              description: `Lead sem retorno no polo ${suggestion.data.instanceName || selectedInstanceName}. Conferir conversa e fazer retomada.`,
              date: due.toISOString(),
              dealId: '',
              contactId: c.id,
              clientCompanyId: c.clientCompanyId || c.companyId,
              participantContactIds: [c.id],
              dealTitle: c.name,
              completed: false,
              user: { name: 'Eu', avatar: '' },
            },
          });
          showToast('Tarefa de retomada criada', 'success');
        }
        break;
    }
    // Persist to database
    const entityType = suggestion.data.deal ? 'deal' : 'contact';
    const entityId = suggestion.data.deal?.id || suggestion.data.contact?.id || '';
    recordInteraction.mutate({
      suggestionType: suggestion.type as SuggestionType,
      entityType,
      entityId,
      action: 'ACCEPTED',
    });
  };

  const seedInboxDebug = useCallback(async () => {
    if (!isDebugMode()) {
      showToast('Ative o Debug Mode para usar o Seed Inbox.', 'info');
      return;
    }
    if (!supabase || !profile?.id || !activeBoardId || !activeBoard?.stages?.length) {
      showToast('Supabase/board não configurado para seed.', 'error');
      return;
    }

    try {
      const now = new Date();
      const fortyDaysAgo = new Date(now);
      fortyDaysAgo.setDate(fortyDaysAgo.getDate() - 40);
      const tenDaysAgo = new Date(now);
      tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);

      // Cliente em risco (sem interação, criado há > 30d)
      const [seedContact] = generateFakeContacts(1);
      const createdContact = await createContactMutation.mutateAsync({
        name: seedContact.name,
        email: seedContact.email,
        phone: seedContact.phone,
        role: seedContact.role,
        companyId: '',
        status: 'ACTIVE',
        stage: 'CUSTOMER',
        totalValue: 0,
      } as any);

      await supabase
        .from('contacts')
        .update({ created_at: fortyDaysAgo.toISOString() })
        .eq('id', createdContact.id);

      const firstStage = activeBoard.stages[0];

      // Deal ganho há > 30d (Upsell)
      const upsell = fakeDeal();
      const upsellDeal = await createDealMutation.mutateAsync({
        title: `Upsell - ${upsell.title}`,
        contactId: createdContact.id,
        companyId: createdContact.clientCompanyId || createdContact.companyId,
        boardId: activeBoardId,
        status: firstStage.id,
        value: 12000,
        probability: 90,
        priority: 'high',
        tags: ['Upsell'],
        items: [],
        customFields: {},
        owner: { name: 'Eu', avatar: '' },
        isWon: true,
        isLost: false,
      } as any);

      await supabase
        .from('deals')
        .update({ updated_at: fortyDaysAgo.toISOString(), is_won: true })
        .eq('id', upsellDeal.id);

      // Deal parado há > 7d (Stalled)
      const stalled = fakeDeal();
      const stalledDeal = await createDealMutation.mutateAsync({
        title: `Stalled - ${stalled.title}`,
        contactId: createdContact.id,
        companyId: createdContact.clientCompanyId || createdContact.companyId,
        boardId: activeBoardId,
        status: firstStage.id,
        value: 8000,
        probability: 60,
        priority: 'medium',
        tags: ['Stalled'],
        items: [],
        customFields: {},
        owner: { name: 'Eu', avatar: '' },
        isWon: false,
        isLost: false,
      } as any);

      await supabase
        .from('deals')
        .update({ updated_at: tenDaysAgo.toISOString() })
        .eq('id', stalledDeal.id);

      // Garante que o cliente também tem histórico antigo (alternativo ao created_at)
      updateContactMutation.mutate({
        id: createdContact.id,
        updates: { lastPurchaseDate: fortyDaysAgo.toISOString() },
      } as any);

      showToast('Seed Inbox criado (Upsell, Stalled, Rescue). Abra a Inbox.', 'success');
    } catch (e) {
      showToast(`Erro ao seedar Inbox: ${(e as Error).message}`, 'error');
    }
  }, [activeBoard, activeBoardId, createContactMutation, createDealMutation, profile?.id, showToast, updateContactMutation]);

  const handleDismissSuggestion = (suggestionId: string) => {
    const suggestion = aiSuggestions.find(s => s.id === suggestionId);

    // IMPORTANT: UUIDs contain '-', so never do suggestionId.split('-').
    const suggestionType = (suggestion?.type || suggestionId.slice(0, suggestionId.indexOf('-') === -1 ? undefined : suggestionId.indexOf('-')))
      .toString()
      .toUpperCase() as SuggestionType;

    const entityId = suggestion?.data.deal?.id
      || suggestion?.data.contact?.id
      || (suggestionId.includes('-') ? suggestionId.slice(suggestionId.indexOf('-') + 1) : '');

    const entityType: 'deal' | 'contact' = suggestion?.data.deal
      ? 'deal'
      : suggestion?.data.contact
        ? 'contact'
        : (suggestionType === 'RESCUE' ? 'contact' : 'deal');

    if (!entityId) return;

    recordInteraction.mutate({
      suggestionType,
      entityType,
      entityId,
      action: 'DISMISSED',
    });
    showToast('Sugestão descartada', 'info');
  };

  const handleSnoozeSuggestion = (suggestionId: string) => {
    const suggestion = aiSuggestions.find(s => s.id === suggestionId);

    // IMPORTANT: UUIDs contain '-', so never do suggestionId.split('-').
    const suggestionType = (suggestion?.type || suggestionId.slice(0, suggestionId.indexOf('-') === -1 ? undefined : suggestionId.indexOf('-')))
      .toString()
      .toUpperCase() as SuggestionType;

    const entityId = suggestion?.data.deal?.id
      || suggestion?.data.contact?.id
      || (suggestionId.includes('-') ? suggestionId.slice(suggestionId.indexOf('-') + 1) : '');

    const entityType: 'deal' | 'contact' = suggestion?.data.deal
      ? 'deal'
      : suggestion?.data.contact
        ? 'contact'
        : (suggestionType === 'RESCUE' ? 'contact' : 'deal');

    if (!entityId) return;

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    recordInteraction.mutate({
      suggestionType,
      entityType,
      entityId,
      action: 'SNOOZED',
      snoozedUntil: tomorrow,
    });
    showToast('Sugestão adiada para amanhã', 'info');
  };

  // --- Métricas ---
  const stats = useMemo(
    () => ({
      overdueCount: overdueActivities.length,
      todayCount: todayActivities.length,
      suggestionsCount: aiSuggestions.length,
      totalPending: overdueActivities.length + todayActivities.length + aiSuggestions.length,
    }),
    [overdueActivities, todayActivities, aiSuggestions]
  );

  const isInboxZero = stats.totalPending === 0;

  // --- Focus Mode: Fila unificada ordenada por prioridade ---
  const focusQueue = useMemo((): FocusItem[] => {
    const items: FocusItem[] = [];

    // 1. Atrasados (prioridade 0-99)
    overdueActivities.forEach((activity, i) => {
      items.push({
        id: activity.id,
        type: 'activity',
        priority: i,
        data: activity,
      });
    });

    // 2. Sugestões de alta prioridade (prioridade 100-199)
    aiSuggestions
      .filter(s => s.priority === 'high')
      .forEach((suggestion, i) => {
        items.push({
          id: suggestion.id,
          type: 'suggestion',
          priority: 100 + i,
          data: suggestion,
        });
      });

    // 3. Hoje - Reuniões primeiro por horário (prioridade 200-299)
    todayMeetings.forEach((activity, i) => {
      items.push({
        id: activity.id,
        type: 'activity',
        priority: 200 + i,
        data: activity,
      });
    });

    // 4. Hoje - Tarefas (prioridade 300-399)
    todayTasks.forEach((activity, i) => {
      items.push({
        id: activity.id,
        type: 'activity',
        priority: 300 + i,
        data: activity,
      });
    });

    // 5. Sugestões de média/baixa prioridade (prioridade 400+)
    aiSuggestions
      .filter(s => s.priority !== 'high')
      .forEach((suggestion, i) => {
        items.push({
          id: suggestion.id,
          type: 'suggestion',
          priority: 400 + i,
          data: suggestion,
        });
      });

    return items.sort((a, b) => a.priority - b.priority);
  }, [overdueActivities, todayMeetings, todayTasks, aiSuggestions]);

  // Item atual no modo Focus
  const currentFocusItem = focusQueue[focusIndex] || null;

  // Navegação do Focus Mode
  const handleFocusNext = useCallback(() => {
    if (focusIndex < focusQueue.length - 1) {
      setFocusIndex(prev => prev + 1);
    }
  }, [focusIndex, focusQueue.length]);

  const handleFocusPrev = useCallback(() => {
    if (focusIndex > 0) {
      setFocusIndex(prev => prev - 1);
    }
  }, [focusIndex]);

  const handleFocusSkip = useCallback(() => {
    // Pula para o próximo (sem completar)
    handleFocusNext();
    showToast('Pulado para o próximo', 'info');
  }, [handleFocusNext, showToast]);

  const handleFocusDone = useCallback(() => {
    const item = currentFocusItem;
    if (!item) return;

    if (item.type === 'activity') {
      handleCompleteActivity(item.id);
    } else {
      handleAcceptSuggestion(item.data as AISuggestion);
    }

    // Mantém no mesmo índice (próximo item "sobe")
    // Só avança se era o último
    if (focusIndex >= focusQueue.length - 1) {
      setFocusIndex(Math.max(0, focusQueue.length - 2));
    }
  }, [
    currentFocusItem,
    focusIndex,
    focusQueue.length,
    handleCompleteActivity,
    handleAcceptSuggestion,
  ]);

  const handleFocusSnooze = useCallback(() => {
    const item = currentFocusItem;
    if (!item) return;

    if (item.type === 'activity') {
      handleSnoozeActivity(item.id, 1);
    } else {
      handleSnoozeSuggestion(item.id);
    }

    // Mantém no mesmo índice
    if (focusIndex >= focusQueue.length - 1) {
      setFocusIndex(Math.max(0, focusQueue.length - 2));
    }
  }, [
    currentFocusItem,
    focusIndex,
    focusQueue.length,
    handleSnoozeActivity,
    handleSnoozeSuggestion,
  ]);

  // Reset do índice quando a fila muda
  useEffect(() => {
    if (focusIndex >= focusQueue.length) {
      setFocusIndex(Math.max(0, focusQueue.length - 1));
    }
  }, [focusQueue.length, focusIndex]);

  return {
    // Loading
    isLoading,

    // View Mode
    viewMode,
    setViewMode,

    // Briefing
    briefing,
    isGeneratingBriefing,

    // Escopo por polo
    instances,
    selectedInstanceId,
    selectedInstanceName,
    setSelectedInstanceId,

    // Atividades
    overdueActivities,
    todayActivities,
    todayMeetings,
    todayTasks,
    upcomingActivities,

    // Sugestões de IA
    aiSuggestions,

    // Filtros rápidos da lista de conversas
    activeFilter,
    inboxQuickFilterCounts,
    filteredInboxConversations,
    toggleQuickFilter,
    clearQuickFilter,

    // Focus Mode
    focusQueue,
    focusIndex,
    setFocusIndex,
    currentFocusItem,
    handleFocusNext,
    handleFocusPrev,
    handleFocusSkip,
    handleFocusDone,
    handleFocusSnooze,

    // Stats
    stats,
    isInboxZero,

    // Handlers de Atividades
    handleCompleteActivity,
    handleSnoozeActivity,
    handleDiscardActivity,

    // Handlers de Sugestões
    handleAcceptSuggestion,
    handleDismissSuggestion,
    handleSnoozeSuggestion,
    seedInboxDebug,
    handleSelectActivity: (id: string) => {
      const index = focusQueue.findIndex(item => item.id === id);
      if (index !== -1) {
        setFocusIndex(index);
        setViewMode('focus');
      }
    },
  };
};
