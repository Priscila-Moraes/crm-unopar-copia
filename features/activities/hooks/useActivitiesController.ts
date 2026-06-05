import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useToast } from '@/context/ToastContext';
import { useAuth } from '@/context/AuthContext';
import { Activity } from '@/types';
import {
  useActivities,
  useCreateActivity,
  useUpdateActivity,
  useDeleteActivity,
} from '@/lib/query/hooks/useActivitiesQuery';
import { useDeals } from '@/lib/query/hooks/useDealsQuery';
import { useContacts, useCompanies } from '@/lib/query/hooks/useContactsQuery';
import { useWhatsAppConversations, useWhatsAppInstances } from '@/lib/query/whatsapp';
import { useRealtimeSync } from '@/lib/realtime/useRealtimeSync';

const ALL_INSTANCES = 'ALL';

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

/**
 * Hook React `useActivitiesController` que encapsula uma lógica reutilizável.
 * @returns {{ viewMode: "list" | "calendar"; setViewMode: Dispatch<SetStateAction<"list" | "calendar">>; searchTerm: string; setSearchTerm: Dispatch<SetStateAction<string>>; ... 18 more ...; handleSubmit: (e: FormEvent<...>) => void; }} Retorna um valor do tipo `{ viewMode: "list" | "calendar"; setViewMode: Dispatch<SetStateAction<"list" | "calendar">>; searchTerm: string; setSearchTerm: Dispatch<SetStateAction<string>>; ... 18 more ...; handleSubmit: (e: FormEvent<...>) => void; }`.
 */
