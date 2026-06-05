'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { AuditReportCard } from '@/components/audits/AuditReportCard';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AlertTriangle, BarChart3, CheckCircle2, History, Loader2, MapPin, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

type InstanceHealthRow = {
  id: string;
  name: string;
  status: 'connected' | 'disconnected';
  conversas: number;
  mensagens: number;
  contatosCriados: number;
  ultimaMensagem: string | null;
  ultimaAuditoria: {
    score: number | null;
    data: string | null;
  } | null;
};

const INACTIVE_THRESHOLD_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias
const LOW_CAPTURE_MIN_CONVERSATIONS = 10;
const ALERT_BADGE_BASE = 'inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold leading-none';

function formatPoloName(name?: string | null) {
  return (name || '').replace(/\s*-\s*WhatsApp\s*$/i, '').trim();
}

function auditTone(score?: number | null) {
  if (score === undefined || score === null) return 'border-white/10 bg-white/[0.04] text-slate-300';
  if (score >= 85) return 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300';
  if (score >= 70) return 'border-cyan-400/25 bg-cyan-500/10 text-cyan-300';
  if (score >= 40) return 'border-amber-400/25 bg-amber-500/10 text-amber-300';
  return 'border-red-400/25 bg-red-500/10 text-red-300';
}

function auditStatus(score?: number | null) {
  if (score === undefined || score === null) return 'Sem auditoria';
  if (score >= 85) return 'Saudável';
  if (score >= 70) return 'Regular';
  if (score >= 40) return 'Atenção';
  return 'Auditoria crítica';
}

function formatAuditDate(value?: string | null) {
  if (!value) return 'Sem data';
  return new Date(value).toLocaleDateString('pt-BR');
}

