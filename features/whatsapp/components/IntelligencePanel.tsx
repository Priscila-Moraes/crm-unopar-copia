'use client';

import { useState } from 'react';
import {
  useConversationIntelligence,
  useWhatsAppAIConfig,
  useWhatsAppLabels,
  useAssignLabel,
  useRemoveLabel,
  useAcceptStageSuggestion,
  useDismissStageSuggestion,
} from '@/lib/query/whatsapp';
import { useToast } from '@/context/ToastContext';
import type {
  WhatsAppConversation,
  ChatMemory,
  LeadScore,
  ConversationLabel,
  WhatsAppFollowUp,
  BuyingStage,
  WhatsAppStageSuggestion,
  WhatsAppOperationalIntelligence,
} from '@/types/whatsapp';
import { formatDistanceToNow, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  Brain,
  Flame,
  Thermometer,
  Snowflake,
  Zap,
  Tag,
  Clock,
  ChevronDown,
  ChevronUp,
  X,
  Plus,
  Target,
  FileText,
  User,
  Heart,
  DollarSign,
  Calendar,
  Shield,
  Star,
  MessageSquare,
  Loader2,
  TrendingUp,
  ArrowRightCircle,
  CheckCircle2,
} from 'lucide-react';

interface IntelligencePanelProps {
  conversation: WhatsAppConversation;
}

const buyingStagePt: Record<string, string> = {
  awareness: 'Descoberta',
  interest: 'Interesse',
  consideration: 'Considerando',
  decision: 'Decisão',
  negotiation: 'Negociação',
  closed_won: 'Matrícula efetivada',
  closed_lost: 'Perdido',
};

const memoryKeyLabels: Record<string, string> = {
  primeiro_contato_pedido_informacoes: 'Primeiro contato: pediu informações',
  curso_interesse: 'Curso de interesse',
  formato_aula: 'Formato de aula',
  frequencia_aulas: 'Frequência de aulas',
  interesse_cursos_saude_saquarema: 'Interesse: cursos de saúde em Saquarema',
};

function formatMemoryKey(key: string): string {
  return memoryKeyLabels[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function IntelligencePanel({ conversation }: IntelligencePanelProps) {
  const { data, isLoading } = useConversationIntelligence(conversation.id);
  const { data: aiConfig } = useWhatsAppAIConfig(conversation.instance_id);
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['suggestion', 'operational', 'score', 'labels', 'memory', 'summary']),
  );

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-5 h-5 text-violet-500 animate-spin" />
      </div>
    );
  }

  if (!data) return null;

  const operationalContext = buildOperationalContext(data);
  const isMonitorOnly = Boolean(aiConfig?.monitor_only);

  return (
    <div className="flex flex-col h-full overflow-y-auto bg-white dark:bg-dark-card border-l border-slate-200 dark:border-white/10">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10">
        <h3 className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-2">
          <Brain className="w-4 h-4 text-violet-500" />
          Inteligência
        </h3>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {/* Suggested next step */}
        <StageSuggestionSection
          conversationId={conversation.id}
          suggestion={data.stageSuggestion}
          fallbackContext={operationalContext}
          expanded={expandedSections.has('suggestion')}
          onToggle={() => toggleSection('suggestion')}
        />

        {/* Operational Intelligence */}
        <OperationalSection
          context={operationalContext}
          intelligence={data.operationalIntelligence}
          expanded={expandedSections.has('operational')}
          onToggle={() => toggleSection('operational')}
        />

        {/* Lead Score */}
        <ScoreSection
          leadScore={data.leadScore}
          expanded={expandedSections.has('score')}
          onToggle={() => toggleSection('score')}
        />

        {/* Labels */}
        <LabelsSection
          labels={data.labels}
          conversationId={conversation.id}
          expanded={expandedSections.has('labels')}
          onToggle={() => toggleSection('labels')}
        />

        {/* Memory */}
        <MemorySection
          memories={data.memories}
          expanded={expandedSections.has('memory')}
          onToggle={() => toggleSection('memory')}
        />

        {/* Follow-ups */}
        <FollowUpsSection
          conversationId={conversation.id}
          followUps={data.followUps}
          monitorOnly={isMonitorOnly}
          expanded={expandedSections.has('followups')}
          onToggle={() => toggleSection('followups')}
        />

        {/* Summary */}
        {data.summary && (
          <SummarySection
            summary={data.summary}
            expanded={expandedSections.has('summary')}
            onToggle={() => toggleSection('summary')}
          />
        )}
      </div>
    </div>
  );
}

