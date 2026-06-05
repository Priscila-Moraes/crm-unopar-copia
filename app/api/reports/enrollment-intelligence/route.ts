import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

type PeriodKey = 'today' | 'yesterday' | 'last7' | 'last14' | 'last30' | 'thisMonth' | 'previousMonth' | 'custom' | 'all';

type PeriodRange = {
  start: Date | null;
  end: Date | null;
  label: string;
};

type ConversationRow = {
  id: string;
  instance_id: string;
  contact_id: string | null;
  contact_name: string | null;
  phone: string | null;
  is_group: boolean | null;
  last_message_text: string | null;
  last_message_at: string | null;
  updated_at: string | null;
};

type InstanceRow = {
  id: string;
  name: string | null;
  phone: string | null;
};

type LeadScoreRow = {
  conversation_id: string;
  score: number | null;
  temperature: string | null;
  buying_stage: string | null;
  factors: Record<string, unknown> | null;
  updated_at: string | null;
};

type MemoryRow = {
  conversation_id: string;
  memory_type: string | null;
  key: string | null;
  value: string | null;
  context: string | null;
  confidence: number | null;
  updated_at: string | null;
};

type SummaryRow = {
  conversation_id: string;
  summary: string | null;
  key_points: unknown;
  next_actions: unknown;
  customer_sentiment: string | null;
  created_at: string | null;
};

type LabelRow = {
  conversation_id: string;
  label?: { name?: string | null } | Array<{ name?: string | null }> | null;
};

type DealRow = {
  id: string;
  contact_id: string | null;
  title: string;
  tags: string[] | null;
  custom_fields: Record<string, unknown> | null;
  stage_id: string | null;
  is_won: boolean | null;
  is_lost: boolean | null;
  updated_at: string | null;
};

type InternalContactRow = {
  name: string | null;
  phone: string | null;
  match_pattern: string | null;
};

type StageRow = {
  id: string;
  label: string | null;
  name: string | null;
  order: number | null;
};

type OperationalRow = {
  conversation_id: string;
  lead_profile: Record<string, unknown> | null;
  sales_profile: Record<string, unknown> | null;
  pipeline_decision: Record<string, unknown> | null;
  confidence: number | null;
  updated_at: string | null;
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

const PERIOD_LABELS: Record<PeriodKey, string> = {
  today: 'Hoje',
  yesterday: 'Ontem',
  last7: '7 dias',
  last14: '14 dias',
  last30: '30 dias',
  thisMonth: 'Este mês',
  previousMonth: 'Mês anterior',
  custom: 'Personalizado',
  all: 'Todo o histórico',
};

const PERIOD_BASIS = 'conversation_last_message_at';
const CONVERSATION_BATCH_SIZE = 1000;
const CONVERSATION_MAX_ROWS = 10000;

const BUYING_STAGE_LABELS: Record<string, string> = {
  awareness: 'Lead Novo',
  interest: 'Interesse Identificado',
  consideration: 'Curso Definido',
  decision: 'Inscrição em Andamento',
  negotiation: 'Pagamento/Contrato Pendente',
  closed_won: 'Matrícula Efetivada',
  closed_lost: 'Perdido / Não Avançou',
};

function normalizePeriod(value: string | null): PeriodKey {
  if (
    value === 'today' ||
    value === 'yesterday' ||
    value === 'last7' ||
    value === 'last14' ||
    value === 'last30' ||
    value === 'thisMonth' ||
    value === 'previousMonth' ||
    value === 'custom' ||
    value === 'all'
  ) {
    return value;
  }

  return 'last30';
}

function getSaoPauloDateParts(date = new Date()): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);

  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
  };
}

function saoPauloStartOfDayUtc(date = new Date()): Date {
  const { year, month, day } = getSaoPauloDateParts(date);
  return new Date(Date.UTC(year, month - 1, day, 3, 0, 0, 0));
}

function addUtcDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function saoPauloDateStringStartUtc(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;

  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day, 3, 0, 0, 0));
}

