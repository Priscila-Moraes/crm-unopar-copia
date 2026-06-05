import { describe, expect, it } from 'vitest';
import { getLeadIdleInfo } from './leadIdleTime';

describe('getLeadIdleInfo', () => {
  const now = Date.parse('2026-05-16T12:00:00.000Z');

  it('formats idle time in hours and days', () => {
    expect(getLeadIdleInfo('2026-05-16T09:00:00.000Z', now)).toMatchObject({
      label: 'há 3 horas',
      days: 0,
    });
    expect(getLeadIdleInfo('2026-05-14T12:00:00.000Z', now)).toMatchObject({
      label: 'há 2 dias',
      days: 2,
    });
  });

  it('uses singular labels', () => {
    expect(getLeadIdleInfo('2026-05-16T11:00:00.000Z', now)?.label).toBe('há 1 hora');
    expect(getLeadIdleInfo('2026-05-15T12:00:00.000Z', now)?.label).toBe('há 1 dia');
  });

  it('returns null for missing, invalid or future dates', () => {
    expect(getLeadIdleInfo(null, now)).toBeNull();
    expect(getLeadIdleInfo(undefined, now)).toBeNull();
    expect(getLeadIdleInfo('TV', now)).toBeNull();
    expect(getLeadIdleInfo('2026-05-16T13:00:00.000Z', now)).toBeNull();
  });
});