type PipelineContext = {
  dealId: string;
  dealTitle: string;
  boardId: string | null;
  boardName: string | null;
  stageId: string | null;
  stageLabel: string | null;
  stageOrder: number | null;
  isWon: boolean;
  isLost: boolean;
  updatedAt?: string;
} | null;

type IntelligenceData = {
  memories: ChatMemory[];
  leadScore: LeadScore | null;
  labels: ConversationLabel[];
  followUps: WhatsAppFollowUp[];
  summary: {
    summary: string;
    key_points: string[];
    next_actions: string[];
    created_at: string;
  } | null;
  pipeline?: PipelineContext;
  stageSuggestion?: WhatsAppStageSuggestion | null;
  operationalIntelligence?: WhatsAppOperationalIntelligence | null;
};

type EnrollmentSignal = {
  key: string;
  label: string;
  active: boolean;
};

type StageSuggestion = {
  label: string;
  reason: string;
};

type OperationalContext = {
  confidence: number;
  currentStage: string;
  stageDescription: string;
  leadStatus: string;
  suggestion: StageSuggestion | null;
  signals: EnrollmentSignal[];
};

const buyingStageLabels: Record<BuyingStage, string> = {
  awareness: 'Lead Novo',
  interest: 'Interesse Identificado',
  consideration: 'Curso Definido',
  decision: 'Inscrição em Andamento',
  negotiation: 'Pagamento/Contrato Pendente',
  closed_won: 'Matrícula Efetivada',
  closed_lost: 'Perdido / Não Avançou',
};

