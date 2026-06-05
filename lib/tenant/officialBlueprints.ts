import type { TenantBlueprintPresetId, TenantPipelineSnapshot } from '@/types';

export const UNOPAR_OFFICIAL_BLUEPRINT: TenantPipelineSnapshot = {
  version: 1,
  source: 'template',
  savedAt: '2026-05-16T00:00:00.000Z',
  boards: [
    {
      id: 'unopar-monitoramento-atendimentos',
      key: 'kanban-monitoramento-gerencial-atendimentos-unopar',
      name: 'Kanban de Monitoramento Gerencial de Atendimentos da UNOPAR',
      description:
        'Monitora atendimentos comerciais dos polos UNOPAR do primeiro lead ate matricula ou perda.',
      wonStageId: 'unopar-matricula-efetivada',
      lostStageId: 'unopar-perdido-nao-avancou',
      template: 'CUSTOM',
      goal: {
        description: 'Identificar gargalos e aumentar a taxa de matricula por polo.',
        kpi: 'Conversao de leads em matriculas',
        targetValue: '14 polos monitorados',
        type: 'number',
      },
      agentPersona: {
        name: 'Analista de Atendimento UNOPAR',
        role: 'Monitoramento gerencial de atendimentos',
        behavior:
          'Analise as conversas, identifique gargalos por etapa do funil e sinalize oportunidades sem responder alunos automaticamente.',
      },
      entryTrigger:
        'Entram aqui leads novos vindos do WhatsApp dos polos UNOPAR para acompanhamento do atendimento ate a matricula.',
      stages: [
        { id: 'unopar-lead-novo', label: 'Lead Novo', color: 'bg-blue-500' },
        { id: 'unopar-atendimento-iniciado', label: 'Atendimento Iniciado', color: 'bg-green-500' },
        { id: 'unopar-sem-resposta-lead', label: 'Sem Resposta do Lead', color: 'bg-yellow-500' },
        { id: 'unopar-interesse-identificado', label: 'Interesse Identificado', color: 'bg-indigo-500' },
        { id: 'unopar-modalidade-definida', label: 'Modalidade Definida', color: 'bg-purple-500' },
        { id: 'unopar-curso-definido', label: 'Curso Definido', color: 'bg-orange-500' },
        {
          id: 'unopar-valores-condicoes-enviados',
          label: 'Valores/Condições Enviados',
          color: 'bg-teal-500',
        },
        {
          id: 'unopar-dados-documentos-solicitados',
          label: 'Dados/Documentos Solicitados',
          color: 'bg-indigo-500',
        },
        { id: 'unopar-inscricao-andamento', label: 'Inscrição em Andamento', color: 'bg-pink-500' },
        {
          id: 'unopar-pagamento-contrato-pendente',
          label: 'Pagamento/Contrato Pendente',
          color: 'bg-red-500',
        },
        {
          id: 'unopar-matricula-efetivada',
          label: 'Matrícula Efetivada',
          color: 'bg-green-500',
          isWon: true,
        },
        {
          id: 'unopar-perdido-nao-avancou',
          label: 'Perdido / Não Avançou',
          color: 'bg-yellow-500',
          isLost: true,
        },
      ],
    },
  ],
};

export function getOfficialTenantBlueprint(_templateId?: TenantBlueprintPresetId): TenantPipelineSnapshot {
  return {
    ...UNOPAR_OFFICIAL_BLUEPRINT,
    savedAt: new Date().toISOString(),
    boards: UNOPAR_OFFICIAL_BLUEPRINT.boards.map((board) => ({
      ...board,
      goal: board.goal ? { ...board.goal } : undefined,
      agentPersona: board.agentPersona ? { ...board.agentPersona } : undefined,
      stages: board.stages.map((stage) => ({ ...stage })),
    })),
  };
}
