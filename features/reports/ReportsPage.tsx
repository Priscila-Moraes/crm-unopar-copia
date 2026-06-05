'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Brain,
  Calendar,
  GraduationCap,
  Loader2,
  MapPin,
  MessageSquare,
  RefreshCw,
  Sparkles,
  Target,
  TrendingUp,
  Users,
} from 'lucide-react';
import { formatInstanceName } from '@/lib/utils/formatInstanceName';

type CountItem = { label: string; count: number };
type SalesSignal = { key: string; label: string; count: number };
type ReportPeriod = 'today' | 'yesterday' | 'last7' | 'last14' | 'last30' | 'thisMonth' | 'previousMonth' | 'custom' | 'all';

type RecentInsight = {
  id: string;
  contactName: string;
  pole: string;
  course: string | null;
  modality: string | null;
  stage: string | null;
  score: number | null;
  temperature: string | null;
  lastMessageAt: string | null;
  summary: string | null;
};

type EnrollmentReport = {
  period: {
    key: ReportPeriod;
    label: string;
    startAt: string | null;
    endAt?: string | null;
    basis?: string;
  };
  filters?: {
    instanceId: string | null;
  };
  totals: {
    conversations: number;
    avgScore: number;
    enrolled: number;
    atRisk: number;
  };
  topPoles: CountItem[];
  topCourses: CountItem[];
  topModalities: CountItem[];
  topObjections: CountItem[];
  topStages: CountItem[];
  topLabels: CountItem[];
  salesSignals: SalesSignal[];
  recent: RecentInsight[];
};

type ReportInstance = {
  id: string;
  name: string | null;
  phone: string | null;
  status?: string | null;
};

const REPORT_PERIOD_OPTIONS: Array<{ value: ReportPeriod; label: string }> = [
  { value: 'today', label: 'Hoje' },
  { value: 'yesterday', label: 'Ontem' },
  { value: 'last7', label: '7 dias' },
  { value: 'last14', label: '14 dias' },
  { value: 'last30', label: '30 dias' },
  { value: 'thisMonth', label: 'Este mês' },
  { value: 'previousMonth', label: 'Mês anterior' },
  { value: 'custom', label: 'Personalizado' },
];

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { cache: 'no-store', ...init });
  const json = await res.json().catch(() => ({}));
  const message = typeof json.error === 'string' ? json.error : json.error?.message;
  if (!res.ok) throw new Error(message || res.statusText);
  return json.data ?? json;
}

function percent(value: number): string {
  return `${Math.round(value)}%`;
}

function niceLabel(value: string): string {
  return value.replace(/_/g, ' ');
}

function normalizeForReport(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

function getManagementLabel(item: CountItem): string | null {
  const normalized = normalizeForReport(item.label);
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
    'new lead',
    'new_lead',
  ]);

  if (!normalized || technicalLabels.has(normalized)) return null;
  if (/^polo\b/.test(normalized)) return null;
  if (/^local\b/.test(normalized)) return null;
  if (/^curso\b/.test(normalized)) return null;
  if (/\bwhats(app)?\b|\bauditoria\b|\bunopar\b|\bcrm\b|\bgreeting\b|\bsaudacao\b|\bcumprimento\b|\bnovo contato\b/.test(normalized)) return null;
  if (item.label.length > 34 || item.label.trim().split(/\s+/).length > 4) return null;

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

  return canonicalLabels.find(([pattern]) => pattern.test(normalized))?.[1] ?? niceLabel(item.label);
}

function buildManagementLabels(items: CountItem[]): CountItem[] {
  const labels = new Map<string, number>();

  for (const item of items) {
    const label = getManagementLabel(item);
    if (!label) continue;
    labels.set(label, (labels.get(label) ?? 0) + item.count);
  }

  return Array.from(labels.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
}

function periodBasisLabel(basis?: string): string {
  if (basis === 'conversation_last_message_at') return 'pela última mensagem da conversa';
  return 'pela atualização da análise';
}

function toDateInputValue(date: Date): string {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 10);
}

function dateInputDaysAgo(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return toDateInputValue(date);
}