const stageDescriptions: Record<string, string> = {
  'Lead Novo': 'Lead captado, aguardando início ou histórico suficiente do atendimento.',
  'Atendimento Iniciado': 'Há interação do vendedor ou conversa em andamento.',
  'Sem Resposta do Lead': 'Lead sem avanço claro após tentativa de contato.',
  'Interesse Identificado': 'Lead demonstrou interesse, mas ainda faltam definições importantes.',
  'Modalidade Definida': 'Modalidade EAD ou semipresencial já apareceu na conversa.',
  'Curso Definido': 'Curso de interesse identificado ou próximo de confirmação.',
  'Valores/Condições Enviados': 'Valores, bolsa, desconto ou condições foram abordados.',
  'Dados/Documentos Solicitados': 'Lead entrou na etapa de documentação ou envio de dados.',
  'Inscrição em Andamento': 'Processo de inscrição iniciado ou encaminhado.',
  'Pagamento/Contrato Pendente': 'Etapa depende de pagamento, boleto, PIX ou contrato.',
  'Matrícula Efetivada': 'Conversa indica matrícula concluída.',
  'Perdido / Não Avançou': 'Conversa indica desistência, perda ou não avanço.',
};

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function buildOperationalContext(data: IntelligenceData): OperationalContext {
  const corpus = normalizeText([
    ...data.labels.map((item) => item.label?.name ?? ''),
    ...data.memories.flatMap((item) => [item.key, item.value, item.context ?? '']),
    data.summary?.summary ?? '',
    ...(data.summary?.key_points ?? []),
    ...(data.summary?.next_actions ?? []),
    data.pipeline?.stageLabel ?? '',
    data.leadScore?.buying_stage ?? '',
  ].join(' '));

  const signalDefinitions: Array<Omit<EnrollmentSignal, 'active'> & { pattern: RegExp }> = [
    { key: 'interest', label: 'Interesse', pattern: /interesse|interessad|quer saber|informac|curso/ },
    { key: 'pole', label: 'Polo', pattern: /polo|unidade|cidade|macae|campos|cabo frio|rio das ostras|niteroi/ },
    { key: 'modality', label: 'Modalidade', pattern: /ead|semi presencial|semipresencial|online|distancia|modalidade/ },
    { key: 'course', label: 'Curso', pattern: /curso|pedagogia|administracao|enfermagem|educacao fisica|servico social/ },
    { key: 'price', label: 'Valores', pattern: /valor|mensalidade|preco|bolsa|desconto|condic|parcela|investimento/ },
    { key: 'documents', label: 'Documentos', pattern: /document|cpf|rg|historico|comprovante|certificado|dados/ },
    { key: 'enrollment', label: 'Inscrição', pattern: /inscri|matricul|contrato|pagamento|boleto|pix/ },
  ];

  const signals = signalDefinitions.map(({ pattern, ...signal }) => ({
    ...signal,
    active: pattern.test(corpus),
  }));

  const activeSignalCount = signals.filter((signal) => signal.active).length;
  const score = data.leadScore?.score ?? 0;
  const confidence = Math.min(95, Math.max(35, score + activeSignalCount * 8 + (data.summary ? 10 : 0)));

  const suggestedLabel = data.leadScore?.buying_stage
    ? buyingStageLabels[data.leadScore.buying_stage]
    : null;
  const currentStage = data.pipeline?.stageLabel || suggestedLabel || 'Sem card vinculado';
  const stageDescription = stageDescriptions[currentStage] || 'Aguardando mais evidências da conversa para classificar a etapa.';

  let leadStatus = 'Aguardando sinais do atendimento';
  if (data.leadScore?.temperature === 'on_fire' || data.leadScore?.temperature === 'hot') leadStatus = 'Lead com alta intenção';
  else if (data.leadScore?.temperature === 'warm') leadStatus = 'Lead em acompanhamento';
  else if (activeSignalCount >= 3) leadStatus = 'Atendimento com sinais úteis';

  const nextAction = data.summary?.next_actions?.[0];
  const suggestion = suggestedLabel
    ? {
        label: suggestedLabel,
        reason: nextAction || stageDescriptions[suggestedLabel] || 'Sugestão calculada pelos sinais da conversa.',
      }
    : nextAction
      ? {
          label: 'Acompanhar manualmente',
          reason: nextAction,
        }
      : null;

  return {
    confidence,
    currentStage,
    stageDescription,
    leadStatus,
    suggestion,
    signals,
  };
}

function valueAsString(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

function valueAsBoolean(value: unknown): boolean {
  return value === true;
}

function valueAsStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => valueAsString(item))
    .filter((item): item is string => Boolean(item));
}

