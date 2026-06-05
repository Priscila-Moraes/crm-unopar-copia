import { describe, expect, it, vi } from 'vitest';
import {
  getWhatsAppInstanceHealth,
  type WhatsAppInstanceHealthStore,
} from './instanceHealth';

describe('getWhatsAppInstanceHealth', () => {
  it('returns health metrics for each WhatsApp pole', async () => {
    const store: WhatsAppInstanceHealthStore = {
      listInstances: vi.fn(async () => [
        { id: 'inst-1', name: 'Saquarema', status: 'connected' },
        { id: 'inst-2', name: 'Cabo Frio', status: 'connecting' },
      ]),
      countConversations: vi.fn(async (_organizationId, instanceId) => (instanceId === 'inst-1' ? 48 : 3)),
      countConversationsWithContacts: vi.fn(async (_organizationId, instanceId) => (instanceId === 'inst-1' ? 48 : 1)),
      countMessages: vi.fn(async (_organizationId, instanceId) => (instanceId === 'inst-1' ? 240 : 7)),
      getLatestMessageAt: vi.fn(async (_organizationId, instanceId) =>
        instanceId === 'inst-1' ? '2026-05-16T12:00:00.000Z' : null,
      ),
      getLatestAudit: vi.fn(async (_organizationId, instanceId) =>
        instanceId === 'inst-1'
          ? { score: 82, data: '2026-05-15' }
          : null,
      ),
    };

    await expect(getWhatsAppInstanceHealth(store, 'org-1')).resolves.toEqual([
      {
        id: 'inst-1',
        name: 'Saquarema',
        status: 'connected',
        conversas: 48,
        mensagens: 240,
        contatosCriados: 48,
        ultimaMensagem: '2026-05-16T12:00:00.000Z',
        ultimaAuditoria: { score: 82, data: '2026-05-15' },
      },
      {
        id: 'inst-2',
        name: 'Cabo Frio',
        status: 'disconnected',
        conversas: 3,
        mensagens: 7,
        contatosCriados: 1,
        ultimaMensagem: null,
        ultimaAuditoria: null,
      },
    ]);
  });
});
