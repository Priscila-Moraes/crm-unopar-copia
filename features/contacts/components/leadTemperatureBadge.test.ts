import { describe, expect, it } from 'vitest';
import { getLeadTemperatureBadge } from './leadTemperatureBadge';

describe('getLeadTemperatureBadge', () => {
  it('maps UNOPAR lead temperatures to labels and color classes', () => {
    expect(getLeadTemperatureBadge('cold')).toMatchObject({ label: 'Frio', tone: 'cold' });
    expect(getLeadTemperatureBadge('warm')).toMatchObject({ label: 'Morno', tone: 'warm' });
    expect(getLeadTemperatureBadge('hot')).toMatchObject({ label: 'Quente', tone: 'hot' });
    expect(getLeadTemperatureBadge('on_fire')).toMatchObject({ label: 'Em chamas', tone: 'on_fire' });
  });

  it('returns a dash for empty temperatures', () => {
    expect(getLeadTemperatureBadge(null)).toMatchObject({ label: '—', tone: 'empty' });
    expect(getLeadTemperatureBadge(undefined)).toMatchObject({ label: '—', tone: 'empty' });
  });
});
