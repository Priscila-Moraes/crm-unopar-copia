import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('kanban UNOPAR adaptation', () => {
  it('hides generic B2B noise and uses lead language', () => {
    const cardSource = readFileSync(
      join(process.cwd(), 'features/boards/components/Kanban/DealCard.tsx'),
      'utf8',
    );
    const boardSource = readFileSync(
      join(process.cwd(), 'features/boards/components/Kanban/KanbanBoard.tsx'),
      'utf8',
    );
    const headerSource = readFileSync(
      join(process.cwd(), 'features/boards/components/Kanban/KanbanHeader.tsx'),
      'utf8',
    );

    expect(cardSource).toContain('deal.value > 0');
    expect(cardSource).toContain('deal.companyName &&');
    expect(cardSource).toContain("replace(/^WhatsApp\\s*-\\s*/i, '')");

    expect(boardSource).toContain('stageValue > 0');
    expect(boardSource).toContain('Sem leads');

    expect(headerSource).toContain('Filtrar leads...');
    expect(headerSource).toContain('Novo Lead');
    expect(headerSource).not.toContain('Meus Negócios');
  });
});