export const useActivitiesController = () => {
  const searchParams = useSearchParams();

  // Auth for tenant organization_id
  const { profile, organizationId } = useAuth();

  // TanStack Query hooks
  const { data: activities = [], isLoading: activitiesLoading } = useActivities();
  const { data: deals = [], isLoading: dealsLoading } = useDeals();
  const { data: contacts = [], isLoading: contactsLoading } = useContacts();
  const { data: companies = [], isLoading: companiesLoading } = useCompanies();
  const { data: instances = [], isLoading: instancesLoading } = useWhatsAppInstances();
  const { data: conversations = [], isLoading: conversationsLoading } = useWhatsAppConversations({ includeEmpty: true });
  const createActivityMutation = useCreateActivity();
  const updateActivityMutation = useUpdateActivity();
  const deleteActivityMutation = useDeleteActivity();

  // Enable realtime sync
  useRealtimeSync('activities');

  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<Activity['type'] | 'ALL'>('ALL');
  const [selectedInstanceId, setSelectedInstanceId] = useState(ALL_INSTANCES);
  const [dateFilter, setDateFilter] = useState<'ALL' | 'overdue' | 'today' | 'upcoming'>('ALL');
  const [currentDate, setCurrentDate] = useState(new Date());
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingActivity, setEditingActivity] = useState<Activity | null>(null);

  // Permite deep-link do Inbox: /activities?filter=overdue|today|upcoming
  useEffect(() => {
    const filter = (searchParams.get('filter') || '').toLowerCase();

    if (filter === 'overdue' || filter === 'today' || filter === 'upcoming') {
      setDateFilter(filter);
      setViewMode('list');
      return;
    }

    // Qualquer outro valor (inclui vazio) cai no padrão.
    setDateFilter('ALL');
  }, [searchParams]);

  const [formData, setFormData] = useState({
    title: '',
    type: 'TASK' as Activity['type'],
    date: new Date().toISOString().split('T')[0],
    time: '09:00',
    description: '',
    dealId: '',
  });

  const isLoading =
    activitiesLoading ||
    dealsLoading ||
    contactsLoading ||
    companiesLoading ||
    instancesLoading ||
    conversationsLoading;

  // Performance: build lookups once (avoid `.find(...)` in handlers).
  const activitiesById = useMemo(() => new Map(activities.map((a) => [a.id, a])), [activities]);
  const dealsById = useMemo(() => new Map(deals.map((d) => [d.id, d])), [deals]);
  const contactsById = useMemo(() => new Map(contacts.map((c) => [c.id, c])), [contacts]);
  const companiesById = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const instanceById = useMemo(() => new Map(instances.map((instance) => [instance.id, instance])), [instances]);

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

  const instanceSearchTerms = useMemo(
    () =>
      instances.map((instance) => ({
        id: instance.id,
        terms: [
          instance.name,
          stripWhatsAppSuffix(instance.name),
          instance.phone,
          instance.instance_id,
          instance.evolution_instance_name,
        ]
          .map(normalizeText)
          .filter((term) => term.length >= 3),
      })),
    [instances]
  );

  const resolveActivityRelations = useCallback(
    (activity: Activity) => {
      const deal = activity.dealId ? dealsById.get(activity.dealId) : undefined;
      const contact =
        activity.contactId
          ? contactsById.get(activity.contactId)
          : deal?.contactId
            ? contactsById.get(deal.contactId)
            : undefined;
      const company =
        activity.clientCompanyId
          ? companiesById.get(activity.clientCompanyId)
          : deal?.clientCompanyId
            ? companiesById.get(deal.clientCompanyId)
            : contact?.clientCompanyId
              ? companiesById.get(contact.clientCompanyId)
              : undefined;

      return { deal, contact, company };
    },
    [dealsById, contactsById, companiesById]
  );

  const findInstanceByText = useCallback(
    (value: unknown) => {
      const normalized = normalizeText(value);
      if (normalized.length < 3) return undefined;

      for (const instance of instanceSearchTerms) {
        if (instance.terms.some((term) => normalized.includes(term) || term.includes(normalized))) {
          return instance.id;
        }
      }

      return undefined;
    },
    [instanceSearchTerms]
  );

  const findInstanceByPhone = useCallback(
    (value: unknown) => {
      const phone = normalizePhone(value);
      if (phone.length < 8) return undefined;

      const directMatch = conversationInstanceByPhone.get(phone);
      if (directMatch) return directMatch;

      for (const [knownPhone, instanceId] of conversationInstanceByPhone.entries()) {
        if (knownPhone.length >= 8 && (knownPhone.endsWith(phone) || phone.endsWith(knownPhone))) {
          return instanceId;
        }
      }

      return undefined;
    },
    [conversationInstanceByPhone]
  );

  const resolveActivityInstanceId = useCallback(
    (activity: Activity) => {
      const { deal, contact, company } = resolveActivityRelations(activity);
      const directKeys = ['instanceId', 'instance_id', 'whatsappInstanceId', 'whatsapp_instance_id'];

      for (const source of [activity, deal, contact, company]) {
        const value = readNestedRecordValue(source, directKeys);
        if (typeof value === 'string' && instanceById.has(value)) return value;
      }

      const contactInstance = activity.contactId ? conversationInstanceByContactId.get(activity.contactId) : undefined;
      if (contactInstance) return contactInstance;

      const dealContactInstance = deal?.contactId ? conversationInstanceByContactId.get(deal.contactId) : undefined;
      if (dealContactInstance) return dealContactInstance;

      const contactRelationInstance = contact?.id ? conversationInstanceByContactId.get(contact.id) : undefined;
      if (contactRelationInstance) return contactRelationInstance;

      for (const source of [
        contact?.phone,
        readNestedRecordValue(activity, ['phone', 'telephone', 'telefone']),
        readNestedRecordValue(deal, ['phone', 'telephone', 'telefone']),
        readNestedRecordValue(company, ['phone', 'telephone', 'telefone']),
      ]) {
        const instanceId = findInstanceByPhone(source);
        if (instanceId) return instanceId;
      }

      const nameKeys = [
        'instanceName',
        'instance_name',
        'whatsappInstance',
        'whatsapp_instance',
        'polo',
        'poloOrigem',
        'polo_origem',
        'originPolo',
        'source',
        'sourceName',
        'origem',
      ];

      for (const source of [
        readNestedRecordValue(activity, nameKeys),
        readNestedRecordValue(deal, nameKeys),
        readNestedRecordValue(contact, nameKeys),
        readNestedRecordValue(company, nameKeys),
        activity.title,
        activity.description,
        activity.dealTitle,
        deal?.title,
        contact?.name,
        company?.name,
      ]) {
        const instanceId = findInstanceByText(source);
        if (instanceId) return instanceId;
      }

      return undefined;
    },
    [
      resolveActivityRelations,
      instanceById,
      conversationInstanceByContactId,
      findInstanceByPhone,
      findInstanceByText,
    ]
  );

  const scopedActivities = useMemo(() => {
    if (selectedInstanceId === ALL_INSTANCES) return activities;
    return activities.filter((activity) => resolveActivityInstanceId(activity) === selectedInstanceId);
  }, [activities, selectedInstanceId, resolveActivityInstanceId]);

  const getActivityInstanceName = useCallback(
    (activity: Activity) => {
      const instanceId = resolveActivityInstanceId(activity);
      return instanceId ? instanceById.get(instanceId)?.name : undefined;
    },
    [resolveActivityInstanceId, instanceById]
  );

  // Performance: compute date boundaries once per render (used inside memoized filters).
  const dateBoundaries = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return { todayTs: today.getTime(), tomorrowTs: tomorrow.getTime() };
  }, []);

  const filteredActivities = useMemo(() => {
    const { todayTs, tomorrowTs } = dateBoundaries;
    const q = searchTerm.trim().toLowerCase();

    return scopedActivities
      .map((activity) => ({ activity, ts: Date.parse(activity.date) }))
      .filter(({ activity, ts }) => {
        const { deal, contact, company } = resolveActivityRelations(activity);
        const instanceName = getActivityInstanceName(activity);

        const searchable = [
          activity.title,
          activity.description,
          activity.dealTitle,
          instanceName,
          deal?.title,
          contact?.name,
          contact?.phone,
          contact?.email,
          company?.name,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();

        const matchesSearch = !q || searchable.includes(q);
        const matchesType = filterType === 'ALL' || activity.type === filterType;
        const isPending = !activity.completed;

        const matchesDateFilter =
          dateFilter === 'ALL'
            ? true
            : dateFilter === 'overdue'
              ? isPending && ts < todayTs
              : dateFilter === 'today'
                ? isPending && ts >= todayTs && ts < tomorrowTs
                : isPending && ts >= tomorrowTs;

        return matchesSearch && matchesType && matchesDateFilter;
      })
      // Performance: sort by numeric timestamp (avoid `new Date(...)` in comparator).
      .sort((a, b) => a.ts - b.ts)
      .map(({ activity }) => activity);
  }, [
    scopedActivities,
    dateBoundaries,
    searchTerm,
    filterType,
    dateFilter,
    resolveActivityRelations,
    getActivityInstanceName,
  ]);

  const handleNewActivity = () => {
    setEditingActivity(null);
    setFormData({
      title: '',
      type: 'TASK',
      date: new Date().toISOString().split('T')[0],
      time: '09:00',
      description: '',
      dealId: '',
    });
    setIsModalOpen(true);
  };

  const handleEditActivity = (activity: Activity) => {
    setEditingActivity(activity);
    const date = new Date(activity.date);
    setFormData({
      title: activity.title,
      type: activity.type,
      date: date.toISOString().split('T')[0],
      time: date.toTimeString().slice(0, 5),
      description: activity.description || '',
      dealId: activity.dealId,
    });
    setIsModalOpen(true);
  };

  const handleDeleteActivity = (id: string) => {
    if (window.confirm('Tem certeza que deseja excluir este acompanhamento?')) {
      deleteActivityMutation.mutate(id, {
        onSuccess: () => {
          showToast('Acompanhamento excluído com sucesso', 'success');
        },
      });
    }
  };

  const handleToggleComplete = useCallback(
    (id: string) => {
      const activity = activitiesById.get(id);
      if (!activity) return;

      updateActivityMutation.mutate(
        {
          id,
          updates: { completed: !activity.completed },
        },
        {
          onSuccess: () => {
            showToast(activity.completed ? 'Atividade reaberta' : 'Atividade concluída', 'success');
          },
        }
      );
    },
    [activitiesById, showToast, updateActivityMutation]
  );

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const date = new Date(`${formData.date}T${formData.time}`);
    const selectedDeal = formData.dealId ? dealsById.get(formData.dealId) : undefined;
    const selectedContact = selectedDeal?.contactId ? contactsById.get(selectedDeal.contactId) : undefined;
    const clientCompanyId = selectedDeal?.clientCompanyId || selectedContact?.clientCompanyId || undefined;
    const participantContactIds = selectedContact?.id ? [selectedContact.id] : [];

    if (editingActivity) {
      updateActivityMutation.mutate(
        {
          id: editingActivity.id,
          updates: {
            title: formData.title,
            type: formData.type,
            description: formData.description,
            date: date.toISOString(),
            dealId: formData.dealId || '',
            contactId: selectedContact?.id || '',
            clientCompanyId,
            participantContactIds,
          },
        },
        {
          onSuccess: () => {
            showToast('Acompanhamento atualizado com sucesso', 'success');
            setIsModalOpen(false);
          },
        }
      );
    } else {
      createActivityMutation.mutate(
        {
          activity: {
            title: formData.title,
            type: formData.type,
            description: formData.description,
            date: date.toISOString(),
            dealId: formData.dealId || '',
            contactId: selectedContact?.id || '',
            clientCompanyId,
            participantContactIds,
            dealTitle: selectedDeal?.title || '',
            completed: false,
            user: { name: 'Eu', avatar: '' },
          },
        },
        {
          onSuccess: () => {
            showToast('Acompanhamento criado com sucesso', 'success');
            setIsModalOpen(false);
          },
          onError: (error: Error) => {
            showToast(`Erro ao criar acompanhamento: ${error.message}`, 'error');
          },
        }
      );
    }
  };

  return {
    viewMode,
    setViewMode,
    searchTerm,
    setSearchTerm,
    filterType,
    setFilterType,
    selectedInstanceId,
    setSelectedInstanceId,
    dateFilter,
    setDateFilter,
    currentDate,
    setCurrentDate,
    isModalOpen,
    setIsModalOpen,
    editingActivity,
    formData,
    setFormData,
    activities,
    scopedActivities,
    filteredActivities,
    deals,
    contacts,
    companies,
    instances,
    getActivityInstanceName,
    isLoading,
    handleNewActivity,
    handleEditActivity,
    handleDeleteActivity,
    handleToggleComplete,
    handleSubmit,
  };
};
