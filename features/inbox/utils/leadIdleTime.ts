export type LeadIdleInfo = {
  label: string;
  days: number;
};

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

function parseTimestamp(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) {
    return null;
  }

  const timestamp = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(timestamp) ? timestamp : null;
}

function pluralize(value: number, singular: string, plural: string) {
  return `${value} ${value === 1 ? singular : plural}`;
}

export function getLeadIdleInfo(value: unknown, nowMs = Date.now()): LeadIdleInfo | null {
  const timestamp = parseTimestamp(value);
  if (timestamp === null) return null;

  const elapsedMs = nowMs - timestamp;
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return null;

  const elapsedMinutes = Math.max(1, Math.floor(elapsedMs / MINUTE_MS));
  const elapsedHours = Math.floor(elapsedMs / HOUR_MS);
  const elapsedDays = Math.floor(elapsedMs / DAY_MS);

  if (elapsedDays >= 1) {
    return {
      label: `há ${pluralize(elapsedDays, 'dia', 'dias')}`,
      days: elapsedDays,
    };
  }

  if (elapsedHours >= 1) {
    return {
      label: `há ${pluralize(elapsedHours, 'hora', 'horas')}`,
      days: 0,
    };
  }

  return {
    label: `há ${pluralize(elapsedMinutes, 'minuto', 'minutos')}`,
    days: 0,
  };
}
