export const safeParseDate = (value: unknown): Date | null => {
  if (value === null || value === undefined || value === '') return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate?: unknown }).toDate === 'function') {
    try {
      const d = (value as { toDate: () => Date }).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
    } catch {
      return null;
    }
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
};

export const safeTimeMs = (value: unknown, fallback = 0): number => {
  const parsed = safeParseDate(value);
  return parsed ? parsed.getTime() : fallback;
};

export const formatDateSafe = (
  value: unknown,
  locale = 'es-PE',
  options?: Intl.DateTimeFormatOptions,
  fallback = '—'
): string => {
  const parsed = safeParseDate(value);
  if (!parsed) return fallback;
  try {
    return parsed.toLocaleDateString(locale, options);
  } catch {
    return fallback;
  }
};

export const formatDateTimeSafe = (
  value: unknown,
  locale = 'es-PE',
  options?: Intl.DateTimeFormatOptions,
  fallback = '—'
): string => {
  const parsed = safeParseDate(value);
  if (!parsed) return fallback;
  try {
    return parsed.toLocaleString(locale, options);
  } catch {
    return fallback;
  }
};

export const toDateInputValue = (value: unknown, fallbackDaysAhead = 0): string => {
  const parsed = safeParseDate(value);
  if (parsed) {
    const yyyy = parsed.getFullYear();
    const mm = String(parsed.getMonth() + 1).padStart(2, '0');
    const dd = String(parsed.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  const d = new Date();
  if (fallbackDaysAhead !== 0) {
    d.setDate(d.getDate() + fallbackDaysAhead);
  }
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
};

export const toSafeIsoDate = (dateInput: string): string => {
  if (!dateInput || typeof dateInput !== 'string') {
    return new Date().toISOString();
  }
  const trimmed = dateInput.trim();
  const ymdMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (ymdMatch) {
    const year = Number(ymdMatch[1]);
    const month = Number(ymdMatch[2]) - 1;
    const day = Number(ymdMatch[3]);
    const d = new Date(year, month, day, 12, 0, 0, 0);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString();
    }
  }
  const parsed = safeParseDate(trimmed);
  return parsed ? parsed.toISOString() : new Date().toISOString();
};

export const minutesSinceSafe = (value: unknown, nowMs = Date.now()): number | null => {
  const ms = safeTimeMs(value, -1);
  if (ms < 0) return null;
  const diff = Math.floor((nowMs - ms) / 60000);
  return diff >= 0 ? diff : 0;
};