function formatDateTime(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function statusLabel(status: InstanceHealthRow['status']) {
  return status === 'connected' ? 'Conectado' : 'Desconectado';
}

function statusBadgeTone(status: InstanceHealthRow['status']) {
  return status === 'connected'
    ? 'border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
    : 'border-red-400/25 bg-red-500/10 text-red-300';
}

function scoreDelta(current: number, previous?: number | null) {
  if (previous === undefined || previous === null) return null;
  return current - previous;
}

export default function AuditsPage() {
  const { organizationId } = useAuth();
  const queryClient = useQueryClient();
  const [selectedInstance, setSelectedInstance] = useState<string | null>(null);
  const [selectedHistoricalAuditId, setSelectedHistoricalAuditId] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditSuccess, setAuditSuccess] = useState<string | null>(null);

  // 1. Buscar os polos conectados como instâncias de WhatsApp.
  const { data: instances, isLoading: loadingInstances } = useQuery({
    queryKey: ['whatsapp_instances', organizationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('whatsapp_instances')
        .select('*')
        .eq('organization_id', organizationId)
        .order('name');
      if (error) throw error;
      return data;
    },
    enabled: !!organizationId,
  });

  // 2. Buscar as auditorias mais recentes de cada polo
  const { data: audits, isLoading: loadingAudits } = useQuery({
    queryKey: ['pole_audits', organizationId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('whatsapp_pole_audits')
        .select('*')
        .eq('organization_id', organizationId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!organizationId,
  });

  const { data: instanceHealth, isLoading: loadingHealth, error: healthError } = useQuery({
    queryKey: ['whatsapp_instance_health', organizationId],
    queryFn: async () => {
      const res = await fetch('/api/whatsapp/instances/health', { cache: 'no-store' });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(payload?.error || 'Erro ao carregar saúde dos polos');
      }
      return (payload?.data ?? []) as InstanceHealthRow[];
    },
    enabled: !!organizationId,
  });

  // 3. Mutação para disparar nova auditoria via IA
  const auditMutation = useMutation({
    mutationFn: async (instanceId: string) => {
      setAuditError(null);
      setAuditSuccess(null);
      const res = await fetch('/api/admin/audit/process-pole', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) {
        const message = payload?.error?.message || payload?.error || 'Erro ao processar auditoria';
        throw new Error(message);
      }
      return payload;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pole_audits'] });
      queryClient.invalidateQueries({ queryKey: ['whatsapp_instance_health'] });
      setAuditSuccess('Auditoria concluída. O diagnóstico abaixo foi atualizado com as conversas mais recentes.');
    },
    onError: (error) => {
      setAuditError(error instanceof Error ? error.message : 'Erro ao processar auditoria');
    },
  });

  useEffect(() => {
    if (selectedInstance || !instances || instances.length === 0) return;
    const preferred = instances.find((instance) => instance.status === 'connected') || instances[0];
    setSelectedInstance(preferred.id);
  }, [instances, selectedInstance]);

  useEffect(() => {
    setSelectedHistoricalAuditId(null);
  }, [selectedInstance]);

  if (loadingInstances || loadingAudits) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] space-y-4">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <p className="text-slate-500">Carregando dados da auditoria...</p>
      </div>
    );
  }

  const configuredPoles = instances?.length || 0;
  const connectedPoles = instances?.filter((instance) => instance.status === 'connected').length || 0;

  const latestAuditByInstance = new Map<string, any>();
  audits?.forEach((audit) => {
    if (!latestAuditByInstance.has(audit.instance_id)) {
      latestAuditByInstance.set(audit.instance_id, audit);
    }
  });

  // Estatísticas rápidas: conta somente a auditoria mais recente de cada polo.
  const latestAudits = Array.from(latestAuditByInstance.values());
  const criticalPoles = latestAudits.filter(a => a.quality_score < 40).length;
  const healthyPoles = latestAudits.filter(a => a.quality_score >= 85).length;
  const selectedAudits = audits?.filter(a => a.instance_id === selectedInstance) || [];
  const latestSelectedAudit = selectedAudits[0] || null;
  const previousSelectedAudit = selectedAudits[1] || null;
  const previousAudits = selectedAudits.slice(1, 5);
  const selectedPolo = instances?.find(i => i.id === selectedInstance);
  const selectedHistoricalAudit = selectedHistoricalAuditId
    ? selectedAudits.find((audit) => audit.id === selectedHistoricalAuditId) || null
    : null;
  const selectedHistoricalAuditIndex = selectedHistoricalAuditId
    ? selectedAudits.findIndex((audit) => audit.id === selectedHistoricalAuditId)
    : -1;
  const selectedHistoricalPreviousAudit =
    selectedHistoricalAuditIndex >= 0 ? selectedAudits[selectedHistoricalAuditIndex + 1] || null : null;
  const healthRows = instanceHealth || [];

  return (
    <div className="min-h-screen max-w-7xl mx-auto space-y-6 px-4 py-6 sm:px-6">
      {/* Header com KPIs */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-cyan-300">
            Gestão de atendimento
          </p>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-white">Auditoria de Polos</h1>
          <p className="mt-1 text-sm text-slate-400">
            {configuredPoles > 0
              ? `Monitoramento inteligente de matrícula (${connectedPoles} ${connectedPoles === 1 ? 'polo conectado' : 'polos conectados'} de ${configuredPoles} ${configuredPoles === 1 ? 'instância' : 'instâncias'})`
              : 'Conecte os WhatsApps dos polos para iniciar o monitoramento inteligente de matrícula.'}
          </p>
        </div>
        <div className="flex gap-3">
          <Card className="bg-red-500/10 border-red-500/20 flex items-center px-4 py-2 shadow-none">
            <AlertTriangle className="text-red-500 mr-3" size={20} />
            <div>
              <p className="text-[10px] uppercase font-bold text-red-500/80 tracking-wider">Críticos</p>
              <p className="text-2xl font-bold text-red-500 leading-none">{criticalPoles}</p>
            </div>
          </Card>
          <Card className="bg-green-500/10 border-green-500/20 flex items-center px-4 py-2 shadow-none">
            <BarChart3 className="text-green-500 mr-3" size={20} />
            <div>
              <p className="text-[10px] uppercase font-bold text-green-500/80 tracking-wider">Saudáveis</p>
              <p className="text-2xl font-bold text-green-500 leading-none">{healthyPoles}</p>
              <p className="text-[9px] text-green-500/50 mt-0.5">nota ≥ 85</p>
            </div>
          </Card>
        </div>
      </header>

      <Card className="overflow-hidden border-white/10 bg-slate-950/70 shadow-2xl shadow-black/20">
        <CardHeader className="border-b border-white/10 pb-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base text-white">Saúde dos polos</CardTitle>
              <p className="mt-1 text-xs text-slate-400">
                Resumo operacional de conversas, mensagens, contatos criados e última auditoria por WhatsApp.
              </p>
            </div>
            <Badge variant="outline" className="w-fit border-cyan-400/25 bg-cyan-500/10 text-cyan-200">
              {healthRows.length} {healthRows.length === 1 ? 'polo' : 'polos'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loadingHealth ? (
            <div className="flex items-center gap-3 p-5 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
              Carregando saúde dos polos...
            </div>
          ) : healthError ? (
            <div className="p-5 text-sm text-red-200">
              {healthError instanceof Error ? healthError.message : 'Erro ao carregar saúde dos polos.'}
            </div>
          ) : healthRows.length === 0 ? (
            <div className="p-5 text-sm text-slate-400">
              Nenhuma instância de WhatsApp cadastrada para resumir ainda.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1040px] text-left text-sm">
                <thead className="border-b border-white/10 bg-white/[0.03] text-[11px] uppercase tracking-[0.16em] text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Polo</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 text-right font-semibold">Conversas</th>
                    <th className="px-4 py-3 text-right font-semibold">Mensagens</th>
                    <th className="px-4 py-3 text-right font-semibold">Contatos criados</th>
                    <th className="px-4 py-3 font-semibold">Última mensagem</th>
                    <th className="px-4 py-3 font-semibold">Última auditoria</th>
                    <th className="px-4 py-3 font-semibold">Alertas</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {healthRows.map((row) => {
                    const lastMsgTs = row.ultimaMensagem ? Date.parse(row.ultimaMensagem) : null;
                    const isInactive = !lastMsgTs || Date.now() - lastMsgTs > INACTIVE_THRESHOLD_MS;
                    const hasNoAudit = !row.ultimaAuditoria;
                    const isLowCapture = row.contatosCriados === 0 && row.conversas >= LOW_CAPTURE_MIN_CONVERSATIONS;
                    const isDisconnected = row.status === 'disconnected';
                    const hasAuditConcern = row.ultimaAuditoria?.score !== undefined
                      && row.ultimaAuditoria?.score !== null
                      && row.ultimaAuditoria.score < 85;
                    const hasAlerts = isDisconnected || isInactive || hasNoAudit || isLowCapture || hasAuditConcern;

                    return (
                      <tr
                        key={row.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => setSelectedInstance(row.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedInstance(row.id);
                          }
                        }}
                        className={`cursor-pointer text-slate-300 transition-colors outline-none ${
                          selectedInstance === row.id
                            ? 'bg-cyan-500/10 ring-1 ring-inset ring-cyan-400/30'
                            : 'hover:bg-white/[0.04]'
                        }`}
                      >
                        <td className="px-4 py-3 font-semibold text-white">{formatPoloName(row.name)}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeTone(row.status)}`}>
                            {statusLabel(row.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-200">{row.conversas}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-200">{row.mensagens}</td>
                        <td className="px-4 py-3 text-right font-mono text-slate-200">{row.contatosCriados}</td>
                        <td className="px-4 py-3 text-slate-400">{formatDateTime(row.ultimaMensagem)}</td>
                        <td className="px-4 py-3 text-slate-400">
                          {row.ultimaAuditoria
                            ? `${row.ultimaAuditoria.score ?? '—'}/100 · ${formatAuditDate(row.ultimaAuditoria.data)}`
                            : '—'}
                        </td>
                        <td className="px-4 py-3">
                          {hasAlerts ? (
                            <div className="flex flex-wrap gap-1.5">
                              {isDisconnected && (
                                <span className={`${ALERT_BADGE_BASE} border-red-400/25 bg-red-500/10 text-red-300`}>
                                  Desconectado
                                </span>
                              )}
                              {isInactive && (
                                <span className={`${ALERT_BADGE_BASE} border-amber-400/25 bg-amber-500/10 text-amber-300`}>
                                  Sem atividade recente
                                </span>
                              )}
                              {hasNoAudit && (
                                <span className={`${ALERT_BADGE_BASE} border-amber-400/25 bg-amber-500/10 text-amber-300`}>
                                  Sem auditoria
                                </span>
                              )}
                              {isLowCapture && (
                                <span className={`${ALERT_BADGE_BASE} border-orange-400/25 bg-orange-500/10 text-orange-300`}>
                                  Baixa captação
                                </span>
                              )}
                              {hasAuditConcern && (
                                <span className={`${ALERT_BADGE_BASE} ${auditTone(row.ultimaAuditoria?.score)}`}>
                                  {auditStatus(row.ultimaAuditoria?.score)}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        {/* Lista Lateral de Polos */}
        <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Card className="overflow-hidden border-white/10 bg-slate-950/70 shadow-2xl shadow-black/20">
            <CardHeader className="space-y-3 pb-3">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-500/10 text-cyan-200">
                  <MapPin size={17} />
                </span>
                <div className="min-w-0">
                  <CardTitle className="text-base leading-tight text-white">Polos</CardTitle>
                  <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                    Auditoria individual
                  </p>
                </div>
              </div>
              <p className="text-xs leading-relaxed text-slate-400">
                Selecione uma instância cadastrada ou gerencie as conexões dos WhatsApps dos polos.
              </p>
              <Button asChild variant="outline" size="sm" className="h-9 w-full border-cyan-400/25 bg-cyan-500/10 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/20">
                <Link href="/whatsapp">Gerenciar conexões</Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2 p-2">
              {configuredPoles === 0 && (
                <div className="rounded-lg border border-dashed border-white/10 p-4 text-sm text-slate-400">
                  Nenhum WhatsApp de polo conectado ainda. Quando você criar as próximas instâncias, elas aparecerão aqui para auditoria individual.
                </div>
              )}
              {configuredPoles > 0 && connectedPoles === 0 && (
                <div className="rounded-lg border border-amber-400/20 bg-amber-500/10 p-4 text-sm text-amber-100">
                  As instâncias já cadastradas aparecem abaixo, mas nenhuma está conectada no momento. Conecte o WhatsApp do polo para importar novas conversas e gerar auditorias atualizadas.
                </div>
              )}
              {instances?.map((polo) => {
                const lastAudit = latestAuditByInstance.get(polo.id);
                const isConnected = polo.status === 'connected';
                return (
                  <button
                    key={polo.id}
                    onClick={() => setSelectedInstance(polo.id)}
                    className={`w-full text-left p-3 rounded-lg border transition-all duration-200 flex justify-between items-center ${
                      selectedInstance === polo.id
                        ? 'border-cyan-400/60 bg-cyan-500/10 shadow-[0_0_18px_rgba(34,211,238,0.12)] ring-1 ring-cyan-400/30'
                        : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className={`h-2 w-2 rounded-full ${isConnected ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                        <p className="font-semibold text-sm text-white">{formatPoloName(polo.name)}</p>
                      </div>
                      <p className="mt-1 text-[10px] text-slate-400">
                        {polo.phone || 'Sem número'} · {isConnected ? 'conectado' : 'desconectado'}
                      </p>
                      {lastAudit && (
                        <p className="mt-1 text-[10px] text-slate-500">
                          Auditada em {formatAuditDate(lastAudit.audit_date)}
                        </p>
                      )}
                    </div>
                    {lastAudit && (
                      <Badge variant={lastAudit.quality_score < 40 ? 'destructive' : 'secondary'} className="font-bold tabular-nums">
                        {lastAudit.quality_score}
                      </Badge>
                    )}
                  </button>
                );
              })}
            </CardContent>
          </Card>
        </div>

        {/* Detalhe da Auditoria Selecionada */}
        <div className="space-y-5">
          {selectedInstance ? (
            <>
              <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-4 shadow-xl shadow-black/10 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold text-white">
                      {formatPoloName(selectedPolo?.name) || 'Polo selecionado'}
                    </p>
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${auditTone(latestSelectedAudit?.quality_score)}`}>
                      {auditStatus(latestSelectedAudit?.quality_score)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {latestSelectedAudit
                      ? `Última auditoria em ${formatAuditDate(latestSelectedAudit.audit_date)} · ${latestSelectedAudit.analyzed_messages_count || '-'} mensagens analisadas`
                      : 'Ainda sem auditoria para este polo'}
                  </p>
                </div>
                <Button 
                  onClick={() => auditMutation.mutate(selectedInstance)}
                  disabled={auditMutation.isPending}
                  className="gap-2"
                >
                  <RefreshCw className={auditMutation.isPending ? 'animate-spin' : ''} size={16} />
                  {auditMutation.isPending ? 'Analisando Conversas...' : 'Refazer Auditoria agora'}
                </Button>
              </div>

              {auditError && (
                <Card className="p-4 border-red-500/30 bg-red-500/10 text-sm text-red-200">
                  {auditError}
                </Card>
              )}

              {auditSuccess && (
                <Card className="flex items-center gap-3 p-4 border-emerald-500/25 bg-emerald-500/10 text-sm text-emerald-200">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {auditSuccess}
                </Card>
              )}
              
              {latestSelectedAudit && (
                <AuditReportCard
                  key={latestSelectedAudit.id}
                  audit={latestSelectedAudit}
                  poleName={formatPoloName(selectedPolo?.name)}
                  previousScore={previousSelectedAudit?.quality_score ?? null}
                />
              )}

              {previousAudits.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-slate-950/50 p-4">
                  <div className="flex items-center gap-2 text-sm font-semibold text-white">
                    <History className="h-4 w-4 text-cyan-300" />
                    Histórico recente
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    {previousAudits.map((audit, index) => {
                      const olderAudit = selectedAudits[index + 2];
                      const delta = scoreDelta(audit.quality_score, olderAudit?.quality_score);
                      return (
                        <button
                          key={audit.id}
                          type="button"
                          onClick={() => setSelectedHistoricalAuditId(audit.id)}
                          className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-left transition hover:border-cyan-400/40 hover:bg-cyan-500/10"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs text-slate-400">{formatAuditDate(audit.audit_date)}</p>
                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${auditTone(audit.quality_score)}`}>
                              {auditStatus(audit.quality_score)}
                            </span>
                          </div>
                          <p className="mt-2 text-lg font-bold text-white">{audit.quality_score}/100</p>
                          <div className="mt-2 flex items-center justify-between text-[10px] text-slate-500">
                            <span>{audit.analyzed_messages_count || '-'} mensagens</span>
                            {delta !== null && (
                              <span className={delta > 0 ? 'text-emerald-300' : delta < 0 ? 'text-red-300' : 'text-slate-400'}>
                                {delta > 0 ? '+' : ''}{delta}
                              </span>
                            )}
                          </div>
                          <p className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                            Ver análise completa
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedAudits.length === 0 && (
                <Card className="p-12 text-center border-dashed border-white/10 bg-slate-950/50 backdrop-blur-sm">
                  <BarChart3 className="mx-auto text-slate-500 mb-4" size={48} />
                  <p className="text-slate-300">Nenhuma auditoria realizada para este polo ainda.</p>
                  <p className="text-xs text-slate-500 mt-2">
                    A auditoria só roda depois que esse WhatsApp tiver conversas importadas no CRM.
                  </p>
                  <Button 
                    variant="outline" 
                    className="mt-4"
                    onClick={() => auditMutation.mutate(selectedInstance)}
                  >
                    Iniciar Primeira Auditoria
                  </Button>
                </Card>
              )}
            </>
          ) : connectedPoles === 0 ? (
            <Card className="h-64 flex flex-col items-center justify-center border-dashed border-white/10 bg-slate-950/50 backdrop-blur-sm shadow-xl">
              <div className="p-4 rounded-full bg-white/5 mb-4 ring-1 ring-white/10">
                 <Search className="text-slate-500" size={32} />
              </div>
              <p className="text-slate-300 font-medium">Nenhum polo conectado ainda.</p>
              <p className="text-xs text-slate-500 mt-2 max-w-sm text-center">
                Amanhã, ao conectar os três WhatsApps do piloto, esta área passa a mostrar os diagnósticos por polo.
              </p>
            </Card>
          ) : (
            <Card className="h-64 flex flex-col items-center justify-center border-dashed border-white/10 bg-slate-950/50 backdrop-blur-sm shadow-xl">
              <div className="p-4 rounded-full bg-white/5 mb-4 ring-1 ring-white/10">
                 <Search className="text-slate-500" size={32} />
              </div>
              <p className="text-slate-300 font-medium">Selecione um polo à esquerda para ver o diagnóstico.</p>
              <p className="text-xs text-slate-500 mt-2 max-w-sm text-center">Nossa IA analisará as conversas dos leads e indicará gargalos na matrícula.</p>
            </Card>
          )}
        </div>
      </div>

      {selectedHistoricalAudit && (
        <div
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/85 px-4 py-6 backdrop-blur-sm sm:px-6"
          role="dialog"
          aria-modal="true"
          aria-label="Auditoria histórica"
        >
          <div className="mx-auto max-w-5xl space-y-4">
            <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-slate-950 p-4 shadow-2xl shadow-black/30 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
                  Histórico da auditoria
                </p>
                <h2 className="mt-1 text-lg font-bold text-white">
                  {formatPoloName(selectedPolo?.name) || 'Polo'} · {formatAuditDate(selectedHistoricalAudit.audit_date)}
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Registro antigo preservado para comparar evolução, piora ou recorrência dos gargalos.
                </p>
              </div>
              <Button
                variant="outline"
                size="icon"
                onClick={() => setSelectedHistoricalAuditId(null)}
                aria-label="Fechar histórico"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>

            <AuditReportCard
              audit={selectedHistoricalAudit}
              poleName={formatPoloName(selectedPolo?.name)}
              previousScore={selectedHistoricalPreviousAudit?.quality_score ?? null}
            />
          </div>
        </div>
      )}
    </div>
  );
}