function formatDateLabel(date: Date): string {
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

function getPeriodRange(period: PeriodKey, searchParams: URLSearchParams): PeriodRange {
  if (period === 'all') return { start: null, end: null, label: PERIOD_LABELS[period] };

  const todayStart = saoPauloStartOfDayUtc();
  const tomorrowStart = addUtcDays(todayStart, 1);

  if (period === 'today') return { start: todayStart, end: tomorrowStart, label: PERIOD_LABELS[period] };

  if (period === 'yesterday') {
    const yesterdayStart = addUtcDays(todayStart, -1);
    return { start: yesterdayStart, end: todayStart, label: PERIOD_LABELS[period] };
  }

  if (period === 'thisMonth') {
    const { year, month } = getSaoPauloDateParts();
    const start = new Date(Date.UTC(year, month - 1, 1, 3, 0, 0, 0));
    const end = new Date(Date.UTC(year, month, 1, 3, 0, 0, 0));
    return { start, end, label: PERIOD_LABELS[period] };
  }

  if (period === 'previousMonth') {
    const { year, month } = getSaoPauloDateParts();
    const start = new Date(Date.UTC(year, month - 2, 1, 3, 0, 0, 0));
    const end = new Date(Date.UTC(year, month - 1, 1, 3, 0, 0, 0));
    return { start, end, label: PERIOD_LABELS[period] };
  }

  if (period === 'custom') {
    const rawStart = saoPauloDateStringStartUtc(searchParams.get('startDate'));
    const rawEnd = saoPauloDateStringStartUtc(searchParams.get('endDate')) ?? rawStart;

    if (rawStart && rawEnd) {
      const [start, endBase] = rawStart <= rawEnd ? [rawStart, rawEnd] : [rawEnd, rawStart];
      const end = addUtcDays(endBase, 1);
      return {
        start,
        end,
        label: `${formatDateLabel(start)} a ${formatDateLabel(endBase)}`,
      };
    }
  }

  const days = period === 'last7' ? 7 : period === 'last14' ? 14 : 30;
  const start = new Date(todayStart);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { start, end: tomorrowStart, label: PERIOD_LABELS[period] };
}

function toTimestamp(dateValue: string | null | undefined): number {
  if (!dateValue) return 0;

  const date = new Date(dateValue);
  return Number.isNaN(date.getTime()) ? 0 : date.getTime();
}

function isInsidePeriod(dateValue: string | null | undefined, periodRange: PeriodRange): boolean {
  if (!periodRange.start && !periodRange.end) return true;
  if (!dateValue) return false;

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) return false;

  if (periodRange.start && date < periodRange.start) return false;
  if (periodRange.end && date >= periodRange.end) return false;
  return true;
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

function matchesInternalContact(conversation: ConversationRow, internalContacts: InternalContactRow[]): boolean {
  const name = normalizeForMatch(conversation.contact_name);
  const phone = normalizeForMatch(conversation.phone).replace(/\D/g, '');
  const corpus = normalizeForMatch(`${conversation.contact_name ?? ''} ${conversation.phone ?? ''}`);

  const defaultInternalPattern = /\b(secretaria|atendente|vendedor|consultor|comercial|coordenador|unopar\s*-|polo\s+unopar|auditoria)\b/;
  if (defaultInternalPattern.test(corpus)) return true;

  return internalContacts.some((contact) => {
    const contactName = normalizeForMatch(contact.name);
    const contactPhone = normalizeForMatch(contact.phone).replace(/\D/g, '');
    const pattern = normalizeForMatch(contact.match_pattern);

    if (contactPhone && phone && contactPhone === phone) return true;
    if (contactName && name && name.includes(contactName)) return true;
    if (pattern && corpus.includes(pattern)) return true;
    return false;
  });
}

function optionalRows<T>(result: OptionalQueryResult<T>, label: string): T[] {
  if (result.error) {
    console.warn(`Enrollment intelligence optional query failed: ${label}`, {
      code: result.error.code,
      message: result.error.message,
      details: result.error.details,
    });
    return [];
  }

  return result.data ?? [];
}

function asText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asStringArray(value: unknown): string[] {
  return asArray(value)
    .map((item) => (typeof item === 'string' ? item.trim() : null))
    .filter((item): item is string => Boolean(item));
}

function increment(map: Map<string, number>, value: string | null | undefined): void {
  if (!value) return;
  map.set(value, (map.get(value) ?? 0) + 1);
}

function top(map: Map<string, number>, limit = 6) {
  return Array.from(map.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([label, count]) => ({ label, count }));
}

async function fetchReportConversations(
  supabase: Awaited<ReturnType<typeof createClient>>,
  organizationId: string,
  periodRange: PeriodRange,
  instanceId: string | null,
): Promise<ConversationRow[]> {
  const rows: ConversationRow[] = [];

  for (let offset = 0; offset < CONVERSATION_MAX_ROWS; offset += CONVERSATION_BATCH_SIZE) {
    let query = supabase
      .from('whatsapp_conversations')
      .select('id, instance_id, contact_id, contact_name, phone, is_group, last_message_text, last_message_at, updated_at')
      .eq('organization_id', organizationId)
      .eq('is_group', false)
      .order('last_message_at', { ascending: false, nullsFirst: false })
      .range(offset, offset + CONVERSATION_BATCH_SIZE - 1);

    if (periodRange.start) query = query.gte('last_message_at', periodRange.start.toISOString());
    if (periodRange.end) query = query.lt('last_message_at', periodRange.end.toISOString());
    if (instanceId) query = query.eq('instance_id', instanceId);

    const { data, error } = await query;
    if (error) throw error;

    const batch = (data ?? []) as ConversationRow[];
    rows.push(...batch);
    if (batch.length < CONVERSATION_BATCH_SIZE) break;
  }

  return rows;
}

function getTextCorpus(parts: Array<string | null | undefined>): string {
  return normalizeForMatch(parts.filter(Boolean).join(' '));
}

function isMissingLabel(value: string | null | undefined): boolean {
  const normalized = normalizeForMatch(value);
  if (!normalized) return true;

  return ['?', '-', '?:', 'pendente', 'nao informado', 'nao identificado', 'unknown'].includes(normalized);
}

function detectCourse(corpus: string): string | null {
  const courses: Array<[RegExp, string]> = [
    [/teologia/, 'Teologia'],
    [/pedagogia/, 'Pedagogia'],
    [/administracao|administra[cç][aã]o/, 'Administração'],
    [/enfermagem/, 'Enfermagem'],
    [/educacao fisica|educa[cç][aã]o fisica/, 'Educação Física'],
    [/nutricao|nutri[cç][aã]o/, 'Nutrição'],
    [/servico social|servi[cç]o social/, 'Serviço Social'],
    [/psicologia/, 'Psicologia'],
    [/direito/, 'Direito'],
    [/contabeis|contabilidade|ciencias contabeis/, 'Ciências Contábeis'],
    [/rh|recursos humanos/, 'Recursos Humanos'],
    [/logistica|logística/, 'Logística'],
    [/marketing/, 'Marketing'],
    [/gestao comercial|gest[aã]o comercial/, 'Gestão Comercial'],
    [/gestao financeira|gest[aã]o financeira/, 'Gestão Financeira'],
  ];

  return courses.find(([pattern]) => pattern.test(corpus))?.[1] ?? null;
}

function normalizeDisplayValue(value: string | null | undefined): string | null {
  if (!value || isMissingLabel(value)) return null;
  return value.trim().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function normalizeCourse(value: string | null | undefined): string | null {
  const display = normalizeDisplayValue(value);
  if (!display) return null;

  const normalized = normalizeForMatch(display);
  const genericValues = new Set([
    'interesse',
    'curso',
    'curso de interesse',
    'oferta',
    'com datas',
    'cliente solicitou detalhamento das condicoes de pa',
  ]);

  if (genericValues.has(normalized)) return null;
  if (/\b(pergunta|perguntou|solicitou|aguardando|permanece|condi[cç][oõ]es|documento|valor|bolsa)\b/.test(normalized)) {
    return detectCourse(normalized);
  }

  const detected = detectCourse(normalized);
  if (detected) {
    if (/\bead\b/.test(normalized)) return `${detected} EAD`;
    if (/semipresencial|semi presencial/.test(normalized)) return `${detected} Semipresencial`;
    return detected;
  }

  const wordCount = display.split(/\s+/).length;
  if (display.length > 42 || wordCount > 5) return null;

  return display;
}

function normalizeModality(value: string | null | undefined): string | null {
  const normalized = normalizeForMatch(value);
  if (!normalized) return null;
  if (/semipresencial|semi presencial|presencial no polo/.test(normalized)) return 'Semipresencial';
  if (/\bead\b|online|a distancia|distancia/.test(normalized)) return 'EAD';
  if (/presencial/.test(normalized)) return 'Presencial';
  return normalizeDisplayValue(value);
}

function detectModality(corpus: string): string | null {
  if (/semipresencial|semi presencial|presencial no polo/.test(corpus)) return 'Semipresencial';
  if (/\bead\b|online|a distancia|distancia/.test(corpus)) return 'EAD';
  return null;
}

function detectObjection(corpus: string): string | null {
  if (/preco|valor|mensalidade|caro|bolsa|desconto|condic|parcela/.test(corpus)) return 'Preço/condição';
  if (/tempo|horario|disponibilidade|trabalho|agenda/.test(corpus)) return 'Tempo/disponibilidade';
  if (/document|cpf|rg|historico|certificado|comprovante|dados/.test(corpus)) return 'Documentação';
  if (/pensar|vou ver|depois|decidir|conversar/.test(corpus)) return 'Precisa pensar';
  if (/local|polo|distancia|longe/.test(corpus)) return 'Distância/polo';
  return null;
}

function normalizeObjections(...values: Array<string | null | undefined>): string[] {
  const normalizedCorpus = normalizeForMatch(values.filter(Boolean).join(' '));
  if (!normalizedCorpus) return [];

  const objections = new Set<string>();

  if (/preco|valor|mensalidade|caro|bolsa|desconto|condic|parcela|pagamento|boleto|pix/.test(normalizedCorpus)) {
    objections.add('Preço/condição');
  }
  if (/document|cpf|rg|historico|certificado|comprovante|dados/.test(normalizedCorpus)) {
    objections.add('Documentos');
  }
  if (/tempo|horario|disponibilidade|agenda|quando comec|inicio|comecar|comecaria/.test(normalizedCorpus)) {
    objections.add('Tempo/disponibilidade');
  }
  if (/local|polo|localizacao|distancia|longe|endereco/.test(normalizedCorpus)) {
    objections.add('Polo/localização');
  }
  if (/concorrent|uniaselvi|anhanguera|estacio|cruzeiro|outra faculdade/.test(normalizedCorpus)) {
    objections.add('Comparou concorrente');
  }
  if (/ead|semipresencial|semi presencial|modalidade/.test(normalizedCorpus)) {
    objections.add('Dúvida de modalidade');
  }
  if (/sem resposta|aguardando|retomar depois|retomar|nao respondeu/.test(normalizedCorpus)) {
    objections.add('Sem resposta/follow-up');
  }

  const fallback = detectObjection(normalizedCorpus);
  if (fallback) objections.add(fallback === 'Documentação' ? 'Documentos' : fallback === 'Distância/polo' ? 'Polo/localização' : fallback);

  return Array.from(objections);
}

function normalizeReportLabel(value: string | null | undefined): string | null {
  const display = normalizeDisplayValue(value);
  if (!display) return null;

  const normalized = normalizeForMatch(display);
  const technicalLabels = new Set([
    'auditoria ia',
    'auditoria i.a',
    'auditoria i a',
    'crm',
    'crm unopar',
    'unopar',
    'whatsapp',
    'whats app',
    'saquarema',
    'macae',
    'macaé',
    'cabo frio',
    'nova friburgo',
    'friburgo',
    'curso',
    'lead',
    'aluno',
    'cliente',
    'contato',
    'greeting',
    'saudacao',
    'saudação',
    'cumprimento',
    'resposta rapida',
    'resposta rápida',
    'novo contato',
    'ead',
    'semipresencial',
    'presencial',
    'engajamento',
  ]);

  if (technicalLabels.has(normalized)) return null;
  if (/^polo\b/.test(normalized)) return null;
  if (/^local\b/.test(normalized)) return null;
  if (/^curso\b/.test(normalized)) return null;
  if (/\bwhats(app)?\b/.test(normalized)) return null;
  if (/\bauditoria\b|\bunopar\b|\bcrm\b|\bgreeting\b|\bsaudacao\b|\bcumprimento\b|\bnovo contato\b/.test(normalized)) return null;
  if (display.length > 34 || display.split(/\s+/).length > 4) return null;

  const canonicalLabels: Array<[RegExp, string]> = [
    [/^interessad[oa]$|^lead quente$|^quente$/, 'Interessado'],
    [/^aguardando$|^aguardando retorno$/, 'Aguardando'],
    [/sem resposta|nao respondeu|não respondeu/, 'Sem resposta'],
    [/aguardando documento|documento pendente/, 'Aguardando documentos'],
    [/aguardando pagamento|pagamento pendente/, 'Aguardando pagamento'],
    [/envio documento|documentos?/, 'Documentos'],
    [/retomar depois|retorno depois/, 'Retomar depois'],
    [/duvida ead|d[uú]vida ead/, 'Dúvida EAD'],
    [/duvida semipresencial|d[uú]vida semipresencial/, 'Dúvida Semipresencial'],
    [/preco|pre[cç]o|condi[cç][aã]o|valor|bolsa/, 'Preço/Condição'],
    [/pediu desconto|desconto/, 'Pediu desconto'],
    [/comparou concorrente|concorrent|uniaselvi|anhanguera/, 'Comparou concorrente'],
    [/troca instituicao|transfer[eê]ncia|transferencia/, 'Transferência/troca'],
    [/aproveitamento.*disciplina|dispensa.*disciplina/, 'Aproveitamento disciplinas'],
    [/problema tecnico|suporte tecnico|acesso|prova/, 'Suporte acadêmico'],
    [/agendamento/, 'Agendamento'],
    [/consulta.*vaga|vaga/, 'Consulta de vagas'],
    [/prioridade alta|alta prioridade|urgente/, 'Prioridade alta'],
    [/lead frio|frio/, 'Lead frio'],
  ];

  return canonicalLabels.find(([pattern]) => pattern.test(normalized))?.[1] ?? display;
}

function normalizeStage(value: string | null | undefined): string | null {
  if (!value || isMissingLabel(value)) return null;

  const normalized = normalizeForMatch(value);
  if (/lead novo|awareness/.test(normalized)) return 'Lead Novo';
  if (/atendimento iniciado/.test(normalized)) return 'Atendimento Iniciado';
  if (/sem resposta/.test(normalized)) return 'Sem Resposta do Lead';
  if (/interesse/.test(normalized)) return 'Interesse Identificado';
  if (/modalidade/.test(normalized)) return 'Modalidade Definida';
  if (/curso definido|consideration/.test(normalized)) return 'Curso Definido';
  if (/valores|condi[cç][oõ]es|pre[cç]o/.test(normalized)) return 'Valores/Condições Enviados';
  if (/documentos|dados/.test(normalized)) return 'Dados/Documentos Solicitados';
  if (/inscri[cç][aã]o|decision/.test(normalized)) return 'Inscrição em Andamento';
  if (/pagamento|contrato|negotiation/.test(normalized)) return 'Pagamento/Contrato Pendente';
  if (/matricula efetivada|matriculado|closed won/.test(normalized)) return 'Matrícula Efetivada';
  if (/perdido|nao avancou|closed lost/.test(normalized)) return 'Perdido / Não Avançou';

  return value;
}

function deriveStage(score: LeadScoreRow | undefined, deal: DealRow | undefined, stage: StageRow | undefined): string | null {
  if (stage) return normalizeStage(stage.label || stage.name);
  if (deal?.is_won) return 'Matrícula Efetivada';
  if (deal?.is_lost) return 'Perdido / Não Avançou';
  if (score?.buying_stage) return normalizeStage(BUYING_STAGE_LABELS[score.buying_stage] || score.buying_stage);
  return null;
}

function getLatestByConversation<T extends { conversation_id: string; created_at?: string | null; updated_at?: string | null }>(
  rows: T[],
): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) {
    const current = map.get(row.conversation_id);
    const rowTs = toTimestamp(row.created_at ?? row.updated_at);
    const currentTs = toTimestamp(current?.created_at ?? current?.updated_at);
    if (!current || rowTs >= currentTs) map.set(row.conversation_id, row);
  }
  return map;
}

