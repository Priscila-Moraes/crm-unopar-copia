import { describe, expect, it, vi } from 'vitest';
import {
  extractPhoneFromEvolutionInstance,
  syncWhatsAppInstancePhones,
  type InstancePhoneSyncStore,
} from './instancePhoneSync';

describe('instance phone sync', () => {
  it('extracts a clean phone from ownerJid and equivalent fields', () => {
    expect(extractPhoneFromEvolutionInstance({ ownerJid: '5522999999999@s.whatsapp.net' })).toBe('5522999999999');
    expect(extractPhoneFromEvolutionInstance({ instance: { owner: '5521988887777@c.us' } })).toBe('5521988887777');
    expect(extractPhoneFromEvolutionInstance({ number: '+55 (22) 98888-7777' })).toBe('5522988887777');
    expect(extractPhoneFromEvolutionInstance({ ownerJid: '0' })).toBeNull();
  });

  it('syncs active instance phones using each instance token', async () => {
    const store: InstancePhoneSyncStore = {
      getEvolutionApiUrl: vi.fn(async () => 'https://evo.example.com'),
      listActiveInstances: vi.fn(async () => [
        {
          id: 'inst-1',
          name: 'Saquarema',
          instance_id: 'evo-1',
          instance_token: 'token-1',
          evolution_instance_name: 'saquarema-evo',
          phone: null,
        },
        {
          id: 'inst-2',
          name: 'Cabo Frio',
          instance_id: 'evo-2',
          instance_token: 'token-2',
          evolution_instance_name: 'cabo-frio-evo',
          phone: '5522000000000',
        },
      ]),
      updateInstancePhone: vi.fn(async () => undefined),
    };

    const fetchInstances = vi.fn(async (_baseUrl: string, apiKey: string, instanceName?: string) => {
      if (apiKey === 'token-1') {
        return [{ name: instanceName, ownerJid: '5522999999999@s.whatsapp.net' }];
      }

      return [{ instanceName, number: '+55 22 98888-7777' }];
    });

    const result = await syncWhatsAppInstancePhones(store, 'org-1', { fetchInstances });

    expect(fetchInstances).toHaveBeenCalledWith('https://evo.example.com', 'token-1', 'saquarema-evo');
    expect(fetchInstances).toHaveBeenCalledWith('https://evo.example.com', 'token-2', 'cabo-frio-evo');
    expect(store.updateInstancePhone).toHaveBeenCalledTimes(2);
    expect(store.updateInstancePhone).toHaveBeenNthCalledWith(1, 'inst-1', '5522999999999');
    expect(store.updateInstancePhone).toHaveBeenNthCalledWith(2, 'inst-2', '5522988887777');
    expect(result).toMatchObject({
      scanned: 2,
      updated: 2,
      skipped: 0,
      failed: 0,
    });
  });
});
