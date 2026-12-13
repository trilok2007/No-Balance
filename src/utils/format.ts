import {
  CURRENCY_OPTIONS,
  DateFormatPreference,
  DatePeriodPreset,
  DateRangeFilter,
  Transaction,
  Account,
} from '../types/finance';

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function getCurrencySymbol(currencyCode: string): string {
  const found = CURRENCY_OPTIONS.find((c) => c.code === currencyCode);
  return found ? found.symbol : currencyCode;
}

export function formatCurrency(
  amount: number,
  currencyCode: string = 'INR',
  options?: { compact?: boolean; showSign?: boolean }
): string {
  const abs = Math.abs(amount);
  const sign =
    amount < 0 ? '-' : options?.showSign && amount > 0 ? '+' : '';

  try {
    const locale = currencyCode === 'INR' ? 'en-IN' : 'en-US';
    const formatter = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: currencyCode,
      notation: options?.compact && abs >= 100000 ? 'compact' : 'standard',
      minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
      maximumFractionDigits: 2,
    });
    return `${sign}${formatter.format(abs)}`;
  } catch {
    const sym = getCurrencySymbol(currencyCode);
    return `${sign}${sym}${abs.toLocaleString(undefined, {
      minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
      maximumFractionDigits: 2,
    })}`;
  }
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function toLocalTimeString(date: Date = new Date()): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatDisplayDate(
  dateStr: string,
  format: DateFormatPreference = 'DD/MM/YYYY'
): string {
  if (!dateStr) return '';
  const date = parseLocalDate(dateStr);
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  const monthShort = date.toLocaleDateString('en-US', { month: 'short' });

  switch (format) {
    case 'MM/DD/YYYY':
      return `${mm}/${dd}/${yyyy}`;
    case 'YYYY-MM-DD':
      return `${yyyy}-${mm}-${dd}`;
    case 'DD MMM YYYY':
      return `${dd} ${monthShort} ${yyyy}`;
    case 'DD/MM/YYYY':
    default:
      return `${dd}/${mm}/${yyyy}`;
  }
}

export function formatDDMMYYYY(dateStr: string): string {
  return formatDisplayDate(dateStr, 'DD/MM/YYYY');
}

export function formatGroupDateLabel(
  dateStr: string,
  format: DateFormatPreference = 'DD/MM/YYYY'
): string {
  const today = toLocalDateString(new Date());
  const yestDate = new Date();
  yestDate.setDate(yestDate.getDate() - 1);
  const yesterday = toLocalDateString(yestDate);

  if (dateStr === today) return `Today · ${formatDisplayDate(dateStr, format)}`;
  if (dateStr === yesterday)
    return `Yesterday · ${formatDisplayDate(dateStr, format)}`;

  const date = parseLocalDate(dateStr);
  const weekday = date.toLocaleDateString('en-US', { weekday: 'short' });
  return `${weekday}, ${formatDisplayDate(dateStr, format)}`;
}

export interface CategoryAllocation {
  category: string;
  amount: number;
  description?: string;
}

/**
 * Returns the exact category allocations for any transaction.
 * If the transaction has categorySplits, each sub-item is returned with its exact amount
 * (sum === tx.amount, zero double-counting). Otherwise returns the single parent category.
 */
export function getTransactionCategoryBreakdown(
  tx: Transaction
): CategoryAllocation[] {
  if (tx.categorySplits && tx.categorySplits.length > 0) {
    return tx.categorySplits
      .filter((item) => item.category && Number(item.amount) > 0)
      .map((item) => ({
        category: item.category,
        amount: roundCurrency(Number(item.amount) || 0),
        description: item.description,
      }));
  }
  return [
    {
      category: tx.category || 'Uncategorized',
      amount: roundCurrency(Number(tx.amount) || 0),
      description: tx.description,
    },
  ];
}

export function formatDisplayTime(timeStr: string): string {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function getPresetDateRange(preset: DatePeriodPreset): DateRangeFilter {
  const now = new Date();
  const todayStr = toLocalDateString(now);

  switch (preset) {
    case 'today':
      return { preset, startDate: todayStr, endDate: todayStr };
    case 'yesterday': {
      const y = new Date(now);
      y.setDate(now.getDate() - 1);
      const yStr = toLocalDateString(y);
      return { preset, startDate: yStr, endDate: yStr };
    }
    case 'this_week': {
      const day = now.getDay(); // 0 = Sun
      const diff = day === 0 ? 6 : day - 1; // Monday start
      const start = new Date(now);
      start.setDate(now.getDate() - diff);
      return { preset, startDate: toLocalDateString(start), endDate: todayStr };
    }
    case 'last_7_days': {
      const start = new Date(now);
      start.setDate(now.getDate() - 6);
      return { preset, startDate: toLocalDateString(start), endDate: todayStr };
    }
    case 'last_30_days': {
      const start = new Date(now);
      start.setDate(now.getDate() - 29);
      return { preset, startDate: toLocalDateString(start), endDate: todayStr };
    }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return { preset, startDate: toLocalDateString(start), endDate: todayStr };
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const end = new Date(now.getFullYear(), now.getMonth(), 0);
      return {
        preset,
        startDate: toLocalDateString(start),
        endDate: toLocalDateString(end),
      };
    }
    case 'this_year': {
      const start = new Date(now.getFullYear(), 0, 1);
      return { preset, startDate: toLocalDateString(start), endDate: todayStr };
    }
    case 'all_time':
      return { preset, startDate: '', endDate: '' };
    case 'custom':
    default: {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      return {
        preset: 'custom',
        startDate: toLocalDateString(start),
        endDate: todayStr,
      };
    }
  }
}

export function isDateInRange(
  dateStr: string,
  range: DateRangeFilter
): boolean {
  if (range.preset === 'all_time') return true;
  if (!dateStr) return false;
  if (range.startDate && dateStr < range.startDate) return false;
  if (range.endDate && dateStr > range.endDate) return false;
  return true;
}

export function computeAccountBalances(
  accounts: Account[],
  transactions: Transaction[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const acc of accounts) {
    balances[acc.name] = Number(acc.openingBalance) || 0;
  }

  for (const tx of transactions) {
    const amt = Number(tx.amount) || 0;
    if (amt <= 0) continue;

    if (tx.type === 'Expense') {
      const source =
        tx.fromAccount ||
        (tx.paymentMethod === 'Cash' ? 'Cash' : 'Bank');
      balances[source] = (balances[source] ?? 0) - amt;
    } else if (tx.type === 'Income') {
      const dest =
        tx.toAccount ||
        (tx.paymentMethod === 'Cash' ? 'Cash' : 'Bank');
      balances[dest] = (balances[dest] ?? 0) + amt;
    } else if (tx.type === 'Transfer') {
      if (tx.fromAccount) {
        balances[tx.fromAccount] = (balances[tx.fromAccount] ?? 0) - amt;
      }
      if (tx.toAccount) {
        balances[tx.toAccount] = (balances[tx.toAccount] ?? 0) + amt;
      }
    }
  }

  return balances;
}

export function formatRelativeSyncTime(iso: string | null): string {
  if (!iso) return 'Not synced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not synced yet';
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
