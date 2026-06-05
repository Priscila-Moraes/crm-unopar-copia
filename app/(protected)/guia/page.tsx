import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ClipboardList,
  Gauge,
  PlugZap,
  Route,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

const dailyRoutine = [
  {
    route: '/audits',
    title: 'Auditoria de Polos',
    description: 'Veja quais polos estão críticos. Comece sempre aqui: é o termômetro da operação.',
  },
  {
    route: '/reports',
    title: 'Análise Gestora',
    description: 'Entenda padrões: cursos mais pedidos, objeções frequentes e gargalos por polo.',
  },
  {
    route: '/inbox',
    title: 'Caixa de Entrada',
    description: 'Revise pendências, leads parados e sugestões críticas que precisam de ação.',
  },
  {
    route: '/whatsapp',
    title: 'Conversas',
    description: 'Use para revisar conversas específicas. Selecione o polo no seletor do topo.',
  },
];

const auditScale = [
  { range: '85-100', status: 'Saudável', action: 'Só monitorar', tone: 'text-emerald-300 bg-emerald-500/10 border-emerald-400/20' },
  { range: '70-84', status: 'Regular', action: 'Verificar o que está travando', tone: 'text-cyan-300 bg-cyan-500/10 border-cyan-400/20' },
  { range: '40-69', status: 'Atenção', action: 'Intervir essa semana', tone: 'text-amber-300 bg-amber-500/10 border-amber-400/20' },
  { range: '0-39', status: 'Auditoria crítica', action: 'Agir hoje', tone: 'text-red-300 bg-red-500/10 border-red-400/20' },
];

const poleAlerts = [
  { label: 'Desconectado', description: 'A instância de WhatsApp do polo está offline. Nenhuma conversa nova está sendo recebida.', tone: 'border-red-400/20 bg-red-500/10 text-red-200' },
  { label: 'Sem auditoria recente', description: 'O polo ainda não tem dados suficientes para gerar nota ou precisa de nova análise.', tone: 'border-amber-400/20 bg-amber-500/10 text-amber-200' },
  { label: 'Sem atividade recente', description: 'Nenhuma conversa nova nos últimos dias. Pode indicar queda de campanha ou atendimento parado.', tone: 'border-amber-400/20 bg-amber-500/10 text-amber-200' },
  { label: 'Baixa captação', description: 'Volume de leads abaixo do esperado para o período.', tone: 'border-orange-400/20 bg-orange-500/10 text-orange-200' },
];

const indicators = [
  { title: 'Temperatura do lead', description: 'Frio, Morno, Quente ou Em chamas. Use para priorizar retomadas.' },
  { title: 'Risco de perda', description: 'Mostra se o atendimento daquele polo exige ação imediata.' },
  { title: 'Etapa do funil', description: 'Indica onde o lead está: interesse, modalidade, valores, documentos, matrícula ou perda.' },
  { title: 'Score de interesse', description: 'Pontuação de 0 a 100 calculada pela IA a partir das mensagens.' },
];

const aiActions = [
  'Move o lead no Kanban quando há confiança suficiente. Quando não há, sugere a etapa para aprovação.',
  'Extrai e salva informações do lead: curso de interesse, modalidade e objeções.',
  'Pontua o interesse do lead a cada nova mensagem.',
  'Identifica leads parados e gera alertas na auditoria.',
];

const doNotList = [
  'Não confundir score alto com matrícula garantida. Score alto significa prioridade de atenção.',
  'Não ignorar polo desconectado. Cada hora offline é lead perdido sem registro.',
  'Não confundir contato interno com lead. Contatos internos são responsáveis do polo, não alunos.',
  'Não esperar que a IA envie follow-up no modo auditoria. No modo atual, ela só analisa.',
];

function Section({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-slate-950/70 p-5 shadow-2xl shadow-black/20">
      <div className="mb-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-500/10 text-cyan-300">
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="text-lg font-semibold text-white">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function RouteLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex rounded-full border border-cyan-400/20 bg-cyan-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-cyan-200 transition-colors hover:border-cyan-300/40 hover:bg-cyan-500/20"
    >
      {children}
    </Link>
  );
}

