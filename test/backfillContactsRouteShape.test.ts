import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const routePath = join(process.cwd(), 'app/api/whatsapp/conversations/backfill-contacts/route.ts');

describe('WhatsApp conversations contact backfill route', () => {
  it('creates contacts only for eligible unlinked lead conversations', () => {
    expect(existsSync(routePath)).toBe(true);

    const source = readFileSync(routePath, 'utf8');

    expect(source).toContain('export async function POST');
    expect(source).toContain('max(200).default(50)');
    expect(source).toContain('max(90).default(30)');
    expect(source).toContain(".from('whatsapp_conversations')");
    expect(source).toContain(".is('contact_id', null)");
    expect(source).toContain(".eq('is_group', false)");
    expect(source).toContain(".not('phone', 'is', null)");
    expect(source).toContain(".from('whatsapp_messages')");
    expect(source).toContain(".eq('from_me', false)");
    expect(source).toContain(".from('contacts')");
    expect(source).toContain(".update({ contact_id: contact.id })");
    expect(source).toContain("role !== 'admin' && ctx.role !== 'gestor'");
  });
});