function formatDateTime(value: string | null): string {
  if (!value) return 'Sem data';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

function formatTime(value: Date | null): string | null {
  if (!value) return null;

  return new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(value);
}

function StatCard({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof BarChart3;
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400">{label}</p>
          <p className="mt-2 text-2xl font-bold text-white">{value}</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-500/10 text-cyan-300">
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">{hint}</p>
    </div>
  );
}

function RankingList({
  title,
  icon: Icon,
  items,
  empty,
}: {
  title: string;
  icon: typeof BarChart3;
  items: CountItem[];
  empty: string;
}) {
  const max = Math.max(...items.map((item) => item.count), 1);

  return (
    <section className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
      <div className="mb-4 flex items-center gap-2">
        <Icon className="h-4 w-4 text-cyan-300" />
        <h2 className="text-sm font-semibold text-white">{title}</h2>
      </div>

      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{empty}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.label}>
              <div className="mb-1 flex items-center justify-between gap-3 text-xs">
                <span className="truncate text-slate-300">{niceLabel(item.label)}</span>
                <span className="font-semibold text-white">{item.count}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-cyan-400"
                  style={{ width: `${Math.max(8, (item.count / max) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export default function ReportsPage() {
  const [report, setReport] = useState<EnrollmentReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState<ReportPeriod>('last30');
  const [selectedInstanceId, setSelectedInstanceId] = useState('all');
  const [instances, setInstances] = useState<ReportInstance[]>([]);
  const [customStartDate, setCustomStartDate] = useState(() => dateInputDaysAgo(6));
  const [customEndDate, setCustomEndDate] = useState(() => dateInputDaysAgo(0));
  const [error, setError] = useState<string | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const loadReport = useCallback(async () => {
    setError(null);
    const params = new URLSearchParams({ period });
    if (selectedInstanceId !== 'all') params.set('instanceId', selectedInstanceId);
    if (period === 'custom') {
      params.set('startDate', customStartDate);
      params.set('endDate', customEndDate);
    }
    const data = await fetchJson<EnrollmentReport>(`/api/reports/enrollment-intelligence?${params.toString()}`);
    setReport(data);
    setLastUpdatedAt(new Date());
  }, [customEndDate, customStartDate, period, selectedInstanceId]);

  useEffect(() => {
    let active = true;

    fetchJson<ReportInstance[]>('/api/whatsapp/instances')
      .then((data) => {
        if (!active) return;
        setInstances(data);
        setSelectedInstanceId((current) => (
          current !== 'all' && !data.some((instance) => instance.id === current) ? 'all' : current
        ));
      })
      .catch(() => {
        if (!active) return;
        setInstances([]);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    setLoading(true);
    loadReport()
      .catch((err) => setError(err instanceof Error ? err.message : 'Não foi possível carregar a análise.'))
      .finally(() => setLoading(false));
  }, [loadReport]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await loadReport();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar a análise.');
    } finally {
      setRefreshing(false);
    }
  };

  const signalTotal = useMemo(
    () => report?.salesSignals.reduce((sum, signal) => sum + signal.count, 0) ?? 0,
    [report],
  );
  const managementLabels = useMemo(
    () => buildManagementLabels(report?.topLabels ?? []),
    [report?.topLabels],
  );
  const lastUpdatedLabel = formatTime(lastUpdatedAt);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-cyan-400" />
      </div>
    );
  }

  return (
    <div className="min-h-full bg-slate-950 px-4 py-6 text-white md:px-8">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-6">
        <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-medium text-cyan-300">
              <Sparkles className="h-4 w-4" />
              CRM Unopar
            </div>
            <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Análise Gestora</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-400">
              Leads, polos, cursos, gargalos de atendimento e sinais de matrícula detectados pela I.A.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Período atual:{' '}
              {report?.period.label ?? REPORT_PERIOD_OPTIONS.find((option) => option.value === period)?.label}
              {' · '}
              {periodBasisLabel(report?.period.basis)}
              {' · '}
              {selectedInstanceId === 'all'
                ? 'todos os polos'
                : formatInstanceName(instances.find((instance) => instance.id === selectedInstanceId)?.name || 'polo filtrado')}
            </p>
          </div>

          <div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 md:min-w-[34rem]">
            <div className="flex flex-wrap rounded-lg border border-white/10 bg-slate-950/70 p-1">
              {REPORT_PERIOD_OPTIONS.map((option) => {
                const active = period === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setPeriod(option.value)}
                    className={`min-h-9 rounded-md px-3 text-sm font-medium transition ${
                      active
                        ? 'bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-500/20'
                        : 'text-slate-400 hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            {period === 'custom' && (
              <div className="grid gap-3 rounded-lg border border-cyan-400/30 bg-cyan-400/5 p-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Data inicial
                  <span className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-slate-100 focus-within:border-cyan-400">
                    <Calendar className="h-4 w-4 text-slate-500" />
                    <input
                      type="date"
                      value={customStartDate}
                      onChange={(event) => setCustomStartDate(event.target.value)}
                      className="w-full bg-transparent text-sm font-medium text-slate-100 outline-none [color-scheme:dark]"
                    />
                  </span>
                </label>
                <span className="hidden pb-2 text-sm text-slate-500 sm:block">até</span>
                <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Data final
                  <span className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-950 px-3 py-2 text-slate-100 focus-within:border-cyan-400">
                    <Calendar className="h-4 w-4 text-slate-500" />
                    <input
                      type="date"
                      value={customEndDate}
                      onChange={(event) => setCustomEndDate(event.target.value)}
                      className="w-full bg-transparent text-sm font-medium text-slate-100 outline-none [color-scheme:dark]"
                    />
                  </span>
                </label>
              </div>
            )}

            <label className="flex flex-col gap-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Polo analisado
              <select
                value={selectedInstanceId}
                onChange={(event) => setSelectedInstanceId(event.target.value)}
                className="min-h-10 rounded-lg border border-white/10 bg-slate-950 px-3 text-sm font-medium normal-case tracking-normal text-slate-100 outline-none transition focus:border-cyan-400"
              >
                <option value="all">Todos os polos</option>
                {instances.map((instance) => (
                  <option key={instance.id} value={instance.id}>
                    {instance.name ? formatInstanceName(instance.name) : instance.phone || 'Polo sem nome'}
                    {instance.status === 'connected' ? ' · conectado' : ''}
                  </option>
                ))}
              </select>
            </label>

            <button
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-white transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {refreshing ? 'Atualizando análise...' : 'Atualizar análise'}
            </button>
            <p className="min-h-4 text-center text-[11px] font-medium text-slate-500" aria-live="polite">
              {refreshing
                ? 'Buscando dados atualizados da operação...'
                : lastUpdatedLabel
                  ? `Última atualização: ${lastUpdatedLabel}`
                  : 'A análise será atualizada ao carregar os dados.'}
            </p>
          </div>
        </header>

        {error && (
          <div className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-100">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={MessageSquare}
            label="Conversas no período"
            value={String(report?.totals.conversations ?? 0)}
            hint="Leads com conversa no WhatsApp"
          />
          <StatCard
            icon={TrendingUp}
            label="Score médio"
            value={percent(report?.totals.avgScore ?? 0)}
            hint="Intenção média detectada"
          />
          <StatCard
            icon={GraduationCap}
            label="Matrículas detectadas"
            value={String(report?.totals.enrolled ?? 0)}
            hint="Sinais de matrícula concluída"
          />
          <StatCard
            icon={AlertTriangle}
            label="Leads em risco"
            value={String(report?.totals.atRisk ?? 0)}
            hint="Sem resposta, frios ou perdidos"
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <RankingList
            title="Polos"
            icon={MapPin}
            items={report?.topPoles ?? []}
            empty="Sem polos consolidados no período."
          />
          <RankingList
            title="Cursos de interesse"
            icon={Target}
            items={report?.topCourses ?? []}
            empty="Sem cursos identificados ainda."
          />
          <RankingList
            title="Objeções"
            icon={AlertTriangle}
            items={report?.topObjections ?? []}
            empty="Sem objeções recorrentes ainda."
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
            <div className="mb-4 flex items-center gap-2">
              <Brain className="h-4 w-4 text-cyan-300" />
              <h2 className="text-sm font-semibold text-white">Inteligência do atendimento</h2>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {(report?.salesSignals ?? []).map((signal) => (
                <div key={signal.key} className="rounded-lg border border-white/10 bg-slate-950/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-400">{signal.label}</span>
                    <span className="text-sm font-bold text-white">{signal.count}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-emerald-400"
                      style={{ width: `${signalTotal ? Math.max(8, (signal.count / signalTotal) * 100) : 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </section>

          <RankingList
            title="Etapas detectadas"
            icon={BarChart3}
            items={report?.topStages ?? []}
            empty="Sem etapas detectadas ainda."
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <RankingList
            title="Modalidades"
            icon={Users}
            items={report?.topModalities ?? []}
            empty="Sem modalidade identificada ainda."
          />
          <RankingList
            title="Etiquetas recorrentes"
            icon={Target}
            items={managementLabels}
            empty="Sem etiquetas recorrentes no período."
          />
        </div>

        <section className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <div className="mb-4 flex items-center gap-2">
            <ArrowRight className="h-4 w-4 text-cyan-300" />
            <h2 className="text-sm font-semibold text-white">Últimos aprendizados</h2>
          </div>

          {(report?.recent ?? []).length === 0 ? (
            <p className="text-sm text-slate-500">Nenhuma conversa consolidada no período.</p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-white/10">
              <div className="grid grid-cols-12 gap-3 border-b border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-semibold uppercase text-slate-500">
                <span className="col-span-3">Lead</span>
                <span className="col-span-2">Polo</span>
                <span className="col-span-3">Perfil</span>
                <span className="col-span-2">Pipeline</span>
                <span className="col-span-2 text-right">Score</span>
              </div>
              {report?.recent.map((item) => (
                <div key={item.id} className="grid grid-cols-12 gap-3 border-b border-white/5 px-3 py-3 text-sm last:border-b-0">
                  <div className="col-span-3 min-w-0">
                    <div className="truncate font-medium text-white">{item.contactName}</div>
                    <div className="mt-1 text-xs text-slate-500">{formatDateTime(item.lastMessageAt)}</div>
                  </div>
                  <div className="col-span-2 min-w-0 text-xs text-slate-400">
                    <div className="truncate">{item.pole}</div>
                  </div>
                  <div className="col-span-3 min-w-0 text-xs text-slate-400">
                    <div className="truncate">{item.course || 'Curso não identificado'}</div>
                    <div className="truncate">{item.modality || 'Modalidade pendente'}</div>
                  </div>
                  <div className="col-span-2 min-w-0 text-sm text-slate-300">
                    <span className="truncate">{item.stage || 'Sem etapa detectada'}</span>
                  </div>
                  <div className={`col-span-2 text-right text-sm font-semibold ${item.score === null ? 'text-slate-500' : 'text-cyan-300'}`}>
                    {item.score === null ? 'Sem score' : `${item.score}/100`}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
