export type LeadTemperatureTone = 'cold' | 'warm' | 'hot' | 'on_fire' | 'empty';

export type LeadTemperatureBadgeConfig = {
  label: string;
  tone: LeadTemperatureTone;
  className: string;
};

const TEMPERATURE_BADGES: Record<Exclude<LeadTemperatureTone, 'empty'>, LeadTemperatureBadgeConfig> = {
  cold: {
    label: 'Frio',
    tone: 'cold',
    className: 'bg-sky-500/10 text-sky-500 border-sky-500/20',
  },
  warm: {
    label: 'Morno',
    tone: 'warm',
    className: 'bg-amber-500/10 text-amber-500 border-amber-500/20',
  },
  hot: {
    label: 'Quente',
    tone: 'hot',
    className: 'bg-orange-500/10 text-orange-500 border-orange-500/20',
  },
  on_fire: {
    label: 'Em chamas',
    tone: 'on_fire',
    className: 'bg-rose-500/10 text-rose-500 border-rose-500/20',
  },
};

const EMPTY_BADGE: LeadTemperatureBadgeConfig = {
  label: '—',
  tone: 'empty',
  className: 'bg-slate-500/10 text-slate-400 border-slate-500/20',
};

export function normalizeLeadTemperature(value: string | null | undefined): LeadTemperatureTone {
  const normalized = String(value ?? '').trim().toLowerCase().replace(/\s+/g, '_').replace(/-/g, '_');

  if (!normalized) return 'empty';
  if (normalized === 'fire') return 'on_fire';
  if (normalized === 'quente') return 'hot';
  if (normalized === 'morno') return 'warm';
  if (normalized === 'frio') return 'cold';
  if (normalized === 'cold' || normalized === 'warm' || normalized === 'hot' || normalized === 'on_fire') {
    return normalized;
  }

  return 'empty';
}

export function getLeadTemperatureBadge(value: string | null | undefined): LeadTemperatureBadgeConfig {
  const tone = normalizeLeadTemperature(value);
  return tone === 'empty' ? EMPTY_BADGE : TEMPERATURE_BADGES[tone];
}