async function getAuthenticatedContext() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { supabase, error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };

  const { data: profile } = await supabase
    .from('profiles')
    .select('id, role, organization_id')
    .eq('id', user.id)
    .maybeSingle();

  if (!profile?.organization_id) {
    return { supabase, error: NextResponse.json({ error: 'Profile not found' }, { status: 404 }) };
  }

  return { supabase, profile, error: null };
}

export async function GET(request: Request) {
  const { supabase, profile, error } = await getAuthenticatedContext();
  if (error) return error;

  const url = new URL(request.url);
  const period = normalizePeriod(url.searchParams.get('period'));
  const periodRange = getPeriodRange(period, url.searchParams);
  const instanceId = asText(url.searchParams.get('instanceId'));
  const organizationId = profile.organization_id as string;

  const { data: internalContactsData, error: internalContactsError } = await supabase
    .from('whatsapp_internal_contacts')
    .select('name, phone, match_pattern')
    .eq('organization_id', organizationId)
    .eq('active', true);

  if (
    internalContactsError
    && !['42P01', 'PGRST205'].includes(internalContactsError.code || '')
    && !internalContactsError.message?.toLowerCase().includes('whatsapp_internal_contacts')
  ) {
    throw internalContactsError;
  }

  const internalContacts = (internalContactsError ? [] : (internalContactsData ?? [])) as InternalContactRow[];

  const conversationData = await fetchReportConversations(supabase, organizationId, periodRange, instanceId);

  const allConversations = conversationData
    .filter((conversation) => isInsidePeriod(conversation.last_message_at, periodRange))
    .filter((conversation) => !matchesInternalContact(conversation, internalContacts))
    .sort((a, b) => toTimestamp(b.last_message_at ?? b.updated_at) - toTimestamp(a.last_message_at ?? a.updated_at));

  const conversationIdSet = new Set(allConversations.map((conversation) => conversation.id));
  const hasConversationScope = conversationIdSet.size > 0;
  const contactIds = Array.from(new Set(allConversations.map((conversation) => conversation.contact_id).filter(Boolean))) as string[];
  const instanceIds = Array.from(new Set(allConversations.map((conversation) => conversation.instance_id)));

  const fetchDeals = async (): Promise<OptionalQueryResult<DealRow>> => {
    if (!contactIds.length) return { data: [], error: null };

    const query = () =>
      supabase
        .from('deals')
        .select('id, contact_id, title, tags, custom_fields, stage_id, is_won, is_lost, updated_at')
        .eq('organization_id', organizationId)
        .in('contact_id', contactIds)
        .order('updated_at', { ascending: false })
        .limit(1000);

    const withDeletedAtFilter = await query().is('deleted_at', null);
    if (!withDeletedAtFilter.error) return withDeletedAtFilter as OptionalQueryResult<DealRow>;

    console.warn('Enrollment intelligence deals query with deleted_at filter failed, retrying without it', {
      code: withDeletedAtFilter.error.code,
      message: withDeletedAtFilter.error.message,
    });

    return (await query()) as OptionalQueryResult<DealRow>;
  };

  const [instancesResult, scoresResult, memoriesResult, summariesResult, labelsResult, dealsResult, operationalResult] = await Promise.all([
    instanceIds.length
      ? supabase.from('whatsapp_instances').select('id, name, phone').in('id', instanceIds)
      : Promise.resolve({ data: [], error: null }),
    hasConversationScope
      ? supabase
        .from('whatsapp_lead_scores')
        .select('conversation_id, score, temperature, buying_stage, factors, updated_at')
        .eq('organization_id', organizationId)
      : Promise.resolve({ data: [], error: null }),
    hasConversationScope
      ? supabase
        .from('whatsapp_chat_memory')
        .select('conversation_id, memory_type, key, value, context, confidence, updated_at')
        .eq('organization_id', organizationId)
        .limit(10000)
      : Promise.resolve({ data: [], error: null }),
    hasConversationScope
      ? supabase
        .from('whatsapp_conversation_summaries')
        .select('conversation_id, summary, key_points, next_actions, customer_sentiment, created_at')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false })
        .limit(10000)
      : Promise.resolve({ data: [], error: null }),
    hasConversationScope
      ? supabase
        .from('whatsapp_conversation_labels')
        .select('conversation_id, label:whatsapp_labels(name)')
        .eq('organization_id', organizationId)
        .limit(10000)
      : Promise.resolve({ data: [], error: null }),
    fetchDeals(),
    hasConversationScope
      ? supabase
        .from('whatsapp_operational_intelligence')
        .select('conversation_id, lead_profile, sales_profile, pipeline_decision, confidence, updated_at')
        .eq('organization_id', organizationId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const instances = optionalRows(instancesResult as OptionalQueryResult<InstanceRow>, 'whatsapp_instances');
  const scores = optionalRows(scoresResult as OptionalQueryResult<LeadScoreRow>, 'whatsapp_lead_scores')
    .filter((score) => conversationIdSet.has(score.conversation_id));
  const memories = optionalRows(memoriesResult as OptionalQueryResult<MemoryRow>, 'whatsapp_chat_memory')
    .filter((memory) => conversationIdSet.has(memory.conversation_id));
  const summaries = optionalRows(summariesResult as OptionalQueryResult<SummaryRow>, 'whatsapp_conversation_summaries')
    .filter((summary) => conversationIdSet.has(summary.conversation_id));
  const labels = optionalRows(labelsResult as OptionalQueryResult<LabelRow>, 'whatsapp_conversation_labels')
    .filter((label) => conversationIdSet.has(label.conversation_id));
  const deals = optionalRows(dealsResult as OptionalQueryResult<DealRow>, 'deals');
  const operationalRows = optionalRows(operationalResult as OptionalQueryResult<OperationalRow>, 'whatsapp_operational_intelligence')
    .filter((row) => conversationIdSet.has(row.conversation_id));

  const stageIds = Array.from(new Set(deals.map((deal) => deal.stage_id).filter(Boolean))) as string[];
  const { data: stageData, error: stageError } = stageIds.length
    ? await supabase.from('board_stages').select('id, label, name, order').in('id', stageIds)
    : { data: [], error: null };

  if (stageError) {
    console.warn('Enrollment intelligence optional query failed: board_stages', {
      code: stageError.code,
      message: stageError.message,
      details: stageError.details,
    });
  }

  const instanceById = new Map(instances.map((instance) => [instance.id, instance]));
  const scoreByConversation = new Map(scores.map((score) => [score.conversation_id, score]));
  const operationalByConversation = new Map(operationalRows.map((row) => [row.conversation_id, row]));
  const latestSummaryByConversation = getLatestByConversation(summaries);
  const stageById = new Map(((stageError ? [] : stageData ?? []) as StageRow[]).map((stage) => [stage.id, stage]));

  const memoriesByConversation = new Map<string, MemoryRow[]>();
  for (const memory of memories) {
    const list = memoriesByConversation.get(memory.conversation_id) ?? [];
    list.push(memory);
    memoriesByConversation.set(memory.conversation_id, list);
  }

  const labelsByConversation = new Map<string, string[]>();
  for (const label of labels) {
    const labelValues = Array.isArray(label.label) ? label.label : label.label ? [label.label] : [];
    const names = labelValues.map((item) => item.name).filter((name): name is string => Boolean(name));
    if (!names.length) continue;
    const list = labelsByConversation.get(label.conversation_id) ?? [];
    list.push(...names);
    labelsByConversation.set(label.conversation_id, list);
  }

  const latestDealByContact = new Map<string, DealRow>();
  for (const deal of deals) {
    if (!deal.contact_id) continue;
    const current = latestDealByContact.get(deal.contact_id);
    if (!current || toTimestamp(deal.updated_at) >= toTimestamp(current.updated_at)) {
      latestDealByContact.set(deal.contact_id, deal);
    }
  }

  const poles = new Map<string, number>();
  const courses = new Map<string, number>();
  const modalities = new Map<string, number>();
  const objections = new Map<string, number>();
  const stages = new Map<string, number>();
  const labelsMap = new Map<string, number>();
  const sellerSignals = {
    qualification: 0,
    modality: 0,
    course: 0,
    price: 0,
    documents: 0,
    enrollment: 0,
  };

  let scoreSum = 0;
  let scoreCount = 0;
  let enrolled = 0;
  let atRisk = 0;

  const processedConversations = allConversations.map((conversation) => {
    const instance = instanceById.get(conversation.instance_id);
    const score = scoreByConversation.get(conversation.id);
    const operational = operationalByConversation.get(conversation.id);
    const leadProfile = operational?.lead_profile ?? {};
    const salesProfile = operational?.sales_profile ?? {};
    const pipelineDecision = operational?.pipeline_decision ?? {};
    const summary = latestSummaryByConversation.get(conversation.id);
    const conversationMemories = memoriesByConversation.get(conversation.id) ?? [];
    const conversationLabels = labelsByConversation.get(conversation.id) ?? [];
    const deal = conversation.contact_id ? latestDealByContact.get(conversation.contact_id) : undefined;
    const stage = deal?.stage_id ? stageById.get(deal.stage_id) : undefined;

    const corpus = getTextCorpus([
      conversation.last_message_text,
      summary?.summary,
      ...asArray(summary?.key_points).map(String),
      ...asArray(summary?.next_actions).map(String),
      ...conversationLabels,
      ...conversationMemories.flatMap((memory) => [memory.key, memory.value, memory.context]),
      ...((deal?.tags ?? []) as string[]),
      asText(leadProfile.pole),
      asText(leadProfile.course),
      asText(leadProfile.modality),
      asText(leadProfile.shift),
      asText(leadProfile.scholarship),
      asText(leadProfile.documents_pending),
      ...asStringArray(leadProfile.objections),
      asText(pipelineDecision.recommended_stage_label),
      asText(deal?.custom_fields?.polo),
      asText(deal?.custom_fields?.poloDeInteresse),
      asText(deal?.custom_fields?.cursoDeInteresse),
      asText(deal?.custom_fields?.curso),
      asText(deal?.custom_fields?.modalidade),
      asText(deal?.custom_fields?.motivoDePerda),
    ]);

    const pole = (instance?.name || instance?.phone || 'Polo não identificado')
      .replace(/\s*-\s*WhatsApp\s*$/i, '')
      .trim();
    const course =
      normalizeCourse(asText(deal?.custom_fields?.curso))
      || normalizeCourse(asText(deal?.custom_fields?.cursoDeInteresse))
      || normalizeCourse(asText(leadProfile.course))
      || normalizeCourse(
        conversationMemories.find((memory) => /curso(_| de )?interesse|curso$/.test(normalizeForMatch(memory.key)))?.value,
      )
      || detectCourse(corpus);
    const modality =
      normalizeModality(asText(deal?.custom_fields?.modalidade))
      || normalizeModality(asText(leadProfile.modality))
      || normalizeModality(
        conversationMemories.find((memory) => /modalidade|ead|semipresencial/.test(normalizeForMatch(`${memory.key} ${memory.value}`)))?.value,
      )
      || detectModality(corpus);
    const objectionsForConversation = new Set<string>([
      ...normalizeObjections(asText(deal?.custom_fields?.motivoDePerda)),
      ...asStringArray(leadProfile.objections).flatMap((objection) => normalizeObjections(objection)),
      ...conversationLabels.flatMap((label) => normalizeObjections(label)),
      ...((deal?.tags ?? []) as string[]).flatMap((tag) => normalizeObjections(tag)),
      ...normalizeObjections(corpus),
    ]);
    const stageLabel = normalizeStage(asText(pipelineDecision.recommended_stage_label)) || deriveStage(score, deal, stage);

    increment(poles, pole);
    increment(courses, course);
    increment(modalities, modality);
    for (const objection of objectionsForConversation) increment(objections, objection);
    increment(stages, stageLabel);
    for (const label of conversationLabels) increment(labelsMap, normalizeReportLabel(label));
    for (const label of (deal?.tags ?? []) as string[]) increment(labelsMap, normalizeReportLabel(label));

    const currentScore = typeof score?.score === 'number' ? score.score : null;
    if (typeof score?.score === 'number') {
      scoreSum += score.score;
      scoreCount++;
    }
    if (stageLabel === 'Matrícula Efetivada' || score?.buying_stage === 'closed_won' || deal?.is_won) enrolled++;
    if (
      stageLabel === 'Sem Resposta do Lead' ||
      stageLabel === 'Perdido / Não Avançou' ||
      score?.buying_stage === 'closed_lost' ||
      score?.temperature === 'cold' ||
      /sem resposta|perdido|parado|risco/.test(corpus)
    ) {
      atRisk++;
    }

    if (/curso|interesse|quer saber|informac/.test(corpus)) sellerSignals.qualification++;
    if (/ead|semipresencial|semi presencial|modalidade/.test(corpus)) sellerSignals.modality++;
    if (course || /pedagogia|administracao|enfermagem|educacao fisica|servico social/.test(corpus)) sellerSignals.course++;
    if (salesProfile.seller_sent_prices === true || /valor|mensalidade|preco|bolsa|desconto|condic/.test(corpus)) sellerSignals.price++;
    if (salesProfile.seller_requested_documents === true || /document|cpf|rg|historico|certificado|dados/.test(corpus)) sellerSignals.documents++;
    if (salesProfile.seller_started_enrollment === true || /inscri|matricul|contrato|pagamento|boleto|pix/.test(corpus)) sellerSignals.enrollment++;

    return {
      id: conversation.id,
      contactName: conversation.contact_name || conversation.phone || 'Lead sem nome',
      pole,
      course,
      modality,
      stage: stageLabel,
      score: currentScore,
      temperature: score?.temperature ?? null,
      lastMessageAt: conversation.last_message_at ?? conversation.updated_at,
      summary: summary?.summary ?? null,
    };
  });
  const recent = processedConversations.slice(0, 14);

  return NextResponse.json({
    data: {
      period: {
        key: period,
        label: periodRange.label,
        startAt: periodRange.start?.toISOString() ?? null,
        endAt: periodRange.end?.toISOString() ?? null,
        basis: PERIOD_BASIS,
      },
      filters: {
        instanceId,
      },
      totals: {
        conversations: allConversations.length,
        avgScore: scoreCount ? scoreSum / scoreCount : 0,
        enrolled,
        atRisk,
      },
      topPoles: top(poles, 8),
      topCourses: top(courses, 8),
      topModalities: top(modalities, 4),
      topObjections: top(objections, 8),
      topStages: top(stages, 10),
      topLabels: top(labelsMap, 8),
      salesSignals: [
        { key: 'qualification', label: 'Qualificação', count: sellerSignals.qualification },
        { key: 'modality', label: 'Modalidade', count: sellerSignals.modality },
        { key: 'course', label: 'Curso', count: sellerSignals.course },
        { key: 'price', label: 'Valores/condições', count: sellerSignals.price },
        { key: 'documents', label: 'Documentos', count: sellerSignals.documents },
        { key: 'enrollment', label: 'Inscrição/matrícula', count: sellerSignals.enrollment },
      ],
      recent: recent.slice(0, 14),
    },
  });
}