function StageSuggestionSection({
  conversationId,
  suggestion,
  fallbackContext,
  expanded,
  onToggle,
}: {
  conversationId: string;
  suggestion?: WhatsAppStageSuggestion | null;
  fallbackContext: OperationalContext;
  expanded: boolean;
  onToggle: () => void;
}) {
  const accept = useAcceptStageSuggestion();
  const dismiss = useDismissStageSuggestion();
  const { addToast } = useToast();
  const isBusy = accept.isPending || dismiss.isPending;
  const confidence = suggestion ? Math.round((suggestion.confidence ?? 0) * 100) : Math.round(fallbackContext.confidence);
  const stageLabel = suggestion?.to_stage?.label || suggestion?.to_stage_label || fallbackContext.suggestion?.label;

  return (
    <div className={`rounded-xl border overflow-hidden ${
      suggestion
        ? 'border-cyan-500/30 bg-cyan-500/5'
        : 'border-slate-200 dark:border-white/10'
    }`}>
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-cyan-500/10 transition-colors"
      >
        <div className="flex items-center gap-2">
          <ArrowRightCircle className="w-4 h-4 text-cyan-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Próxima etapa sugerida</span>
        </div>
        <div className="flex items-center gap-2">
          {stageLabel && (
            <span className="text-[10px] font-bold text-cyan-600 dark:text-cyan-400">{confidence}%</span>
          )}
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-3">
          {stageLabel ? (
            <div className="rounded-lg border border-cyan-500/25 bg-cyan-500/5 p-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-cyan-500" />
                {stageLabel}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                {suggestion?.reason || fallbackContext.suggestion?.reason || fallbackContext.stageDescription}
              </p>
              <div className="mt-2 text-[10px] font-medium text-cyan-500">
                {suggestion
                  ? 'Aguardando confirmação da equipe.'
                  : 'Movimento automático ativo quando houver evidência suficiente.'}
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-slate-400 italic">
              Ainda não há sugestão de etapa para esta conversa.
            </p>
          )}
          {suggestion && (
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => accept.mutate(
                  { conversationId, suggestionId: suggestion.id },
                  {
                    onSuccess: () => addToast('Card movido com sucesso.', 'success'),
                    onError: (error) => addToast(error instanceof Error ? error.message : 'Não foi possível mover o card.', 'error'),
                  },
                )}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-2 text-[11px] font-bold text-white transition-colors hover:bg-cyan-600 disabled:opacity-50"
              >
                {accept.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightCircle className="h-3.5 w-3.5" />}
                Mover card
              </button>
              <button
                onClick={() => dismiss.mutate(
                  { conversationId, suggestionId: suggestion.id },
                  {
                    onSuccess: () => addToast('Sugestão ignorada.', 'success'),
                    onError: (error) => addToast(error instanceof Error ? error.message : 'Não foi possível ignorar a sugestão.', 'error'),
                  },
                )}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-bold text-slate-600 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5"
              >
                {dismiss.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
                Ignorar
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function OperationalSection({
  context,
  intelligence,
  expanded,
  onToggle,
}: {
  context: OperationalContext;
  intelligence?: WhatsAppOperationalIntelligence | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const leadProfile = intelligence?.lead_profile ?? {};
  const salesProfile = intelligence?.sales_profile ?? {};
  const pipelineDecision = intelligence?.pipeline_decision ?? {};
  const confidence = intelligence ? Math.round((intelligence.confidence ?? 0) * 100) : context.confidence;
  const leadItems = ([
    ['Polo', valueAsString(leadProfile.pole)],
    ['Curso', valueAsString(leadProfile.course)],
    ['Área', valueAsString(leadProfile.interest_area)],
    ['Origem', valueAsBoolean(leadProfile.likely_paid_traffic_entry) ? 'Provável tráfego pago' : null],
    ['Modalidade', valueAsString(leadProfile.modality)],
    ['Turno', valueAsString(leadProfile.shift)],
    ['Bolsa/valores', valueAsString(leadProfile.scholarship)],
    ['Documentos', valueAsString(leadProfile.documents_pending)],
  ] as Array<[string, string | null]>).filter((item): item is [string, string] => Boolean(item[1]));
  const objections = valueAsStringArray(leadProfile.objections);
  const recommendedStage = valueAsString(pipelineDecision.recommended_stage_label) || context.currentStage;
  const autoMoved = valueAsBoolean(pipelineDecision.auto_moved);
  const salesSignals: Array<[string, boolean]> = [
    ['Polo', valueAsBoolean(salesProfile.seller_identified_pole) || context.signals.some((signal) => signal.key === 'pole' && signal.active)],
    ['Curso', valueAsBoolean(salesProfile.seller_identified_course) || context.signals.some((signal) => signal.key === 'course' && signal.active)],
    ['Modalidade', valueAsBoolean(salesProfile.seller_identified_modality) || context.signals.some((signal) => signal.key === 'modality' && signal.active)],
    ['Valores', valueAsBoolean(salesProfile.seller_sent_prices) || context.signals.some((signal) => signal.key === 'price' && signal.active)],
    ['Documentos', valueAsBoolean(salesProfile.seller_requested_documents) || context.signals.some((signal) => signal.key === 'documents' && signal.active)],
    ['Matrícula', valueAsBoolean(salesProfile.seller_started_enrollment) || context.signals.some((signal) => signal.key === 'enrollment' && signal.active)],
  ];

  return (
    <div className="rounded-xl border border-violet-500/25 bg-violet-500/5 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-violet-500/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-violet-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Inteligência operacional</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold text-violet-500">{confidence}%</span>
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-3">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] uppercase text-slate-500">
              <User className="h-3 w-3" />
              Perfil do lead
            </div>
            {leadItems.length === 0 && objections.length === 0 ? (
              <div className="text-[11px] text-slate-600 dark:text-slate-300">{context.leadStatus}</div>
            ) : (
              <div className="space-y-1">
                {leadItems.map(([label, value]) => (
                  <div key={label} className="flex items-start gap-1.5 text-[11px]">
                    <span className="min-w-20 text-slate-400">{label}</span>
                    <span className="text-slate-700 dark:text-slate-300">{value}</span>
                  </div>
                ))}
                {objections.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {objections.map((objection) => (
                      <span
                        key={objection}
                        className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-300"
                      >
                        {objection.replace(/_/g, ' ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[10px] uppercase text-slate-500">
              <MessageSquare className="h-3 w-3" />
              Sinais da matrícula
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {salesSignals.map(([label, active]) => (
                <span
                  key={label}
                  className={`rounded-md px-2 py-1 text-[10px] font-semibold ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-slate-100 text-slate-500 dark:bg-white/10 dark:text-slate-400'
                  }`}
                >
                  {label}
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-lg border border-white/10 bg-white/40 p-3 dark:bg-white/5">
            <div className="text-[10px] uppercase text-slate-500">Pipeline</div>
            <div className="mt-1 text-xs font-semibold text-slate-800 dark:text-white">{recommendedStage}</div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              {autoMoved ? 'Card movido automaticamente pela I.A. com confiança suficiente.' : context.stageDescription}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// SCORE SECTION
// =============================================================================

function ScoreSection({
  leadScore,
  expanded,
  onToggle,
}: {
  leadScore: LeadScore | null;
  expanded: boolean;
  onToggle: () => void;
}) {
  const score = leadScore?.score ?? 0;
  const temp = leadScore?.temperature ?? 'cold';

  const tempConfig = {
    cold: { icon: Snowflake, color: 'text-blue-500', bg: 'bg-blue-500', label: 'Frio' },
    warm: { icon: Thermometer, color: 'text-amber-500', bg: 'bg-amber-500', label: 'Morno' },
    hot: { icon: Flame, color: 'text-orange-500', bg: 'bg-orange-500', label: 'Quente' },
    on_fire: { icon: Zap, color: 'text-red-500', bg: 'bg-red-500', label: 'On Fire' },
  }[temp];

  const TempIcon = tempConfig.icon;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <TempIcon className={`w-4 h-4 ${tempConfig.color}`} />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Lead Score</span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`text-xs font-bold ${tempConfig.color}`}>{score}/100</span>
          <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold text-white ${tempConfig.bg}`}>
            {tempConfig.label}
          </span>
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && leadScore && (
        <div className="px-3 pb-3 space-y-2">
          {/* Score bar */}
          <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${tempConfig.bg}`}
              style={{ width: `${score}%` }}
            />
          </div>

          {/* Buying stage */}
          {leadScore.buying_stage && (
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              <Target className="w-3 h-3" />
              Estágio: <span className="font-medium text-slate-700 dark:text-slate-300">{buyingStagePt[leadScore.buying_stage] ?? leadScore.buying_stage.replace('_', ' ')}</span>
            </div>
          )}

          {/* Score factors */}
          {leadScore.factors && Object.keys(leadScore.factors).length > 0 && (
            <div className="space-y-1">
              {Object.entries(leadScore.factors).map(([key, value]) => (
                <div key={key} className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500 capitalize">{key.replace(/_/g, ' ')}</span>
                  <span className={`font-medium ${value > 0 ? 'text-green-500' : value < 0 ? 'text-red-500' : 'text-slate-400'}`}>
                    {value > 0 ? '+' : ''}{value}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// LABELS SECTION
// =============================================================================

function LabelsSection({
  labels,
  conversationId,
  expanded,
  onToggle,
}: {
  labels: ConversationLabel[];
  conversationId: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const { data: allLabels } = useWhatsAppLabels();
  const assignLabel = useAssignLabel();
  const removeLabel = useRemoveLabel();

  const assignedLabelIds = new Set(labels.map((l) => l.label_id));
  const availableLabels = allLabels?.filter((l) => !assignedLabelIds.has(l.id)) ?? [];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Tag className="w-4 h-4 text-indigo-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Etiquetas</span>
        </div>
        <div className="flex items-center gap-1.5">
          {labels.length > 0 && (
            <span className="text-[10px] font-medium text-slate-500">{labels.length}</span>
          )}
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-2">
          {/* Assigned labels */}
          <div className="flex flex-wrap gap-1.5">
            {labels.map((cl) => (
              <span
                key={cl.id}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium text-white"
                style={{ backgroundColor: cl.label?.color || '#6366f1' }}
              >
                {cl.label?.name || 'Label'}
                <button
                  onClick={() => removeLabel.mutate({ conversationId, labelId: cl.label_id })}
                  className="hover:opacity-80 transition-opacity"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {/* Add button */}
            <button
              onClick={() => setShowAdd(!showAdd)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-medium bg-slate-100 dark:bg-white/10 text-slate-500 hover:bg-slate-200 dark:hover:bg-white/20 transition-colors"
            >
              <Plus className="w-3 h-3" />
              Adicionar
            </button>
          </div>

          {/* Add label dropdown */}
          {showAdd && availableLabels.length > 0 && (
            <div className="bg-slate-50 dark:bg-dark-bg rounded-lg p-2 space-y-1">
              {availableLabels.map((label) => (
                <button
                  key={label.id}
                  onClick={() => {
                    assignLabel.mutate({ conversationId, labelId: label.id });
                    setShowAdd(false);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-left hover:bg-white dark:hover:bg-white/5 transition-colors"
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: label.color }}
                  />
                  <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                    {label.name}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// MEMORY SECTION
// =============================================================================

const memoryIcons: Record<string, typeof Brain> = {
  family: Heart,
  preference: Star,
  budget: DollarSign,
  timeline: Calendar,
  objection: Shield,
  interest: Target,
  personal: User,
  fact: FileText,
  interaction: MessageSquare,
};

function MemorySection({
  memories,
  expanded,
  onToggle,
}: {
  memories: ChatMemory[];
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Brain className="w-4 h-4 text-pink-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Memória</span>
        </div>
        <div className="flex items-center gap-1.5">
          {memories.length > 0 && (
            <span className="text-[10px] font-medium text-slate-500">{memories.length} fatos</span>
          )}
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3">
          {memories.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic">
              A I.A. ainda não extraiu memórias desta conversa.
            </p>
          ) : (
            <div className="space-y-1.5">
              {memories.map((mem) => {
                const Icon = memoryIcons[mem.memory_type] || Brain;
                return (
                  <div key={mem.id} className="flex items-start gap-2 text-[11px]">
                    <Icon className="w-3 h-3 text-slate-400 mt-0.5 shrink-0" />
                    <div>
                      <span className="font-medium text-slate-700 dark:text-slate-300">
                        {formatMemoryKey(mem.key)}:
                      </span>{' '}
                      <span className="text-slate-500">{mem.value}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// FOLLOW-UPS SECTION
// =============================================================================

function FollowUpsSection({
  conversationId,
  followUps,
  monitorOnly,
  expanded,
  onToggle,
}: {
  conversationId: string;
  followUps: WhatsAppFollowUp[];
  monitorOnly: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const [isTriggering, setIsTriggering] = useState(false);
  const pending = followUps.filter((f) => f.status === 'pending');
  const sent = followUps.filter((f) => f.status === 'sent');

  const handleManualTrigger = async () => {
    try {
      setIsTriggering(true);
      const res = await fetch(`/api/whatsapp/conversations/${conversationId}/manual-followup`, { method: 'POST' });
      if (!res.ok) throw new Error('Falha ao disparar');
      alert('Follow-Up IA disparado com sucesso!');
    } catch (e) {
      alert('Erro ao forçar IA.');
    } finally {
      setIsTriggering(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-cyan-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Follow-ups</span>
        </div>
        <div className="flex items-center gap-1.5">
          {pending.length > 0 && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-cyan-500 text-white">
              {pending.length} pendente{pending.length > 1 ? 's' : ''}
            </span>
          )}
          {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
        </div>
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-2">
          {followUps.length === 0 ? (
            <p className="text-[11px] text-slate-400 italic">
              Nenhum follow-up agendado.
            </p>
          ) : (
            <>
              {pending.map((f) => (
                <div key={f.id} className="flex items-start gap-2 p-2 bg-cyan-500/5 rounded-lg border border-cyan-500/20">
                  <Clock className="w-3.5 h-3.5 text-cyan-500 mt-0.5 shrink-0" />
                  <div className="text-[11px]">
                    <div className="font-medium text-slate-700 dark:text-slate-300">
                      {formatDistanceToNow(new Date(f.trigger_at), { addSuffix: true, locale: ptBR })}
                    </div>
                    <div className="text-slate-500">
                      Intent: <span className="font-medium">{f.detected_intent?.replace(/_/g, ' ') || 'manual'}</span>
                    </div>
                    {f.original_customer_message && (
                      <div className="text-slate-400 mt-1 italic truncate">
                        &ldquo;{f.original_customer_message.slice(0, 60)}&rdquo;
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {sent.length > 0 && (
                <div className="text-[10px] text-slate-400">
                  {sent.length} follow-up{sent.length > 1 ? 's' : ''} já enviado{sent.length > 1 ? 's' : ''}
                </div>
              )}
            </>
          )}
          
          {monitorOnly ? (
            <div className="rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-[11px] leading-relaxed text-amber-600 dark:text-amber-300">
              Follow-ups estão desligados no modo auditoria para a I.A. não enviar mensagens ao aluno.
            </div>
          ) : (
            <button
              onClick={handleManualTrigger}
              disabled={isTriggering}
              className="w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-slate-100 dark:text-slate-900 text-white text-[11px] font-bold rounded-lg transition-colors disabled:opacity-50"
            >
              {isTriggering ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Zap className="w-3.5 h-3.5" />
              )}
              Forçar Follow-Up / Resposta da IA Agora
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// =============================================================================
// SUMMARY SECTION
// =============================================================================

function SummarySection({
  summary,
  expanded,
  onToggle,
}: {
  summary: NonNullable<ReturnType<typeof useConversationIntelligence>['data']>['summary'];
  expanded: boolean;
  onToggle: () => void;
}) {
  if (!summary) return null;

  return (
    <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-hidden">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between px-3 py-2.5 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors"
      >
        <div className="flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-emerald-500" />
          <span className="text-xs font-semibold text-slate-900 dark:text-white">Resumo</span>
        </div>
        {expanded ? <ChevronUp className="w-3 h-3 text-slate-400" /> : <ChevronDown className="w-3 h-3 text-slate-400" />}
      </button>

      {expanded && (
        <div className="px-3 pb-3 space-y-2">
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            {summary.summary}
          </p>

          {summary.key_points && summary.key_points.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-slate-500 uppercase">Pontos-chave</span>
              {summary.key_points.map((point, i) => (
                <div key={i} className="flex items-start gap-1.5 text-[11px] text-slate-500">
                  <span className="text-emerald-500 mt-0.5">&#x2022;</span>
                  {point}
                </div>
              ))}
            </div>
          )}

          {summary.next_actions && summary.next_actions.length > 0 && (
            <div className="space-y-1">
              <span className="text-[10px] font-medium text-slate-500 uppercase">Próximas ações</span>
              {summary.next_actions.map((action, i) => (
                <div key={i} className="flex items-start gap-1.5 text-[11px] text-slate-500">
                  <span className="text-cyan-500 mt-0.5">&#x2192;</span>
                  {action}
                </div>
              ))}
            </div>
          )}

          <div className="text-[10px] text-slate-400">
            {format(new Date(summary.created_at), "dd/MM 'às' HH:mm", { locale: ptBR })}
          </div>
        </div>
      )}
    </div>
  );
}
