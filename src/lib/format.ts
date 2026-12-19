import type { ConsentExpiryOption, ConsentGrant, ConsentStatus } from '../types';

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function safeDivide(numerator: number, denominator: number, fallback = 0): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return fallback;
  }
  return numerator / denominator;
}

const inrFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

const inrFormatterOne = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 1,
  minimumFractionDigits: 0,
});

/** Format a plain number in the Indian digit grouping system. */
export function formatNumberIN(value: number, decimals?: number): string {
  if (!Number.isFinite(value)) return '—';
  if (decimals !== undefined) {
    return new Intl.NumberFormat('en-IN', {
      maximumFractionDigits: decimals,
      minimumFractionDigits: decimals,
    }).format(value);
  }
  return inrFormatter.format(value);
}

/** Format an amount expressed in ₹ Lakhs, switching to Crores at 100 Lakhs. */
export function formatLakhs(value: number, options?: { decimals?: number; space?: boolean }): string {
  if (!Number.isFinite(value)) return '₹—';
  const decimals = options?.decimals ?? 2;
  const space = options?.space ?? true;
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const gap = space ? ' ' : '';
  if (abs >= 100) {
    return `${sign}₹${formatNumberIN(abs / 100, decimals)}${gap}Cr`;
  }
  return `${sign}₹${formatNumberIN(abs, decimals)}${gap}L`;
}

/** Format ₹ Lakhs as a plain number followed by "L" (for compact table cells). */
export function formatLakhValue(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${formatNumberIN(value, decimals)} L`;
}

/** Format ₹ Lakhs in words: "₹3.66 Crore" / "₹8.60 Lakh". */
export function formatLakhsLong(value: number): string {
  if (!Number.isFinite(value)) return '₹—';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 100) {
    return `${sign}₹${formatNumberIN(abs / 100, 2)} Crore`;
  }
  return `${sign}₹${formatNumberIN(abs, 2)} Lakh`;
}

export function formatPct(value: number, decimals = 1): string {
  if (!Number.isFinite(value)) return '—';
  return `${formatNumberIN(value, decimals)}%`;
}

export function formatRatio(value: number, decimals = 2): string {
  if (!Number.isFinite(value) || value >= 90) return 'Nil';
  return `${formatNumberIN(value, decimals)}×`;
}

export function formatRatioPlain(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${formatNumberIN(value, decimals)}×`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDate(iso: string | Date, options?: Intl.DateTimeFormatOptions): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...options,
  }).format(date);
}

