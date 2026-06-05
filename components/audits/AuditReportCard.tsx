import React from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  ListChecks,
  MessageSquareText,
  Target,
  TrendingUp,
} from 'lucide-react';

interface AuditReportProps {
  audit: {
    quality_score: number;
    avg_response_time_minutes: number;
    main_bottlenecks: string[];
    positive_points: string[];
    conversion_opportunities?: string[];
    summary_report: string;
    action_plan: string;
    audit_date: string;
    analyzed_messages_count?: number | null;
  };
  poleName: string;
  previousScore?: number | null;
}

function scoreStyle(score: number) {
  if (score >= 85) {
    return {
      pill: 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
      bar: 'bg-emerald-400',
      label: 'Saudável',
    };
  }
  if (score >= 70) {
    return {
      pill: 'border-cyan-400/30 bg-cyan-500/15 text-cyan-300',
      bar: 'bg-cyan-400',
      label: 'Regular',
    };
  }
  if (score >= 40) {
    return {
      pill: 'border-amber-400/30 bg-amber-500/15 text-amber-300',
      bar: 'bg-amber-400',
      label: 'Atenção',
    };
  }
  return {
    pill: 'border-red-400/30 bg-red-500/15 text-red-300',
    bar: 'bg-red-400',
    label: 'Auditoria crítica',
  };
}

function normalizeList(items: string[]) {
  return Array.isArray(items) ? items.map((item) => item.trim()).filter(Boolean).slice(0, 8) : [];
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('pt-BR');
}

function splitTextBlocks(value: string) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];

  const explicitParagraphs = String(value)
    .split(/\n{2,}/)
    .map((item) => item.trim())
    .filter(Boolean);
  if (explicitParagraphs.length > 1) return explicitParagraphs;

  const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((item) => item.trim()) || [text];
  const blocks: string[] = [];

  for (let index = 0; index < sentences.length; index += 2) {
    blocks.push(sentences.slice(index, index + 2).join(' '));
  }

  return blocks.slice(0, 4);
}

function parseActionItems(value: string) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return [];

  const matches = Array.from(text.matchAll(/(?:^|\s)(\d+)[).]\s+/g));
  if (matches.length > 1) {
    return matches
      .map((match, index) => {
        const start = (match.index || 0) + match[0].length;
        const end = matches[index + 1]?.index ?? text.length;
        return text.slice(start, end).trim().replace(/[;.]$/, '');
      })
      .filter(Boolean)
      .slice(0, 8);
  }

  return splitTextBlocks(text).slice(0, 6);
}

function responseLabel(minutes: number) {
  if (minutes <= 30) return 'Dentro do SLA';
  if (minutes <= 90) return 'Atenção no retorno';
  return 'Retorno crítico';
}

function scoreDelta(current: number, previous?: number | null) {
  if (previous === null || previous === undefined) return null;
  return current - previous;
}

