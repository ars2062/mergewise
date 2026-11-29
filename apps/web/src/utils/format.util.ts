const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const PERCENT = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 0,
});

const DATE_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

/** `1.2K`, `3.4M`. */
export const formatCompact = (value: number) => COMPACT.format(value);

/** USD with cents, or more digits for amounts under a cent. `—` when unknown. */
export const formatCost = (value: number | null) => {
  if (value === null) return '—';
  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2,
  }).format(value);
};

/** `75%`, or `—` when unknown. */
export const formatPercent = (value: number | null) =>
  value === null ? '—' : PERCENT.format(value);

export const formatDateTime = (iso: string) => DATE_TIME.format(new Date(iso));

/** Duration between two ISO times as `1m 12s`; `—` while unfinished. */
export const formatDuration = (from: string, to: string | null) => {
  if (!to) return '—';
  const seconds = Math.max(
    0,
    Math.round((Date.parse(to) - Date.parse(from)) / 1000),
  );
  const minutes = Math.floor(seconds / 60);
  return minutes ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
};