export function formatDateTime(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatTime(iso: string | Date): string {
  const date = typeof iso === 'string' ? new Date(iso) : iso;
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function relativeTime(iso: string, now: Date): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diffMs = now.getTime() - then;
  const future = diffMs < 0;
  const abs = Math.abs(diffMs);
  const minutes = Math.floor(abs / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return future ? `in ${minutes} min` : `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return future ? `in ${hours} hr${hours > 1 ? 's' : ''}` : `${hours} hr${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return future ? `in ${days} day${days > 1 ? 's' : ''}` : `${days} day${days > 1 ? 's' : ''} ago`;
  const months = Math.floor(days / 30);
  return future ? `in ${months} mo` : `${months} mo ago`;
}

/** Calendar-day difference between a due date and now (negative = overdue). */
export function getDaysUntil(iso: string, now: Date): number {
  const due = new Date(iso);
  if (Number.isNaN(due.getTime())) return 0;
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate()).getTime();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((dueDay - today) / 86400000);
}

export function formatCountdown(days: number): string {
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  if (days === -1) return 'Overdue by 1 day';
  return `Overdue by ${Math.abs(days)} days`;
}

export function formatShortCountdown(days: number): string {
  if (days === 0) return 'Today';
  if (days === 1) return '1 day left';
  if (days > 1) return `${days} days left`;
  return `${Math.abs(days)}d overdue`;
}

export interface MonthLabel {
  short: string;
  long: string;
}

/** Trailing 12 month labels ending with the current month. */
export function getTrailingMonthLabels(now: Date): MonthLabel[] {
  const labels: MonthLabel[] = [];
  for (let offset = 11; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    labels.push({
      short: new Intl.DateTimeFormat('en-IN', { month: 'short' }).format(date),
      long: new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(date),
    });
  }
  return labels;
}

export function getMonthYearLabel(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(date);
}

export function getPreviousMonthLabel(now: Date): string {
  return getMonthYearLabel(new Date(now.getFullYear(), now.getMonth() - 1, 1));
}

export function getFinancialYearLabel(now: Date): string {
  const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

export function getFinancialYearLabelForDate(date: Date): string {
  return getFinancialYearLabel(date);
}

export function getAssessmentYearLabel(now: Date): string {
  // The ITR due on 31 Jul of the current calendar year relates to the previous FY.
  const dueYear = isBeforeItrDueDate(now) ? now.getFullYear() : now.getFullYear() + 1;
  return `AY ${dueYear}-${String((dueYear + 1) % 100).padStart(2, '0')}`;
}

export function isBeforeItrDueDate(now: Date): boolean {
  const due = new Date(now.getFullYear(), 6, 31, 23, 59, 59, 999);
  return now.getTime() <= due.getTime();
}

export function getNextItrDueDate(now: Date): Date {
  const year = isBeforeItrDueDate(now) ? now.getFullYear() : now.getFullYear() + 1;
  return new Date(year, 6, 31, 23, 59, 59, 999);
}

export function getPeriodLabels(now: Date): {
  gstr: string;
  itr: string;
  bs: string;
  udyam: string;
  bank: string;
  fy: string;
} {
  const prevFyStart = now.getMonth() >= 3 ? now.getFullYear() - 1 : now.getFullYear() - 2;
  return {
    gstr: getPreviousMonthLabel(now),
    itr: getAssessmentYearLabel(now),
    bs: `FY ${prevFyStart}-${String((prevFyStart + 1) % 100).padStart(2, '0')} (Audited)`,
    udyam: 'Permanent',
    bank: `12 months to ${new Intl.DateTimeFormat('en-IN', { month: 'short', year: 'numeric' }).format(now)}`,
    fy: getFinancialYearLabel(now),
  };
}

export function expiryOptionLabel(option: ConsentExpiryOption): string {
  if (option === '24h') return '24 hours';
  if (option === '7d') return '7 days';
  return '30 days';
}

export function expiryFromOption(option: ConsentExpiryOption, from: Date = new Date()): Date {
  const date = new Date(from);
  if (option === '24h') date.setHours(date.getHours() + 24);
  else if (option === '7d') date.setDate(date.getDate() + 7);
  else date.setDate(date.getDate() + 30);
  return date;
}

export function getConsentStatus(consent: ConsentGrant, now: Date): ConsentStatus {
  if (consent.status === 'revoked') return 'revoked';
  if (new Date(consent.expiresAt).getTime() <= now.getTime()) return 'expired';
  return 'active';
}

export function formatExpiryRemaining(expiresAt: string, now: Date): string {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (ms <= 0) return 'Expired';
  const totalMinutes = Math.floor(ms / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days >= 1) return `${days}d ${hours}h left`;
  if (hours >= 1) return `${hours}h ${minutes}m left`;
  return `${Math.max(1, minutes)}m left`;
}

export function initials(name: string): string {
  const cleaned = name
    .replace(/Pvt\.?|Private|Limited|Ltd\.?|LLP/gi, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (cleaned.length === 0) return 'S';
  if (cleaned.length === 1) return cleaned[0].slice(0, 2).toUpperCase();
  return `${cleaned[0][0]}${cleaned[1][0]}`.toUpperCase();
}

export function shortHash(hash: string, start = 8, end = 6): string {
  if (hash.length <= start + end + 1) return hash;
  return `${hash.slice(0, start)}…${hash.slice(-end)}`;
}

export function truncateMiddle(value: string, max = 32): string {
  if (value.length <= max) return value;
  const head = Math.ceil((max - 1) / 2);
  const tail = Math.floor((max - 1) / 2);
  return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function titleCase(value: string): string {
  return value.replace(/\b\w/g, (char) => char.toUpperCase());
}

export function formatCompactIN(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return inrFormatterOne.format(value);
}

export function getGreeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function makeId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 9);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}${random}`;
}