export default function GuiaPage() {
  return (
    <div className="mx-auto min-h-screen max-w-4xl space-y-6 px-4 py-8 sm:px-6">
      <header className="rounded-3xl border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-slate-950 to-cyan-950/40 p-6 shadow-2xl shadow-black/30">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-cyan-300">
              CRM UNOPAR
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white">Guia operacional</h1>
            <p className="mt-2 text-sm text-slate-300">
              Manual rápido para Gabriel acompanhar polos, alertas, leads e auditorias dentro do CRM.
            </p>
          </div>
          <div className="flex h-20 w-20 items-center justify-center rounded-2xl border border-white/10 bg-white p-2">
            <Image src="/icons/unopar-512.png" alt="UNOPAR" width={72} height={72} priority />
          </div>
        </div>
      </header>

      <Section icon={ShieldCheck} title="Primeiros passos">
        <div className="space-y-4 text-sm text-slate-300">
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 p-4 text-emerald-100">
            Neste primeiro momento, o acesso ao CRM será somente para Priscila e Gabriel. Não cadastre vendedores ou atendentes como usuários.
          </div>
          <div>
            <h3 className="font-semibold text-white">Cadastrar contatos internos dos polos</h3>
            <p className="mt-1 leading-6">
              Em <span className="font-semibold text-cyan-200">Configurações &gt; Geral &gt; Contatos Internos da Auditoria</span>, cadastre nome e telefone dos responsáveis de cada polo. Esses registros servem apenas para auditoria e contato operacional, não para acesso ao sistema.
            </p>
          </div>
        </div>
      </Section>

      <Section icon={ClipboardList} title="Rotina diária - 15 minutos">
        <div className="grid gap-3">
          {dailyRoutine.map((item, index) => (
            <div key={item.route} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-500/15 text-sm font-bold text-cyan-200">
                {index + 1}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-white">{item.title}</h3>
                  <RouteLink href={item.route}>{item.route}</RouteLink>
                </div>
                <p className="mt-1 text-sm leading-6 text-slate-400">{item.description}</p>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section icon={Gauge} title="Auditoria de Polos">
        <p className="mb-4 text-sm leading-6 text-slate-400">
          Cada polo recebe uma nota de 0 a 100. Quanto menor a nota, mais urgente a ação.
        </p>
        <div className="overflow-hidden rounded-xl border border-white/10">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/[0.04] text-xs uppercase tracking-[0.18em] text-slate-500">
              <tr>
                <th className="px-4 py-3">Nota</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">O que fazer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {auditScale.map((row) => (
                <tr key={row.range}>
                  <td className="px-4 py-3 font-mono text-slate-300">{row.range}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${row.tone}`}>
                      {row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-300">{row.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {poleAlerts.map((alert) => (
            <div key={alert.label} className={`rounded-xl border p-4 ${alert.tone}`}>
              <h3 className="font-semibold">{alert.label}</h3>
              <p className="mt-1 text-sm leading-6 opacity-80">{alert.description}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-sm text-slate-400">
          Clique no nome do polo em <RouteLink href="/audits">/audits</RouteLink> para ver o relatório completo.
        </p>
      </Section>

      <Section icon={PlugZap} title="Polo desconectado">
        <div className="space-y-3 text-sm text-slate-300">
          <p className="leading-6">
            Se aparecer o alerta <span className="font-semibold text-red-300">Desconectado</span>, avise a Priscila imediatamente. Polo desconectado significa que leads podem chegar sem registro no CRM.
          </p>
          <div className="rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-red-100">
            Não tente reconectar sozinho. A reconexão é feita pela Priscila nas configurações do servidor.
          </div>
        </div>
      </Section>

      <Section icon={Route} title="Indicadores principais">
        <div className="grid gap-3 sm:grid-cols-2">
          {indicators.map((item) => (
            <div key={item.title} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="font-semibold text-white">{item.title}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-400">{item.description}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-400">
          <span className="rounded-full border border-white/10 px-3 py-1">Lead Novo</span>
          <span>→</span>
          <span className="rounded-full border border-white/10 px-3 py-1">Interesse</span>
          <span>→</span>
          <span className="rounded-full border border-white/10 px-3 py-1">Valores</span>
          <span>→</span>
          <span className="rounded-full border border-white/10 px-3 py-1">Documentos</span>
          <span>→</span>
          <span className="rounded-full border border-emerald-400/30 px-3 py-1 text-emerald-300">Matrícula efetivada</span>
        </div>
      </Section>

      <Section icon={Bot} title="O que a IA faz automaticamente">
        <div className="grid gap-3">
          {aiActions.map((item) => (
            <div key={item} className="flex gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-slate-300">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>{item}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-3 rounded-xl border border-amber-400/20 bg-amber-500/10 p-4 text-sm leading-6 text-amber-100">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Follow-ups desligados é uma mensagem normal: a IA está em modo auditoria. Ela lê e analisa conversas, mas não envia mensagens sem autorização.
          </span>
        </div>
      </Section>

      <Section icon={XCircle} title="O que não fazer">
        <div className="grid gap-3">
          {doNotList.map((item) => (
            <div key={item} className="flex gap-3 rounded-xl border border-red-400/15 bg-red-500/5 p-4 text-sm leading-6 text-red-100">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-300" aria-hidden="true" />
              <span>{item}</span>
            </div>
          ))}
        </div>
      </Section>

      <footer className="pb-4 text-center text-xs text-slate-500">
        CRM UNOPAR - uso interno
      </footer>
    </div>
  );
}
