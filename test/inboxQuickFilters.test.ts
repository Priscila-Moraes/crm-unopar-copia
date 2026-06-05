import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('inbox quick filters', () => {
  it('wires the overview stat buttons to conversation filters', () => {
    const controllerSource = readFileSync(
      join(process.cwd(), 'features/inbox/hooks/useInboxController.ts'),
      'utf8',
    );
    const pageSource = readFileSync(
      join(process.cwd(), 'features/inbox/InboxPage.tsx'),
      'utf8',
    );
    const overviewSource = readFileSync(
      join(process.cwd(), 'features/inbox/components/InboxOverviewView.tsx'),
      'utf8',
    );
    const listSource = readFileSync(
      join(process.cwd(), 'features/inbox/components/InboxListView.tsx'),
      'utf8',
    );

    expect(controllerSource).toContain("export type InboxQuickFilter = 'atrasados' | 'hoje' | 'criticos' | 'pendencias' | null");
    expect(controllerSource).toContain('const [activeFilter, setActiveFilter]');
    expect(controllerSource).toContain('activeFilter === filter ? null : filter');
    expect(controllerSource).toContain('lastMessageAt < twentyFourHoursAgo');
    expect(controllerSource).toContain('lastMessageAt >= todayTs');
    expect(controllerSource).toContain("riskLevel === 'high'");
    expect(controllerSource).toContain('leadScore < 30');
    expect(controllerSource).toContain('!recentInboundConversationIds.has(conversation.id)');

    expect(pageSource).toContain("toggleQuickFilter('atrasados')");
    expect(pageSource).toContain("toggleQuickFilter('hoje')");
    expect(pageSource).toContain("toggleQuickFilter('criticos')");
    expect(pageSource).toContain("toggleQuickFilter('pendencias')");

    expect(overviewSource).toContain('activeFilter === \'atrasados\'');
    expect(overviewSource).toContain('aria-pressed={active}');

    expect(listSource).toContain('QuickFilterConversationList');
    expect(listSource).toContain('/whatsapp?conversationId=');
  });
});
