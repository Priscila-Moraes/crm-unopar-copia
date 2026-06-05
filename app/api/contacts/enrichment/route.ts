import { NextResponse, type NextRequest } from 'next/server';
import { createClient, createStaticAdminClient } from '@/lib/supabase/server';
import type { ContactEnrichment, ContactPoleOption } from '@/features/contacts/types';

type ContactRow = {
  id: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  stage: string | null;
  notes: string | null;
  temperature: string | null;
  lead_score: number | null;
  buying_stage: string | null;
};

type ConversationRow = {
  id: string;
  instance_id: string;
  contact_id: string | null;
  contact_name: string | null;
  phone: string | null;
  last_message_text: string | null;
  last_message_at: string | null;
  updated_at: string | null;
};

type InstanceRow = {
  id: string;
  name: string | null;
  phone: string | null;
  status: string | null;
};

type LeadScoreRow = {
  conversation_id: string;
  score: number | null;
  temperature: string | null;
  buying_stage: string | null;
  updated_at: string | null;
};

type OperationalRow = {
  conversation_id: string;
  lead_profile: Record<string, unknown> | null;
  pipeline_decision: Record<string, unknown> | null;
  confidence: number | null;
  updated_at: string | null;
};

type DealRow = {
  id: string;
  contact_id: string | null;
  title: string | null;
  custom_fields: Record<string, unknown> | null;
  stage_id: string | null;
  is_won: boolean | null;
  is_lost: boolean | null;
  updated_at: string | null;
};

type StageRow = {
  id: string;
  label: string | null;
  name: string | null;
};

type InternalContactRow = {
  name: string | null;
  phone: string | null;
  match_pattern: string | null;
};

type OptionalQueryResult<T> = {
  data: T[] | null;
  error: {
    code?: string;
    message?: string;
    details?: string | null;
    hint?: string | null;
  } | null;
};

const BUYING_STAGE_LABELS: Record<string, string> = {
  awareness: 'Lead Novo',
  interest: 'Interesse Identificado',
  consideration: 'Curso Definido',
  decision: 'Inscrição em Andamento',
  negotiation: 'Pagamento/Contrato Pendente',
  closed_won: 'Matrícula Efetivada',
  closed_lost: 'Perdido / Não Avançou',
};

const GENERIC_COURSE_VALUES = new Set([
  'interesse',
  'curso',
  'curso de interesse',
  'oferta',
  'com datas',
  'nao identificado',
  'cliente solicitou detalhamento das condicoes de pa',
]);

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

function normalizeForMatch(value: string | null | undefined): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function normalizePhoneDigits(value: string | null | undefined): string {
  return String(value ?? '').replace(/\D/g, '');
}

