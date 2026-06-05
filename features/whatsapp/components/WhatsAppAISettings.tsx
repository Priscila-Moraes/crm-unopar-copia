'use client';

import { useState, useEffect } from 'react';
import {
  useWhatsAppInstances,
  useWhatsAppAIConfig,
  useUpdateWhatsAppAIConfig,
  useUpdateWhatsAppInstance,
  useBackfillAudioTranscriptions,
  type AudioBackfillResult,
} from '@/lib/query/whatsapp';
import type { AgentTone, WhatsAppReplyMode, WhatsAppStageMoveMode } from '@/types/whatsapp';
import {
  Bot,
  FileAudio,
  Save,
  Loader2,
  Clock,
  MessageSquare,
  RefreshCw,
  UserPlus,
  Zap,
  Brain,
  ShieldCheck,
} from 'lucide-react';
import { useBranding } from '@/context/BrandingContext';
import { useOptionalToast } from '@/context/ToastContext';

export function WhatsAppAISettings() {
  const { branding } = useBranding();
  const { addToast } = useOptionalToast();
  const { data: instances } = useWhatsAppInstances();
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [audioBackfillResult, setAudioBackfillResult] = useState<AudioBackfillResult | null>(null);

  // Auto-select first instance
  useEffect(() => {
    if (instances && instances.length > 0 && !selectedInstanceId) {
      setSelectedInstanceId(instances[0].id);
    }
  }, [instances, selectedInstanceId]);

  const selectedInstance = instances?.find(i => i.id === selectedInstanceId);
  const { data: config, isLoading } = useWhatsAppAIConfig(selectedInstanceId ?? undefined);
  const updateConfig = useUpdateWhatsAppAIConfig();
  const updateInstance = useUpdateWhatsAppInstance();
  const audioBackfill = useBackfillAudioTranscriptions();

  const [form, setForm] = useState({
    agent_name: '',
    reply_mode: 'copilot' as WhatsAppReplyMode,
    stage_move_mode: 'auto_move' as WhatsAppStageMoveMode,
    stage_move_min_confidence: 0.60,
    agent_role: '',
    agent_tone: 'professional' as AgentTone,
    system_prompt: '',
    reply_delay_ms: 2000,
    max_messages_per_conversation: 50,
    auto_pause_on_human_reply: true,
    greeting_message: '',
    away_message: '',
    transfer_message: '',
    working_hours_start: '',
    working_hours_end: '',
    working_days: [1, 2, 3, 4, 5],
    outside_hours_message: '',
    auto_create_contact: true,
    auto_create_deal: false,
    // Intelligence features
    memory_enabled: true,
    follow_up_enabled: true,
    auto_label_enabled: true,
    lead_scoring_enabled: true,
    summary_enabled: true,
    smart_pause_enabled: true,
    monitor_only: false,
    follow_up_default_delay_minutes: 30,
    follow_up_max_per_conversation: 3,
    follow_up_sequence: [
      { delay_minutes: 30, label: 'Primeiro contato' },
      { delay_minutes: 60, label: 'Segundo contato' },
      { delay_minutes: 180, label: 'Terceiro contato' },
    ] as Array<{ delay_minutes: number; label: string }>,
  });

  // Sync form from config
  useEffect(() => {
    if (config) {
      setForm({
        agent_name: config.agent_name ?? '',
        reply_mode: config.reply_mode ?? ((config as any).monitor_only ? 'copilot' : 'auto_reply'),
        stage_move_mode: config.stage_move_mode ?? 'auto_move',
        stage_move_min_confidence: config.stage_move_min_confidence ?? 0.60,
        agent_role: config.agent_role ?? '',
        agent_tone: config.agent_tone ?? 'professional',
        system_prompt: config.system_prompt ?? '',
        reply_delay_ms: config.reply_delay_ms ?? 2000,
        max_messages_per_conversation: config.max_messages_per_conversation ?? 50,
        auto_pause_on_human_reply: config.auto_pause_on_human_reply ?? true,
        greeting_message: config.greeting_message ?? '',
        away_message: config.away_message ?? '',
        transfer_message: config.transfer_message ?? '',
        working_hours_start: config.working_hours_start ?? '',
        working_hours_end: config.working_hours_end ?? '',
        working_days: config.working_days ?? [1, 2, 3, 4, 5],
        outside_hours_message: config.outside_hours_message ?? '',
        auto_create_contact: config.auto_create_contact ?? true,
        auto_create_deal: config.auto_create_deal ?? false,
        // Intelligence features
        memory_enabled: config.memory_enabled ?? true,
        follow_up_enabled: config.follow_up_enabled ?? true,
        auto_label_enabled: config.auto_label_enabled ?? true,
        lead_scoring_enabled: config.lead_scoring_enabled ?? true,
        summary_enabled: config.summary_enabled ?? true,
        smart_pause_enabled: config.smart_pause_enabled ?? true,
        monitor_only: (config.reply_mode ?? (config as any).monitor_only) === 'copilot' || (config as any).monitor_only === true,
        follow_up_default_delay_minutes: config.follow_up_default_delay_minutes ?? 30,
        follow_up_max_per_conversation: config.follow_up_max_per_conversation ?? 3,
        follow_up_sequence: (config.follow_up_sequence as Array<{ delay_minutes: number; label: string }>) ?? [
          { delay_minutes: 30, label: 'Primeiro contato' },
          { delay_minutes: 60, label: 'Segundo contato' },
          { delay_minutes: 180, label: 'Terceiro contato' },
        ],
      });
    }
  }, [config]);

  const handleSave = () => {
    if (!selectedInstanceId) return;
    updateConfig.mutate({
      instanceId: selectedInstanceId,
      ...form,
      monitor_only: form.reply_mode === 'copilot',
      follow_up_enabled: form.reply_mode === 'auto_reply' ? form.follow_up_enabled : false,
      working_hours_start: form.working_hours_start || null,
      working_hours_end: form.working_hours_end || null,
    });
  };

  const toggleAI = () => {
    if (!selectedInstance) return;
    updateInstance.mutate({
      id: selectedInstance.id,
      ai_enabled: !selectedInstance.ai_enabled,
    });
  };

  const handleAudioBackfill = () => {
    if (!selectedInstanceId) return;
    setAudioBackfillResult(null);
    audioBackfill.mutate(
      { instanceId: selectedInstanceId, days: 7, limit: 5 },
      {
        onSuccess: (result) => {
          setAudioBackfillResult(result);
          addToast(
            `Áudios processados: ${result.processed}. Transcritos: ${result.transcribed}.`,
            result.failed > 0 || result.stoppedEarly ? 'warning' : 'success',
          );
        },
        onError: (error) => {
          addToast(error instanceof Error ? error.message : 'Erro ao transcrever áudios.', 'error');
        },
      },
    );
  };

  if (!instances || instances.length === 0) {
    return (
      <div className="text-center py-12">
        <Bot className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-4" />
        <p className="text-slate-500">Configure uma instância WhatsApp primeiro.</p>
      </div>
    );
  }

  const toneOptions: { value: AgentTone; label: string }[] = [
    { value: 'professional', label: 'Profissional' },
    { value: 'friendly', label: 'Amigável' },
    { value: 'casual', label: 'Casual' },
    { value: 'formal', label: 'Formal' },
  ];

  const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const audioFailureSummary = audioBackfillResult?.results.reduce<Record<string, number>>((acc, item) => {
    if (item.status === 'failed') {
      const reason = item.reason || 'unknown_error';
      acc[reason] = (acc[reason] || 0) + 1;
    }
    return acc;
  }, {});

  const formatAudioFailureReason = (reason: string) => {
    switch (reason) {
      case 'media_stream_unavailable':
      case 'evolution_media_download_failed':
        return 'mídia antiga/indisponível na Evolution';
      case 'evolution_unauthorized':
        return 'token da Evolution não autorizado';
      case 'missing_evolution_message_id':
        return 'mensagem sem ID da Evolution';
      case 'missing_media_base64':
        return 'Evolution não retornou o áudio em base64';
      case 'openai_transcription_failed':
        return 'OpenAI não conseguiu transcrever';
      case 'previous_failure':
        return 'falha anterior já registrada';
      default:
        return reason;
    }
  };

  const isAuditMode = form.reply_mode === 'copilot' || form.monitor_only;
  const isAutoReplyMode = form.reply_mode === 'auto_reply';
  const stageMoveMinConfidencePercent = Math.round(form.stage_move_min_confidence * 100);

  return (
    <div className="space-y-6">
      {/* Instance selector */}
      {instances.length > 1 && (
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
            Instância
          </label>
          <select
            value={selectedInstanceId ?? ''}
            onChange={(e) => setSelectedInstanceId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
          >
            {instances.map((inst) => (
              <option key={inst.id} value={inst.id}>
                {inst.name} {inst.phone ? `(${inst.phone})` : ''}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* AI Toggle */}
      <div className="flex items-center justify-between p-4 bg-violet-500/5 border border-violet-500/20 rounded-2xl">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-xl bg-violet-500/10">
            <Bot className="w-5 h-5 text-violet-500" />
          </div>
          <div>
            <h4 className="font-medium text-slate-900 dark:text-white">
              {isAuditMode ? 'I.A. de auditoria ativa' : 'Processamento da I.A.'}
            </h4>
            <p className="text-xs text-slate-500">
              Liga a análise das conversas. No modo auditoria, a I.A. analisa e organiza sem responder alunos.
            </p>
          </div>
        </div>
        <button
          onClick={toggleAI}
          className={`relative w-12 h-7 rounded-full transition-colors ${
            selectedInstance?.ai_enabled ? 'bg-violet-500' : 'bg-slate-300 dark:bg-white/20'
          }`}
        >
          <div
            className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow-sm transition-transform ${
              selectedInstance?.ai_enabled ? 'translate-x-5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      <div className={`rounded-2xl border p-4 ${
        isAuditMode
          ? 'border-amber-500/25 bg-amber-500/10'
          : isAutoReplyMode
            ? 'border-emerald-500/25 bg-emerald-500/10'
            : 'border-slate-300/40 bg-slate-100/60 dark:border-white/10 dark:bg-white/5'
      }`}>
        <div className="flex items-start gap-3">
          <div className={`rounded-xl p-2 ${
            isAuditMode
              ? 'bg-amber-500/15 text-amber-500'
              : isAutoReplyMode
                ? 'bg-emerald-500/15 text-emerald-500'
                : 'bg-slate-500/10 text-slate-400'
          }`}>
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h4 className="font-semibold text-slate-900 dark:text-white">
              {isAuditMode
                ? 'Modo auditoria: a I.A. não envia mensagens'
                : isAutoReplyMode
                  ? 'Modo atendimento automático: a I.A. pode responder alunos'
                  : 'I.A. desligada para esta instância'}
            </h4>
            <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              {isAuditMode
                ? 'Neste modo, a I.A. lê conversas e áudios, cria memória, pontua leads, classifica etiquetas e move ou sugere cards no Kanban. Ela não manda saudação, follow-up ou resposta automática ao aluno.'
                : isAutoReplyMode
                  ? 'Use este modo apenas quando o atendimento automático estiver aprovado e treinado para o cliente.'
                  : 'As conversas não serão analisadas nem respondidas pela I.A. enquanto o modo estiver desligado.'}
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-cyan-500/10 p-2">
              <FileAudio className="h-5 w-5 text-cyan-500" />
            </div>
            <div>
              <h4 className="font-medium text-slate-900 dark:text-white">Transcrição de áudios pendentes</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-500">
                Processa até 5 áudios recentes desta instância para a I.A. analisar falas de alunos e vendedores.
                O histórico antigo importado fica fora para evitar mídia indisponível da Evolution.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleAudioBackfill}
            disabled={!selectedInstanceId || audioBackfill.isPending}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-cyan-600/20 transition-colors hover:bg-cyan-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {audioBackfill.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Transcrever pendentes
          </button>
        </div>
        {audioBackfillResult && (
          <div className="mt-3 rounded-xl border border-cyan-500/20 bg-white/60 px-3 py-2 text-xs text-slate-600 dark:bg-black/20 dark:text-slate-300">
            Escaneados: {audioBackfillResult.scanned} · Processados: {audioBackfillResult.processed} ·
            {' '}Transcritos: {audioBackfillResult.transcribed} · Falhas: {audioBackfillResult.failed} · Ignorados: {audioBackfillResult.skipped}
            {audioBackfillResult.pending !== undefined ? <> · Encontrados no lote: {audioBackfillResult.pending}</> : null}
            {audioBackfillResult.remainingPending !== undefined ? <> · Restantes para tentar: {audioBackfillResult.remainingPending}</> : null}
            {audioFailureSummary && Object.keys(audioFailureSummary).length > 0 ? (
              <span className="mt-1 block text-amber-600 dark:text-amber-300">
                Falhas: {Object.entries(audioFailureSummary)
                  .map(([reason, count]) => `${formatAudioFailureReason(reason)} (${count})`)
                  .join(', ')}.
              </span>
            ) : null}
            {audioBackfillResult.stoppedEarly ? (
              <span className="mt-1 block text-amber-600 dark:text-amber-300">
                A rotina pausou antes do limite da Vercel. Clique novamente para continuar.
              </span>
            ) : null}
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="w-6 h-6 text-primary-500 animate-spin" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Agent Persona */}
          <section className="space-y-4">
            <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <Bot className="w-4 h-4" />
              Persona do Agente
            </h4>
            <div className="grid items-start gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Nome</label>
                <input
                  type="text"
                  value={form.agent_name}
                  onChange={(e) => setForm({ ...form, agent_name: e.target.value })}
                  placeholder={branding.assistantName || 'Assistente do seu CRM'}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Papel</label>
                <textarea
                  rows={2}
                  value={form.agent_role}
                  onChange={(e) => setForm({ ...form, agent_role: e.target.value })}
                  placeholder={isAuditMode ? 'Auditor silencioso de conversas e movimentação do Kanban' : 'Atendente virtual'}
                  className="min-h-[42px] w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900 dark:border-white/10 dark:bg-dark-bg dark:text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Tom</label>
              <div className="flex gap-2 flex-wrap">
                {toneOptions.map((t) => (
                  <button
                    key={t.value}
                    onClick={() => setForm({ ...form, agent_tone: t.value })}
                    className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                      form.agent_tone === t.value
                        ? 'bg-violet-500 text-white'
                        : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400 hover:bg-slate-200'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Prompt do sistema (instruções para a I.A.)
              </label>
              <textarea
                rows={5}
                value={form.system_prompt}
                onChange={(e) => setForm({ ...form, system_prompt: e.target.value })}
                placeholder="Você é um assistente virtual de atendimento..."
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm resize-y"
              />
            </div>
          </section>

          {isAutoReplyMode ? (
            <>
              {/* Messages */}
              <section className="space-y-4 rounded-2xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                  <MessageSquare className="w-4 h-4" />
                  Atendimento automático
                </h4>
                <p className="text-xs text-slate-500">
                  Estas mensagens só são usadas quando a I.A. está autorizada a responder pelo WhatsApp.
                </p>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Saudação (primeira mensagem)
                  </label>
                  <textarea
                    rows={2}
                    value={form.greeting_message}
                    onChange={(e) => setForm({ ...form, greeting_message: e.target.value })}
                    placeholder={`Olá! Bem-vindo à ${branding.brandName}. Como posso ajudar?`}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Mensagem de transferência (quando I.A. pausa)
                  </label>
                  <input
                    type="text"
                    value={form.transfer_message}
                    onChange={(e) => setForm({ ...form, transfer_message: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </section>

              {/* Working Hours */}
              <section className="space-y-4">
                <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                  <Clock className="w-4 h-4" />
                  Horário de atendimento automático
                </h4>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Início</label>
                    <input
                      type="time"
                      value={form.working_hours_start}
                      onChange={(e) => setForm({ ...form, working_hours_start: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Fim</label>
                    <input
                      type="time"
                      value={form.working_hours_end}
                      onChange={(e) => setForm({ ...form, working_hours_end: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Dias</label>
                  <div className="flex gap-2">
                    {dayLabels.map((d, i) => (
                      <button
                        key={i}
                        onClick={() => {
                          const days = form.working_days.includes(i)
                            ? form.working_days.filter((x) => x !== i)
                            : [...form.working_days, i].sort();
                          setForm({ ...form, working_days: days });
                        }}
                        className={`w-10 h-10 rounded-lg text-xs font-medium transition-colors ${
                          form.working_days.includes(i)
                            ? 'bg-primary-500 text-white'
                            : 'bg-slate-100 dark:bg-white/5 text-slate-500'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Mensagem fora do horário
                  </label>
                  <input
                    type="text"
                    value={form.outside_hours_message}
                    onChange={(e) => setForm({ ...form, outside_hours_message: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </section>

              {/* Behavior */}
              <section className="space-y-4">
                <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                  <Zap className="w-4 h-4" />
                  Comportamento de resposta
                </h4>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.auto_pause_on_human_reply}
                    onChange={(e) => setForm({ ...form, auto_pause_on_human_reply: e.target.checked })}
                    className="w-4 h-4 rounded text-primary-500"
                  />
                  <span className="text-sm text-slate-700 dark:text-slate-300">
                    Pausar I.A. automaticamente quando um humano responder
                  </span>
                </label>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Delay de resposta (ms)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={30000}
                      value={form.reply_delay_ms}
                      onChange={(e) => setForm({ ...form, reply_delay_ms: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Limite de msgs por conversa
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={form.max_messages_per_conversation ?? ''}
                      onChange={(e) => setForm({ ...form, max_messages_per_conversation: Number(e.target.value) || 50 })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                    />
                  </div>
                </div>
              </section>
            </>
          ) : (
            <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/10 dark:bg-white/[0.03]">
              <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
                <MessageSquare className="w-4 h-4" />
                Atendimento automático desativado neste modo
              </h4>
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                Saudação, horário de atendimento, delay de resposta, limite de mensagens e mensagens de transferência ficam guardados para uma fase futura. No modo auditoria, a I.A. apenas analisa, resume, classifica e movimenta o Kanban.
              </p>
            </section>
          )}

          {/* CRM Integration */}
          <section className="space-y-4">
            <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <UserPlus className="w-4 h-4" />
              Integração CRM
            </h4>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_create_contact}
                onChange={(e) => setForm({ ...form, auto_create_contact: e.target.checked })}
                className="w-4 h-4 rounded text-primary-500"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Criar contato automaticamente no CRM
              </span>
            </label>
            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_create_deal}
                onChange={(e) => setForm({ ...form, auto_create_deal: e.target.checked })}
                className="w-4 h-4 rounded text-primary-500"
              />
              <span className="text-sm text-slate-700 dark:text-slate-300">
                Criar negócio automaticamente para novos contatos
              </span>
            </label>
          </section>

          {/* Intelligence Features */}
          <section className="space-y-4">
            <h4 className="flex items-center gap-2 font-medium text-slate-900 dark:text-white">
              <Brain className="w-4 h-4" />
              Modo da I.A. e inteligência operacional
            </h4>
            <p className="text-xs text-slate-500 -mt-2">
              Defina se a I.A. apenas audita a operação ou se pode responder pelo WhatsApp.
            </p>

            <div className="grid gap-2 md:grid-cols-3">
              {[
                {
                  value: 'copilot' as WhatsAppReplyMode,
                  title: 'Auditoria / copiloto',
                  description: 'Analisa e move cards, sem responder alunos.',
                },
                {
                  value: 'auto_reply' as WhatsAppReplyMode,
                  title: 'Resposta automática',
                  description: 'Modo futuro para responder pelo WhatsApp.',
                },
                {
                  value: 'disabled' as WhatsAppReplyMode,
                  title: 'Desligada',
                  description: 'Não analisa nem responde conversas.',
                },
              ].map((mode) => (
                <button
                  key={mode.value}
                  type="button"
                  onClick={() => setForm({
                    ...form,
                    reply_mode: mode.value,
                    monitor_only: mode.value === 'copilot',
                    follow_up_enabled: mode.value === 'auto_reply' ? form.follow_up_enabled : false,
                  })}
                  className={`rounded-2xl border p-3 text-left transition-colors ${
                    form.reply_mode === mode.value
                      ? 'border-cyan-400 bg-cyan-500/10'
                      : 'border-slate-200 bg-white/40 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-900 dark:text-white">{mode.title}</div>
                  <p className="mt-1 text-xs text-slate-500">{mode.description}</p>
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-white/10 dark:bg-black/20">
              <div className="mb-3 text-sm font-bold text-slate-900 dark:text-white">Movimentação no pipeline</div>
              <div className="grid gap-2 md:grid-cols-2">
                {[
                  { value: 'auto_move' as WhatsAppStageMoveMode, label: 'Mover com confiança configurada' },
                  { value: 'suggest_only' as WhatsAppStageMoveMode, label: 'Somente sugerir' },
                ].map((mode) => (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() => setForm({ ...form, stage_move_mode: mode.value })}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                      form.stage_move_mode === mode.value
                        ? 'border-violet-400 bg-violet-500/10 text-violet-600 dark:text-violet-300'
                        : 'border-slate-200 text-slate-600 hover:bg-white dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/5'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              {form.stage_move_mode === 'auto_move' && (
                <div className="mt-3">
                  <label className="block text-xs font-semibold uppercase text-slate-500">
                    Confiança mínima para mover stage
                  </label>
                  <input
                    type="number"
                    min={0.40}
                    max={0.95}
                    step={0.05}
                    value={form.stage_move_min_confidence}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setForm({
                        ...form,
                        stage_move_min_confidence: Number.isNaN(value) ? 0.60 : Math.max(0.40, Math.min(0.95, value)),
                      });
                    }}
                    className="mt-1 w-32 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-dark-bg dark:text-white"
                  />
                  <p className="mt-2 text-xs leading-relaxed text-slate-500">
                    A IA precisa ter pelo menos {stageMoveMinConfidencePercent}% de certeza para mover o lead automaticamente de stage. Valores muito altos travam o funil; muito baixos movem rápido demais.
                  </p>
                </div>
              )}
            </div>
            {!selectedInstance?.ai_enabled && isAuditMode && (
              <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                Ative também o processamento da I.A. acima para a auditoria rodar quando chegarem mensagens.
              </div>
            )}

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.memory_enabled}
                onChange={(e) => setForm({ ...form, memory_enabled: e.target.checked })}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Memória de chat</span>
                <p className="text-xs text-slate-500">A I.A. lembra nomes, preferências, objeções e detalhes de cada contato</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.follow_up_enabled}
                onChange={(e) => setForm({ ...form, follow_up_enabled: e.target.checked })}
                disabled={form.reply_mode !== 'auto_reply'}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Follow-ups inteligentes</span>
                <p className="text-xs text-slate-500">
                  Disponível apenas em resposta automática. No modo auditoria, a I.A. não envia mensagens ao aluno.
                </p>
              </div>
            </label>

            {form.follow_up_enabled && (
              <div className="ml-7 space-y-3">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
                  Sequência de follow-ups
                </label>
                <div className="space-y-2">
                  {(form.follow_up_sequence || []).map((step, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="text-xs text-slate-500 w-5">{idx + 1}.</span>
                      <input
                        type="text"
                        value={step.label}
                        onChange={(e) => {
                          const seq = [...(form.follow_up_sequence || [])];
                          seq[idx] = { ...seq[idx], label: e.target.value };
                          setForm({ ...form, follow_up_sequence: seq });
                        }}
                        placeholder="Nome da etapa"
                        className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                      />
                      <input
                        type="number"
                        min={5}
                        max={1440}
                        value={step.delay_minutes}
                        onChange={(e) => {
                          const seq = [...(form.follow_up_sequence || [])];
                          seq[idx] = { ...seq[idx], delay_minutes: Number(e.target.value) || 30 };
                          setForm({ ...form, follow_up_sequence: seq });
                        }}
                        className="w-20 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                      />
                      <span className="text-xs text-slate-500">min</span>
                      {(form.follow_up_sequence || []).length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            const seq = (form.follow_up_sequence || []).filter((_, i) => i !== idx);
                            setForm({ ...form, follow_up_sequence: seq });
                          }}
                          className="text-red-400 hover:text-red-600 text-xs px-1"
                        >
                          ✕
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {(form.follow_up_sequence || []).length < 5 && (
                  <button
                    type="button"
                    onClick={() => {
                      const seq = [...(form.follow_up_sequence || [])];
                      seq.push({ delay_minutes: 60, label: `Etapa ${seq.length + 1}` });
                      setForm({ ...form, follow_up_sequence: seq });
                    }}
                    className="text-xs text-violet-500 hover:text-violet-400 font-medium"
                  >
                    + Adicionar etapa
                  </button>
                )}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Máx. follow-ups/conversa
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.follow_up_max_per_conversation}
                    onChange={(e) => setForm({ ...form, follow_up_max_per_conversation: Number(e.target.value) || 3 })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-dark-bg text-slate-900 dark:text-white text-sm"
                  />
                </div>
              </div>
            )}

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.auto_label_enabled}
                onChange={(e) => setForm({ ...form, auto_label_enabled: e.target.checked })}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Etiquetas automáticas</span>
                <p className="text-xs text-slate-500">Classifica conversas automaticamente (Quente, Frio, Objeção, etc.)</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.lead_scoring_enabled}
                onChange={(e) => setForm({ ...form, lead_scoring_enabled: e.target.checked })}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Lead scoring</span>
                <p className="text-xs text-slate-500">Pontua leads de 0-100 baseado em sinais de compra e engajamento</p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.smart_pause_enabled}
                onChange={(e) => setForm({ ...form, smart_pause_enabled: e.target.checked })}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">
                  Detectar pedido de humano / insatisfação
                </span>
                <p className="text-xs text-slate-500">
                  Marca quando o aluno pede atendimento humano ou demonstra insatisfação.
                </p>
              </div>
            </label>

            <label className="flex items-center gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={form.summary_enabled}
                onChange={(e) => setForm({ ...form, summary_enabled: e.target.checked })}
                className="w-4 h-4 rounded text-violet-500"
              />
              <div>
                <span className="text-sm text-slate-700 dark:text-slate-300 font-medium">Resumo de conversas</span>
                <p className="text-xs text-slate-500">Gera resumos automáticos com pontos-chave e próximas ações</p>
              </div>
            </label>
          </section>

          {/* Save */}
          <div className="flex justify-end pt-2">
            <button
              onClick={handleSave}
              disabled={updateConfig.isPending}
              className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary-500 text-white font-medium hover:bg-primary-600 transition-colors disabled:opacity-50"
            >
              {updateConfig.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Salvar configurações
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
