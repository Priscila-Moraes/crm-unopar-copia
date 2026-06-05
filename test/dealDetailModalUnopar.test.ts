import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('deal detail modal UNOPAR adaptations', () => {
  it('strips WhatsApp prefix, hides zero values, removes irrelevant tabs and buttons', () => {
    const source = readFileSync(
      join(process.cwd(), 'features/boards/components/Modals/DealDetailModal.tsx'),
      'utf8',
    );

    // Title strips prefix
    expect(source).toContain("deal.title.replace(/^WhatsApp\\s*-\\s*/i, '')");

    // Value hidden when zero
    expect(source).toContain('deal.value > 0 &&');

    // Probability hidden when zero
    expect(source).toContain('deal.probability > 0 &&');

    // Company section hidden when empty
    expect(source).toContain('deal.companyName &&');

    // No Produtos tab
    expect(source).not.toContain("setActiveTab('products')");
    expect(source).not.toContain("'timeline' | 'products' | 'info'");

    // No email button
    expect(source).not.toContain('Escrever Email');
    expect(source).not.toContain('handleDraftEmail');
  });
});