export function AuditReportCard({ audit, poleName, previousScore }: AuditReportProps) {
  const style = scoreStyle(audit.quality_score);
  const bottlenecks = normalizeList(audit.main_bottlenecks);
  const positives = normalizeList(audit.positive_points);
  const opportunities = normalizeList(audit.conversion_opportunities || []);
  const summaryBlocks = splitTextBlocks(audit.summary_report);
  const actionItems = parseActionItems(audit.action_plan);
  const lossRisk = audit.quality_score >= 85 ? 'Baixo' : audit.quality_score >= 70 ? 'Médio' : audit.quality_score >= 40 ? 'Alto' : 'Crítico';
  const delta = scoreDelta(audit.quality_score, previousScore);

  return (
    <article className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80 shadow-2xl shadow-black/20">
      <div className="border-b border-white/10 bg-slate-900/70 px-5 py-4">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
              Relatório de Auditoria
            </p>
            <h2 className="mt-1 text-xl font-bold text-white">{poleName}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>Data: {formatDate(audit.audit_date)}</span>
              {audit.analyzed_messages_count ? (
                <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5">
                  {audit.analyzed_messages_count} mensagens analisadas
                </span>
              ) : null}
              {delta !== null && (
                <span className={`rounded-full border px-2 py-0.5 font-semibold ${
                  delta > 0
                    ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-300'
                    : delta < 0
                      ? 'border-red-400/20 bg-red-500/10 text-red-300'
                      : 'border-white/10 bg-white/[0.04] text-slate-300'
                }`}>
                  {delta > 0 ? '+' : ''}{delta} vs. auditoria anterior
                </span>
              )}
            </div>
          </div>

          <div className={`shrink-0 rounded-2xl border px-4 py-3 text-center ${style.pill}`}>
            <div className="text-2xl font-black leading-none">{audit.quality_score}/100</div>
            <div className="mt-1 text-[10px] font-bold uppercase tracking-wider">{style.label}</div>
          </div>
        </div>

        <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full ${style.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, audit.quality_score))}%` }}
          />
        </div>
      </div>

      <div className="space-y-5 p-5">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-blue-400/15 bg-blue-500/10 p-4">
            <div className="flex items-center gap-3">
              <Clock className="h-5 w-5 text-blue-300" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-200/80">
                  Tempo médio de resposta
                </p>
                <p className="mt-1 text-lg font-bold text-white">{audit.avg_response_time_minutes} min</p>
                <p className="mt-0.5 text-xs text-blue-100/60">{responseLabel(audit.avg_response_time_minutes)}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-violet-400/15 bg-violet-500/10 p-4">
            <div className="flex items-center gap-3">
              <TrendingUp className="h-5 w-5 text-violet-300" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-violet-200/80">
                  Risco de perda
                </p>
                <p className="mt-1 text-lg font-bold text-white">{lossRisk}</p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-cyan-400/15 bg-cyan-500/10 p-4">
            <div className="flex items-center gap-3">
              <MessageSquareText className="h-5 w-5 text-cyan-300" />
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-cyan-200/80">
                  Base da análise
                </p>
                <p className="mt-1 text-lg font-bold text-white">
                  {audit.analyzed_messages_count || '-'}
                </p>
                <p className="mt-0.5 text-xs text-cyan-100/60">mensagens recentes</p>
              </div>
            </div>
          </div>
        </div>

        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-white">
            <ClipboardList className="h-4 w-4 text-cyan-300" />
            Diagnóstico do gestor
          </h3>
          <div className="mt-3 space-y-3">
            {summaryBlocks.length > 0 ? summaryBlocks.map((block, index) => (
              <p key={index} className="text-sm leading-7 text-slate-300">{block}</p>
            )) : (
              <p className="text-sm leading-7 text-slate-300">Sem diagnóstico textual registrado nesta auditoria.</p>
            )}
          </div>
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-red-400/20 bg-red-500/[0.07] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-red-300">
              <AlertCircle className="h-4 w-4" />
              Gargalos detectados
            </h3>
            <ul className="mt-3 space-y-2">
              {bottlenecks.length > 0 ? bottlenecks.map((item, index) => (
                <li key={index} className="flex gap-2 text-xs leading-5 text-slate-300">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-red-300" />
                  <span>{item}</span>
                </li>
              )) : (
                <li className="text-xs text-slate-400">Nenhum gargalo registrado nesta auditoria.</li>
              )}
            </ul>
          </section>

          <section className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.07] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Pontos positivos
            </h3>
            <ul className="mt-3 space-y-2">
              {positives.length > 0 ? positives.map((item, index) => (
                <li key={index} className="flex gap-2 text-xs leading-5 text-slate-300">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" />
                  <span>{item}</span>
                </li>
              )) : (
                <li className="text-xs text-slate-400">Nenhum ponto positivo registrado nesta auditoria.</li>
              )}
            </ul>
          </section>
        </div>

        {opportunities.length > 0 && (
          <section className="rounded-xl border border-violet-400/20 bg-violet-500/[0.07] p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold text-violet-200">
              <Target className="h-4 w-4" />
              Oportunidades de conversão
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {opportunities.map((item, index) => (
                <div key={index} className="rounded-lg border border-white/10 bg-white/[0.04] p-3 text-xs leading-5 text-slate-300">
                  <span className="mb-2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-violet-400/15 text-[10px] font-bold text-violet-200">
                    {index + 1}
                  </span>
                  <p>{item}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-xl border border-cyan-400/20 bg-cyan-500/[0.07] p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-cyan-200">
            <ListChecks className="h-4 w-4" />
            Plano de ação sugerido
          </h3>
          {actionItems.length > 0 ? (
            <ol className="mt-3 grid gap-2">
              {actionItems.map((item, index) => (
                <li key={index} className="flex gap-3 rounded-lg border border-cyan-300/10 bg-slate-950/40 p-3 text-sm leading-6 text-slate-300">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-cyan-400/15 text-xs font-bold text-cyan-200">
                    {index + 1}
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-3 text-sm leading-7 text-slate-300">{audit.action_plan}</p>
          )}
        </section>

        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white">
            <ArrowUpRight className="h-4 w-4 text-cyan-300" />
            Próxima prioridade para a gestão
          </h3>
          <p className="mt-2 text-sm leading-6 text-slate-300">
            {bottlenecks[0]
              ? bottlenecks[0]
              : 'Manter acompanhamento de tempo de resposta, qualificação e fechamento do atendimento.'}
          </p>
        </section>
      </div>
    </article>
  );
}
