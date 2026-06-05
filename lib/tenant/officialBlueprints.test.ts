import { describe, expect, it } from 'vitest';
import { getOfficialTenantBlueprint } from './officialBlueprints';
import type { TenantBlueprintPresetId } from '@/types';

describe('getOfficialTenantBlueprint', () => {
  it('returns the official UNOPAR monitoring board regardless of template id', () => {
    const blueprint = getOfficialTenantBlueprint('fullhouse');
    const fallbackBlueprint = getOfficialTenantBlueprint('unexpected' as TenantBlueprintPresetId);

    expect(fallbackBlueprint.boards[0]?.name).toBe(blueprint.boards[0]?.name);
    expect(blueprint.boards).toHaveLength(1);

    const board = blueprint.boards[0];

    expect(board.name).toBe('Kanban de Monitoramento Gerencial de Atendimentos da UNOPAR');
    expect(board.wonStageId).toBe('unopar-matricula-efetivada');
    expect(board.lostStageId).toBe('unopar-perdido-nao-avancou');
    expect(board.stages.map((stage) => ({ label: stage.label, color: stage.color }))).toEqual([
      { label: 'Lead Novo', color: 'bg-blue-500' },
      { label: 'Atendimento Iniciado', color: 'bg-green-500' },
      { label: 'Sem Resposta do Lead', color: 'bg-yellow-500' },
      { label: 'Interesse Identificado', color: 'bg-indigo-500' },
      { label: 'Modalidade Definida', color: 'bg-purple-500' },
      { label: 'Curso Definido', color: 'bg-orange-500' },
      { label: 'Valores/Condições Enviados', color: 'bg-teal-500' },
      { label: 'Dados/Documentos Solicitados', color: 'bg-indigo-500' },
      { label: 'Inscrição em Andamento', color: 'bg-pink-500' },
      { label: 'Pagamento/Contrato Pendente', color: 'bg-red-500' },
      { label: 'Matrícula Efetivada', color: 'bg-green-500' },
      { label: 'Perdido / Não Avançou', color: 'bg-yellow-500' },
    ]);

    expect(board.stages[10] as Record<string, unknown>).toMatchObject({ isWon: true });
    expect(board.stages[11] as Record<string, unknown>).toMatchObject({ isLost: true });
    expect(JSON.stringify(blueprint)).not.toMatch(/FullHouse|Full House|fh-/i);
  });
});
