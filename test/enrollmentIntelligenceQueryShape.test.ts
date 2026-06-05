import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('enrollment intelligence query shape', () => {
  it('does not fetch intelligence rows with a giant conversation_id IN list', () => {
    const source = readFileSync(
      join(process.cwd(), 'app/api/reports/enrollment-intelligence/route.ts'),
      'utf8',
    );

    expect(source).not.toContain(".in('conversation_id', conversationIds)");
    expect(source).not.toContain('scopeIntelligenceByConversationPeriod');
    expect(source).not.toContain('whatsapp_conversations!inner');
    expect(source).toContain('const conversationIdSet = new Set(allConversations.map((conversation) => conversation.id));');

    for (const tableName of [
      'whatsapp_lead_scores',
      'whatsapp_chat_memory',
      'whatsapp_conversation_summaries',
      'whatsapp_conversation_labels',
      'whatsapp_operational_intelligence',
    ]) {
      expect(source).toContain(`from('${tableName}')`);
    }
  });
});