function phoneMatchKeys(value: string | null | undefined): string[] {
  const digits = normalizePhoneDigits(value);
  if (!digits) return [];

  const keys = new Set<string>([digits]);
  if (digits.startsWith('55') && digits.length > 11) keys.add(digits.slice(2));
  if (digits.length >= 11) keys.add(digits.slice(-11));
  if (digits.length >= 10) keys.add(digits.slice(-10));
  if (digits.length >= 8) keys.add(digits.slice(-8));
  return Array.from(keys).filter(Boolean);
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const trimmed = String(value).trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeDisplayValue(value: unknown): string | null {
  const text = asText(value);
  if (!text) return null;

  const normalized = normalizeForMatch(text);
  if (!normalized || GENERIC_COURSE_VALUES.has(normalized)) return null;
  if (['?', '-', 'pendente', 'unknown'].includes(normalized)) return null;
  return text.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function firstText(record: Record<string, unknown> | null | undefined, keys: string[]): string | null {
  if (!record) return null;

  for (const key of keys) {
    const value = normalizeDisplayValue(record[key]);
    if (value) return value;
  }

  return null;
}

function optionalRows<T>(result: OptionalQueryResult<T>, label: string): T[] {
  if (result.error) {
    console.warn(`Contacts enrichment optional query failed: ${label}`, {
      code: result.error.code,
      message: result.error.message,
      details: result.error.details,
    });
    return [];
  }

  return result.data ?? [];
}

function latestByDate<T>(items: T[], getDate: (item: T) => string | null | undefined): T | undefined {
  return items.sort((a, b) => {
    const dateA = new Date(getDate(a) ?? 0).getTime();
    const dateB = new Date(getDate(b) ?? 0).getTime();
    return dateB - dateA;
  })[0];
}

function matchesInternalContact(
  contact: ContactRow,
  conversation: ConversationRow | undefined,
  internalContacts: InternalContactRow[],
): boolean {
  const name = normalizeForMatch(`${contact.name ?? ''} ${conversation?.contact_name ?? ''}`);
  const contactPhone = normalizePhoneDigits(contact.phone);
  const conversationPhone = normalizePhoneDigits(conversation?.phone);
  const corpus = normalizeForMatch(
    `${contact.name ?? ''} ${contact.phone ?? ''} ${conversation?.contact_name ?? ''} ${conversation?.phone ?? ''}`,
  );

  const defaultInternalPattern = /\b(secretaria|atendente|vendedor|consultor|comercial|coordenador|unopar\s*-|polo\s+unopar|auditoria)\b/;
  if (defaultInternalPattern.test(corpus)) return true;

  return internalContacts.some((internal) => {
    const internalName = normalizeForMatch(internal.name);
    const internalPhone = normalizePhoneDigits(internal.phone);
    const pattern = normalizeForMatch(internal.match_pattern);

    if (internalPhone && (internalPhone === contactPhone || internalPhone === conversationPhone)) return true;
    if (internalName && name.includes(internalName)) return true;
    if (pattern && corpus.includes(pattern)) return true;
    return false;
  });
}

function extractCourse(deal: DealRow | undefined, operational: OperationalRow | undefined): string | null {
  const leadProfile = operational?.lead_profile ?? null;
  const customFields = deal?.custom_fields ?? null;
  return (
    firstText(leadProfile, ['course', 'curso', 'course_interest', 'curso_interesse', 'cursoDeInteresse', 'interest_area', 'area']) ||
    firstText(customFields, ['cursoDeInteresse', 'curso', 'course', 'course_interest', 'curso_interesse'])
  );
}

function extractModality(deal: DealRow | undefined, operational: OperationalRow | undefined): string | null {
  const leadProfile = operational?.lead_profile ?? null;
  const customFields = deal?.custom_fields ?? null;
  return firstText(leadProfile, ['modality', 'modalidade']) || firstText(customFields, ['modalidade', 'modality']);
}

function resolvePipelineStage(
  contact: ContactRow,
  deal: DealRow | undefined,
  stage: StageRow | undefined,
  score: LeadScoreRow | undefined,
  operational: OperationalRow | undefined,
): string | null {
  if (deal?.is_won) return 'Matrícula Efetivada';
  if (deal?.is_lost) return 'Perdido / Não Avançou';

  const stageLabel = normalizeDisplayValue(stage?.label) || normalizeDisplayValue(stage?.name);
  if (stageLabel) return stageLabel;

  const pipelineDecision = operational?.pipeline_decision ?? {};
  const recommendedStage = firstText(pipelineDecision, [
    'current_stage_label',
    'recommended_stage_label',
    'stage_label',
    'stage',
  ]);
  if (recommendedStage) return recommendedStage;

  const buyingStage = normalizeForMatch(score?.buying_stage || contact.buying_stage);
  if (buyingStage && BUYING_STAGE_LABELS[buyingStage]) return BUYING_STAGE_LABELS[buyingStage];

  const contactStage = normalizeDisplayValue(contact.stage);
  if (contactStage && !['lead', 'interested'].includes(normalizeForMatch(contactStage))) {
    return contactStage;
  }

  return 'Lead Novo';
}

export async function GET(request: NextRequest) {
  const authSupabase = await createClient();
  const {
    data: { user },
  } = await authSupabase.auth.getUser();

  if (!user) return json({ error: 'Unauthorized' }, 401);

  const supabase = createStaticAdminClient();
  const { data: profile } = await supabase
    .from('profiles')
    .select('organization_id')
    .eq('id', user.id)
    .single();

  if (!profile?.organization_id) {
    return json({ error: 'Profile not found' }, 404);
  }

  const instancesResult = await supabase
    .from('whatsapp_instances')
    .select('id, name, phone, status')
    .eq('organization_id', profile.organization_id)
    .order('name', { ascending: true });

  const instances = optionalRows(instancesResult as OptionalQueryResult<InstanceRow>, 'whatsapp_instances');
  const poleOptions: ContactPoleOption[] = instances.map((instance) => ({
    id: instance.id,
    name: instance.name || instance.phone || 'Polo sem nome',
    connected: instance.status === 'connected',
  }));

  const contactIds = (request.nextUrl.searchParams.get('contactIds') ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .slice(0, 100);
  const requestedPoleId = request.nextUrl.searchParams.get('poleId')?.trim() || null;

  if (contactIds.length === 0) {
    return json({ data: { byContactId: {}, poleOptions } });
  }

  const { data: contactsData, error: contactsError } = await supabase
    .from('contacts')
    .select('id, name, email, phone, stage, notes, temperature, lead_score, buying_stage')
    .eq('organization_id', profile.organization_id)
    .in('id', contactIds);

  if (contactsError) {
    console.warn('Contacts enrichment base query failed', {
      code: contactsError.code,
      message: contactsError.message,
      details: contactsError.details,
    });
    return json({ data: { byContactId: {}, poleOptions }, warning: contactsError.message });
  }

  const contacts = (contactsData ?? []) as ContactRow[];
  if (contacts.length === 0) {
    return json({ data: { byContactId: {}, poleOptions } });
  }

  let conversationsQuery = supabase
    .from('whatsapp_conversations')
    .select('id, instance_id, contact_id, contact_name, phone, last_message_text, last_message_at, updated_at')
    .eq('organization_id', profile.organization_id)
    .eq('is_group', false)
    .order('last_message_at', { ascending: false })
    .limit(2000);

  if (requestedPoleId && instances.some((instance) => instance.id === requestedPoleId)) {
    conversationsQuery = conversationsQuery.eq('instance_id', requestedPoleId);
  }

  const [internalContactsResult, conversationsResult] = await Promise.all([
    supabase
      .from('whatsapp_internal_contacts')
      .select('name, phone, match_pattern')
      .eq('organization_id', profile.organization_id)
      .eq('active', true),
    conversationsQuery,
  ]);

  const internalContacts = optionalRows(
    internalContactsResult as OptionalQueryResult<InternalContactRow>,
    'whatsapp_internal_contacts',
  );
  const conversations = optionalRows(
    conversationsResult as OptionalQueryResult<ConversationRow>,
    'whatsapp_conversations',
  );

  const instanceById = new Map(instances.map((instance) => [instance.id, instance]));
  const contactById = new Map(contacts.map((contact) => [contact.id, contact]));
  const contactsByPhone = new Map<string, ContactRow>();
  const contactsByName = new Map<string, ContactRow[]>();

  contacts.forEach((contact) => {
    phoneMatchKeys(contact.phone).forEach((phone) => {
      if (!contactsByPhone.has(phone)) contactsByPhone.set(phone, contact);
    });

    const name = normalizeForMatch(contact.name);
    if (name) {
      const list = contactsByName.get(name);
      if (list) list.push(contact);
      else contactsByName.set(name, [contact]);
    }
  });

  const conversationsByContact = new Map<string, ConversationRow[]>();
  conversations.forEach((conversation) => {
    const directContact = conversation.contact_id ? contactById.get(conversation.contact_id) : undefined;
    const phoneContact = phoneMatchKeys(conversation.phone)
      .map((phone) => contactsByPhone.get(phone))
      .find((contact): contact is ContactRow => Boolean(contact));
    const nameMatches = contactsByName.get(normalizeForMatch(conversation.contact_name)) ?? [];
    const nameContact = nameMatches.length === 1 ? nameMatches[0] : undefined;
    const contact = directContact ?? phoneContact ?? nameContact;
    if (!contact) return;

    const list = conversationsByContact.get(contact.id);
    if (list) list.push(conversation);
    else conversationsByContact.set(contact.id, [conversation]);
  });

  const conversationIds = Array.from(
    new Set(Array.from(conversationsByContact.values()).flatMap((items) => items.map((item) => item.id))),
  );

  const [scoresResult, operationalResult, dealsResult] = await Promise.all([
    conversationIds.length
      ? supabase
          .from('whatsapp_lead_scores')
          .select('conversation_id, score, temperature, buying_stage, updated_at')
          .in('conversation_id', conversationIds)
      : Promise.resolve({ data: [], error: null }),
    conversationIds.length
      ? supabase
          .from('whatsapp_operational_intelligence')
          .select('conversation_id, lead_profile, pipeline_decision, confidence, updated_at')
          .in('conversation_id', conversationIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from('deals')
      .select('id, contact_id, title, custom_fields, stage_id, is_won, is_lost, updated_at')
      .eq('organization_id', profile.organization_id)
      .in('contact_id', contacts.map((contact) => contact.id))
      .order('updated_at', { ascending: false }),
  ]);

  const scores = optionalRows(scoresResult as OptionalQueryResult<LeadScoreRow>, 'whatsapp_lead_scores');
  const operationalRows = optionalRows(
    operationalResult as OptionalQueryResult<OperationalRow>,
    'whatsapp_operational_intelligence',
  );
  const deals = optionalRows(dealsResult as OptionalQueryResult<DealRow>, 'deals');

  const stageIds = Array.from(new Set(deals.map((deal) => deal.stage_id).filter((id): id is string => Boolean(id))));
  const stagesResult = stageIds.length
    ? await supabase.from('board_stages').select('id, label, name').in('id', stageIds)
    : { data: [], error: null };
  const stages = optionalRows(stagesResult as OptionalQueryResult<StageRow>, 'board_stages');

  const latestScoreByConversation = new Map(
    conversationIds
      .map((id) => [id, latestByDate(scores.filter((score) => score.conversation_id === id), (score) => score.updated_at)] as const)
      .filter((entry): entry is readonly [string, LeadScoreRow] => Boolean(entry[1])),
  );
  const latestOperationalByConversation = new Map(
    conversationIds
      .map(
        (id) =>
          [
            id,
            latestByDate(
              operationalRows.filter((row) => row.conversation_id === id),
              (row) => row.updated_at,
            ),
          ] as const,
      )
      .filter((entry): entry is readonly [string, OperationalRow] => Boolean(entry[1])),
  );
  const latestDealByContact = new Map(
    contacts
      .map((contact) => [contact.id, latestByDate(deals.filter((deal) => deal.contact_id === contact.id), (deal) => deal.updated_at)] as const)
      .filter((entry): entry is readonly [string, DealRow] => Boolean(entry[1])),
  );
  const stageById = new Map(stages.map((stage) => [stage.id, stage]));

  const byContactId = contacts.reduce<Record<string, ContactEnrichment>>((acc, contact) => {
    const conversation = latestByDate(conversationsByContact.get(contact.id) ?? [], (item) => item.last_message_at || item.updated_at);
    const instance = conversation?.instance_id ? instanceById.get(conversation.instance_id) : undefined;
    const resolvedInstance = instance ?? (instances.length === 1 ? instances[0] : undefined);
    const score = conversation?.id ? latestScoreByConversation.get(conversation.id) : undefined;
    const operational = conversation?.id ? latestOperationalByConversation.get(conversation.id) : undefined;
    const deal = latestDealByContact.get(contact.id);
    const stage = deal?.stage_id ? stageById.get(deal.stage_id) : undefined;
    const course = extractCourse(deal, operational);
    const modality = extractModality(deal, operational);
    const courseProcess = [course, modality].filter(Boolean).join(' · ') || course || modality || null;

    acc[contact.id] = {
      contactId: contact.id,
      conversationId: conversation?.id ?? null,
      conversationPhone: conversation?.phone ?? null,
      poleId: resolvedInstance?.id ?? null,
      poleName: resolvedInstance?.name ?? null,
      pipelineStage: resolvePipelineStage(contact, deal, stage, score, operational),
      courseProcess,
      course,
      modality,
      score: score?.score ?? contact.lead_score ?? null,
      temperature: score?.temperature ?? contact.temperature ?? null,
      isInternal: matchesInternalContact(contact, conversation, internalContacts),
      lastMessageAt: conversation?.last_message_at ?? conversation?.updated_at ?? null,
    };

    return acc;
  }, {});

  return json({ data: { byContactId, poleOptions } });
}
