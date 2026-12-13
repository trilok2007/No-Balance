import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import {
  AppSettings,
  Budget,
  Category,
  DateRangeFilter,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  formatCurrency,
  formatDisplayDate,
  formatDisplayTime,
  getTransactionCategoryBreakdown,
  isDateInRange,
  parseLocalDate,
  toLocalDateString,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { DatePeriodBar } from './DatePeriodBar';

interface AnalyticsViewProps {
  transactions: Transaction[];
  categories: Category[];
  settings: AppSettings;
  budgets: Budget[];
  dateRange: DateRangeFilter;
  onDateRangeChange: (next: DateRangeFilter) => void;
  onEditTransaction: (tx: Transaction) => void;
}

type AnalyticsTab = 'trends' | 'categories' | 'need_want' | 'payments' | 'custom';
type TrendGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

const CHART_PALETTE = [
  '#0F766E',
  '#0F172A',
  '#D97706',
  '#4F46E5',
  '#0284C7',
  '#BE123C',
  '#059669',
  '#7C3AED',
  '#EA580C',
  '#475569',
];

function getWeekStartKey(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  const day = d.getDay();
  const diff = day === 0 ? 6 : day - 1;
  d.setDate(d.getDate() - diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  transactions,
  categories,
  settings,
  budgets,
  dateRange,
  onDateRangeChange,
  onEditTransaction,
}) => {
  const [tab, setTab] = useState<AnalyticsTab>('trends');
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [drillPurchaseType, setDrillPurchaseType] = useState<'Need' | 'Want'>(
    'Want'
  );

  // Custom Analysis Filters
  const [customType, setCustomType] = useState<'Expense' | 'Income' | 'ALL'>(
    'Expense'
  );
  const [customCategory, setCustomCategory] = useState<string>('ALL');
  const [customPurchase, setCustomPurchase] = useState<'ALL' | 'Need' | 'Want'>(
    'ALL'
  );
  const [customPayment, setCustomPayment] = useState<string>('ALL');

  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) map[c.name] = c.icon;
    return map;
  }, [categories]);

  const periodTransactions = useMemo(
    () => transactions.filter((t) => isDateInRange(t.date, dateRange)),
    [transactions, dateRange]
  );

  const periodExpenses = useMemo(
    () => periodTransactions.filter((t) => t.type === 'Expense'),
    [periodTransactions]
  );

  const periodIncomeTxs = useMemo(
    () => periodTransactions.filter((t) => t.type === 'Income'),
    [periodTransactions]
  );

  // Core Summary Metrics
  const coreMetrics = useMemo(() => {
    const totalExpense = periodExpenses.reduce((s, t) => s + t.amount, 0);
    const totalIncome = periodIncomeTxs.reduce((s, t) => s + t.amount, 0);
    const netSavings = totalIncome - totalExpense;

    const byDay: Record<string, number> = {};
    const byMonth: Record<string, number> = {};
    for (const tx of periodExpenses) {
      byDay[tx.date] = (byDay[tx.date] || 0) + tx.amount;
      const mKey = tx.date.slice(0, 7);
      byMonth[mKey] = (byMonth[mKey] || 0) + tx.amount;
    }

    const dayEntries = Object.entries(byDay);
    const monthEntries = Object.entries(byMonth);

    let daysInSpan = 1;
    if (dateRange.preset === 'all_time' && dayEntries.length > 0) {
      const sortedDates = dayEntries.map(([d]) => d).sort();
      const first = parseLocalDate(sortedDates[0]);
      const last = parseLocalDate(sortedDates[sortedDates.length - 1]);
      daysInSpan = Math.max(
        1,
        Math.round((last.getTime() - first.getTime()) / (1000 * 60 * 60 * 24)) + 1
      );
    } else if (dateRange.startDate && dateRange.endDate) {
      const start = parseLocalDate(dateRange.startDate);
      const end = parseLocalDate(dateRange.endDate);
      daysInSpan = Math.max(
        1,
        Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)) + 1
      );
    }
    const avgDaily = totalExpense / daysInSpan;
    const avgMonthly =
      monthEntries.length > 0 ? totalExpense / monthEntries.length : 0;

    const highestDay = dayEntries.sort((a, b) => b[1] - a[1])[0] || null;
    const highestMonth = monthEntries.sort((a, b) => b[1] - a[1])[0] || null;

    return {
      totalExpense,
      totalIncome,
      netSavings,
      avgDaily,
      avgMonthly,
      highestDay,
      highestMonth,
    };
  }, [periodExpenses, periodIncomeTxs, dateRange]);

  // Time-based Trend Data (Daily, Weekly, Monthly, Yearly)
  const trendData = useMemo(() => {
    const buckets: Record<
      string,
      { key: string; label: string; expense: number; income: number }
    > = {};

    const source =
      granularity === 'yearly'
        ? transactions.filter((t) => t.type !== 'Transfer')
        : periodTransactions.filter((t) => t.type !== 'Transfer');

    for (const tx of source) {
      let key = tx.date;
      const [, mm, dd] = tx.date.split('-');
      let label = dd && mm ? `${dd}/${mm}` : tx.date.slice(5);
      if (granularity === 'weekly') {
        key = getWeekStartKey(tx.date);
        const [, wMm, wDd] = key.split('-');
        label = wDd && wMm ? `Wk ${wDd}/${wMm}` : `Wk ${key.slice(5)}`;
      } else if (granularity === 'monthly') {
        key = tx.date.slice(0, 7);
        const [y, m] = key.split('-').map(Number);
        label = new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', {
          month: 'short',
          year: '2-digit',
        });
      } else if (granularity === 'yearly') {
        key = tx.date.slice(0, 4);
        label = key;
      }

      if (!buckets[key]) {
        buckets[key] = { key, label, expense: 0, income: 0 };
      }
      if (tx.type === 'Expense') buckets[key].expense += tx.amount;
      else if (tx.type === 'Income') buckets[key].income += tx.amount;
    }

    return Object.values(buckets).sort((a, b) => a.key.localeCompare(b.key));
  }, [periodTransactions, transactions, granularity]);

  // Category Analysis (Split Transactions attribute exact sub-item amounts without double counting total spend)
  const categoryStats = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    for (const tx of periodExpenses) {
      const seenCatsInTx = new Set<string>();
      for (const alloc of getTransactionCategoryBreakdown(tx)) {
        const cat = alloc.category || 'Uncategorized';
        if (!map[cat]) map[cat] = { amount: 0, count: 0 };
        map[cat].amount += alloc.amount;
        if (!seenCatsInTx.has(cat)) {
          map[cat].count += 1;
          seenCatsInTx.add(cat);
        }
      }
    }
    const list = Object.entries(map)
      .map(([name, info], idx) => ({
        name,
        amount: Math.round(info.amount * 100) / 100,
        count: info.count,
        pct:
          coreMetrics.totalExpense > 0
            ? (info.amount / coreMetrics.totalExpense) * 100
            : 0,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount);

    return list;
  }, [periodExpenses, coreMetrics.totalExpense]);

  // Month-to-month category comparison (Current calendar month vs Previous calendar month)
  const categoryMonthComparison = useMemo(() => {
    const now = new Date();
    const curPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevPrefix = `${prevDate.getFullYear()}-${String(
      prevDate.getMonth() + 1
    ).padStart(2, '0')}`;

    const curMap: Record<string, number> = {};
    const prevMap: Record<string, number> = {};
    const names = new Set<string>();

    for (const tx of transactions) {
      if (tx.type !== 'Expense') continue;
      if (tx.date.startsWith(curPrefix)) {
        for (const alloc of getTransactionCategoryBreakdown(tx)) {
          curMap[alloc.category] = (curMap[alloc.category] || 0) + alloc.amount;
          names.add(alloc.category);
        }
      } else if (tx.date.startsWith(prevPrefix)) {
        for (const alloc of getTransactionCategoryBreakdown(tx)) {
          prevMap[alloc.category] = (prevMap[alloc.category] || 0) + alloc.amount;
          names.add(alloc.category);
        }
      }
    }

    return Array.from(names)
      .map((name) => ({
        name,
        current: Math.round((curMap[name] || 0) * 100) / 100,
        previous: Math.round((prevMap[name] || 0) * 100) / 100,
      }))
      .sort((a, b) => b.current + b.previous - (a.current + a.previous))
      .slice(0, 7);
  }, [transactions]);

  // Category Budgets Utilization (Current Local Month)
  const categoryBudgetProgress = useMemo(() => {
    const curPrefix = toLocalDateString().slice(0, 7);
    const spentByCat: Record<string, number> = {};
    for (const tx of transactions) {
      if (tx.type === 'Expense' && tx.date.startsWith(curPrefix)) {
        for (const alloc of getTransactionCategoryBreakdown(tx)) {
          spentByCat[alloc.category] =
            (spentByCat[alloc.category] || 0) + alloc.amount;
        }
      }
    }

    return budgets
      .filter((b) => b.category !== 'OVERALL' && b.amount > 0)
      .map((b) => {
        const spent = spentByCat[b.category] || 0;
        const pct = (spent / b.amount) * 100;
        return { ...b, spent, pct };
      });
  }, [budgets, transactions]);

  // Need vs Want Analysis
  const needWantStats = useMemo(() => {
    let need = 0;
    let want = 0;
    const needTxs: Transaction[] = [];
    const wantTxs: Transaction[] = [];

    for (const tx of periodExpenses) {
      if (tx.purchaseType === 'Need') {
        need += tx.amount;
        needTxs.push(tx);
      } else {
        want += tx.amount;
        wantTxs.push(tx);
      }
    }

    const total = need + want;
    const monthlyMap: Record<
      string,
      { key: string; label: string; Need: number; Want: number }
    > = {};
    for (const tx of transactions) {
      if (tx.type !== 'Expense') continue;
      const key = tx.date.slice(0, 7);
      if (!monthlyMap[key]) {
        const [y, m] = key.split('-').map(Number);
        monthlyMap[key] = {
          key,
          label: new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-US', {
            month: 'short',
            year: '2-digit',
          }),
          Need: 0,
          Want: 0,
        };
      }
      if (tx.purchaseType === 'Need') monthlyMap[key].Need += tx.amount;
      else monthlyMap[key].Want += tx.amount;
    }

    const monthlyTrend = Object.values(monthlyMap)
      .sort((a, b) => a.key.localeCompare(b.key))
      .slice(-6);

    return {
      need,
      want,
      needPct: total > 0 ? (need / total) * 100 : 0,
      wantPct: total > 0 ? (want / total) * 100 : 0,
      needTxs,
      wantTxs,
      monthlyTrend,
    };
  }, [periodExpenses, transactions]);

  // Payment Method Analysis
  const paymentMethodStats = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    for (const tx of periodExpenses) {
      const m = tx.paymentMethod || 'Other';
      if (!map[m]) map[m] = { amount: 0, count: 0 };
      map[m].amount += tx.amount;
      map[m].count += 1;
    }
    return Object.entries(map)
      .map(([name, info], idx) => ({
        name,
        amount: Math.round(info.amount * 100) / 100,
        count: info.count,
        pct:
          coreMetrics.totalExpense > 0
            ? (info.amount / coreMetrics.totalExpense) * 100
            : 0,
        color: CHART_PALETTE[idx % CHART_PALETTE.length],
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [periodExpenses, coreMetrics.totalExpense]);

  // Custom Analysis Results (handles split category allocations accurately)
  const customAnalysis = useMemo(() => {
    const matchedEntries: Array<{ tx: Transaction; effectiveAmount: number }> = [];
    for (const tx of periodTransactions) {
      if (tx.type === 'Transfer') continue;
      if (customType !== 'ALL' && tx.type !== (customType as TransactionType))
        continue;
      if (customPurchase !== 'ALL' && tx.purchaseType !== customPurchase)
        continue;
      if (customPayment !== 'ALL' && tx.paymentMethod !== customPayment)
        continue;

      if (customCategory !== 'ALL') {
        const breakdown = getTransactionCategoryBreakdown(tx);
        const catSum = breakdown
          .filter((b) => b.category === customCategory)
          .reduce((s, b) => s + b.amount, 0);
        if (catSum <= 0) continue;
        matchedEntries.push({ tx, effectiveAmount: catSum });
      } else {
        matchedEntries.push({ tx, effectiveAmount: tx.amount });
      }
    }

    const matched = matchedEntries.map((e) => e.tx);
    const total = matchedEntries.reduce((s, e) => s + e.effectiveAmount, 0);
    const avg = matchedEntries.length > 0 ? total / matchedEntries.length : 0;
    const shareOfPeriodSpend =
      customType === 'Expense' && coreMetrics.totalExpense > 0
        ? (total / coreMetrics.totalExpense) * 100
        : null;

    const dailyMap: Record<string, number> = {};
    for (const entry of matchedEntries) {
      dailyMap[entry.tx.date] =
        (dailyMap[entry.tx.date] || 0) + entry.effectiveAmount;
    }
    const chartData = Object.entries(dailyMap)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, amount]) => {
        const [, mm, dd] = date.split('-');
        return { label: dd && mm ? `${dd}/${mm}` : date.slice(5), amount };
      });

    return { matched, total, avg, shareOfPeriodSpend, chartData };
  }, [
    periodTransactions,
    customType,
    customCategory,
    customPurchase,
    customPayment,
    coreMetrics.totalExpense,
  ]);

  const allCategoryNames = useMemo(() => {
    const set = new Set<string>();
    for (const c of categories) set.add(c.name);
    for (const t of transactions) {
      if (t.type === 'Transfer') continue;
      for (const alloc of getTransactionCategoryBreakdown(t)) {
        if (alloc.category && alloc.category !== 'Split') {
          set.add(alloc.category);
        }
      }
    }
    return Array.from(set).sort();
  }, [categories, transactions]);

  const periodContextLabel =
    dateRange.preset === 'all_time'
      ? 'All recorded transactions'
      : `${formatDisplayDate(dateRange.startDate, settings.dateFormat)}${
          dateRange.startDate !== dateRange.endDate
            ? ` – ${formatDisplayDate(dateRange.endDate, settings.dateFormat)}`
            : ''
        }`;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Analytics
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Live calculations from your Google Sheets workbook · {periodContextLabel}
        </p>
      </div>

      <DatePeriodBar value={dateRange} onChange={onDateRangeChange} />

      {/* One-Click Analytics View Switcher */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shrink-0">
          {(
            [
              { id: 'trends', label: 'Spending Trends' },
              { id: 'categories', label: 'Categories' },
              { id: 'need_want', label: 'Need vs Want' },
              { id: 'payments', label: 'Payment Methods' },
              { id: 'custom', label: 'Custom Analysis' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: SPENDING TRENDS & TIME-BASED */}
      {tab === 'trends' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total Expenses
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(coreMetrics.totalExpense, settings.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total Income
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrency(coreMetrics.totalIncome, settings.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Net Savings
              </p>
              <p
                className={`mt-1.5 font-mono text-xl font-bold tabular-nums ${
                  coreMetrics.netSavings >= 0
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatCurrency(coreMetrics.netSavings, settings.currency, {
                  showSign: true,
                })}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Avg Daily Spend
              </p>
              <p className="mt-1.5 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(coreMetrics.avgDaily, settings.currency)}
              </p>
            </div>
          </div>

          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Income vs Expenditure Trend
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {granularity === 'yearly'
                    ? 'All recorded years'
                    : periodContextLabel}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start">
                {(['daily', 'weekly', 'monthly', 'yearly'] as const).map(
                  (g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGranularity(g)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                        granularity === g
                          ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {g}
                    </button>
                  )
                )}
              </div>
            </div>

            {trendData.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                Not enough data in this period to plot a trend yet.
              </div>
            ) : (
              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={trendData}
                    margin={{ top: 8, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148,163,184,0.2)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                      tickFormatter={(v) =>
                        formatCurrency(Number(v), settings.currency, {
                          compact: true,
                        })
                      }
                    />
                    <Tooltip
                      formatter={(val: unknown) =>
                        formatCurrency(Number(val) || 0, settings.currency)
                      }
                      contentStyle={{
                        borderRadius: '12px',
                        border: '1px solid #E2E8F0',
                        fontSize: '12px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="income"
                      name="Income"
                      fill="#059669"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                    <Bar
                      dataKey="expense"
                      name="Expense"
                      fill="#0F172A"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={28}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Average Monthly Expenditure
              </p>
              <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(coreMetrics.avgMonthly, settings.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highest Spending Day
              </p>
              {coreMetrics.highestDay ? (
                <>
                  <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(coreMetrics.highestDay[1], settings.currency)}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {formatDisplayDate(
                      coreMetrics.highestDay[0],
                      settings.dateFormat
                    )}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-sm text-slate-400">No expenses yet</p>
              )}
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Highest Spending Month
              </p>
              {coreMetrics.highestMonth ? (
                <>
                  <p className="mt-1.5 font-mono text-lg font-bold text-slate-900 dark:text-white tabular-nums">
                    {formatCurrency(
                      coreMetrics.highestMonth[1],
                      settings.currency
                    )}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {coreMetrics.highestMonth[0]}
                  </p>
                </>
              ) : (
                <p className="mt-1.5 text-sm text-slate-400">No expenses yet</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CATEGORY ANALYSIS */}
      {tab === 'categories' && (
        <div className="space-y-6">
          {categoryStats.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No expense transactions recorded in this period.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Highest Spending Category
                  </p>
                  <p className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {categoryStats[0].name}
                  </p>
                  <p className="mt-0.5 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {formatCurrency(categoryStats[0].amount, settings.currency)} ·{' '}
                    {categoryStats[0].pct.toFixed(1)}% of spending
                  </p>
                </div>
                <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Lowest Spending Category
                  </p>
                  <p className="mt-1.5 font-display text-lg font-bold text-slate-900 dark:text-white">
                    {categoryStats[categoryStats.length - 1].name}
                  </p>
                  <p className="mt-0.5 text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {formatCurrency(
                      categoryStats[categoryStats.length - 1].amount,
                      settings.currency
                    )}{' '}
                    · {categoryStats[categoryStats.length - 1].pct.toFixed(1)}% of spending
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Category Share
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    {periodContextLabel}
                  </p>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={categoryStats}
                          dataKey="amount"
                          nameKey="name"
                          cx="50%"
                          cy="50%"
                          innerRadius={58}
                          outerRadius={92}
                          paddingAngle={2}
                        >
                          {categoryStats.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Pie>
                        <Tooltip
                          formatter={(val: unknown) =>
                            formatCurrency(Number(val) || 0, settings.currency)
                          }
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                </section>

                <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mb-4">
                    Category Breakdown
                  </h2>
                  <div className="space-y-3.5">
                    {categoryStats.map((c) => (
                      <div key={c.name} className="space-y-1.5">
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: c.color }}
                            />
                            <CategoryIcon
                              name={categoryIconMap[c.name]}
                              className="w-4 h-4 text-slate-500 shrink-0"
                            />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {c.name}
                            </span>
                            <span className="text-xs text-slate-400 shrink-0">
                              ({c.count})
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2.5 font-mono tabular-nums shrink-0">
                            <span className="text-xs text-slate-400">
                              {c.pct.toFixed(1)}%
                            </span>
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {formatCurrency(c.amount, settings.currency)}
                            </span>
                          </div>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(c.pct, 2)}%`,
                              backgroundColor: c.color,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Month-to-Month Category Comparison */}
              {categoryMonthComparison.length > 0 && (
                <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Month-over-Month Category Comparison
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      This month vs last month across top categories
                    </p>
                  </div>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={categoryMonthComparison}>
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="rgba(148,163,184,0.2)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="name"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={false}
                          tickLine={false}
                          width={54}
                          tickFormatter={(v) =>
                            formatCurrency(Number(v), settings.currency, {
                              compact: true,
                            })
                          }
                        />
                        <Tooltip
                          formatter={(val: unknown) =>
                            formatCurrency(Number(val) || 0, settings.currency)
                          }
                        />
                        <Legend wrapperStyle={{ fontSize: '12px' }} />
                        <Bar
                          dataKey="previous"
                          name="Last Month"
                          fill="#94A3B8"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={24}
                        />
                        <Bar
                          dataKey="current"
                          name="This Month"
                          fill="#0F766E"
                          radius={[4, 4, 0, 0]}
                          maxBarSize={24}
                        />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </section>
              )}

              {/* Per-Category Budget Tracking */}
              {categoryBudgetProgress.length > 0 && (
                <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Monthly Category Budgets
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {categoryBudgetProgress.map((b) => (
                      <div key={b.id} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {b.category}
                          </span>
                          <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
                            {formatCurrency(b.spent, settings.currency)} /{' '}
                            {formatCurrency(b.amount, settings.currency)}
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              b.pct >= 100
                                ? 'bg-red-600'
                                : b.pct >= 90
                                ? 'bg-amber-500'
                                : 'bg-teal-600'
                            }`}
                            style={{ width: `${Math.min(b.pct, 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* TAB 3: NEED VS WANT */}
      {tab === 'need_want' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                Total Needs · {needWantStats.needPct.toFixed(1)}%
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(needWantStats.need, settings.currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {needWantStats.needTxs.length} expense transaction
                {needWantStats.needTxs.length === 1 ? '' : 's'}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Total Wants · {needWantStats.wantPct.toFixed(1)}%
              </p>
              <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(needWantStats.want, settings.currency)}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {needWantStats.wantTxs.length} expense transaction
                {needWantStats.wantTxs.length === 1 ? '' : 's'}
              </p>
            </div>
          </div>

          {needWantStats.monthlyTrend.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Monthly Need vs Want Trend
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Track how discretionary Want spending changes month over month
                </p>
              </div>
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={needWantStats.monthlyTrend}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148,163,184,0.2)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={54}
                      tickFormatter={(v) =>
                        formatCurrency(Number(v), settings.currency, {
                          compact: true,
                        })
                      }
                    />
                    <Tooltip
                      formatter={(val: unknown) =>
                        formatCurrency(Number(val) || 0, settings.currency)
                      }
                    />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar
                      dataKey="Need"
                      stackId="a"
                      fill="#0F766E"
                      radius={[0, 0, 0, 0]}
                      maxBarSize={36}
                    />
                    <Bar
                      dataKey="Want"
                      stackId="a"
                      fill="#D97706"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          {/* Individual Contributing Transactions Drill-down */}
          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Contributing Transactions
              </h2>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setDrillPurchaseType('Need')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    drillPurchaseType === 'Need'
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Needs ({needWantStats.needTxs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDrillPurchaseType('Want')}
                  className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                    drillPurchaseType === 'Want'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Wants ({needWantStats.wantTxs.length})
                </button>
              </div>
            </div>

            {(drillPurchaseType === 'Need'
              ? needWantStats.needTxs
              : needWantStats.wantTxs
            ).length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No {drillPurchaseType} expenses in this period.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {(drillPurchaseType === 'Need'
                  ? needWantStats.needTxs
                  : needWantStats.wantTxs
                ).map((tx) => (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.description || tx.category}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.category} ·{' '}
                          {formatDisplayDate(tx.date, settings.dateFormat)} ·{' '}
                          {tx.paymentMethod}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {formatCurrency(tx.amount, settings.currency)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: PAYMENT METHOD ANALYSIS */}
      {tab === 'payments' && (
        <div className="space-y-6">
          {paymentMethodStats.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No expense transactions recorded in this period.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    Spending by Payment Method
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {periodContextLabel}
                  </p>
                </div>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={paymentMethodStats}
                      layout="vertical"
                      margin={{ left: 10, right: 16 }}
                    >
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke="rgba(148,163,184,0.2)"
                        horizontal={false}
                      />
                      <XAxis
                        type="number"
                        tick={{ fontSize: 11, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) =>
                          formatCurrency(Number(v), settings.currency, {
                            compact: true,
                          })
                        }
                      />
                      <YAxis
                        type="category"
                        dataKey="name"
                        width={90}
                        tick={{ fontSize: 12, fill: '#64748B' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(val: unknown) =>
                          formatCurrency(Number(val) || 0, settings.currency)
                        }
                      />
                      <Bar
                        dataKey="amount"
                        name="Spent"
                        fill="#0F766E"
                        radius={[0, 6, 6, 0]}
                        maxBarSize={28}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </section>

              <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Breakdown
                </h2>
                <div className="space-y-4">
                  {paymentMethodStats.map((m) => (
                    <div
                      key={m.name}
                      className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 last:border-0 last:pb-0"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {m.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {m.count} transaction{m.count === 1 ? '' : 's'} ·{' '}
                          {m.pct.toFixed(1)}%
                        </p>
                      </div>
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrency(m.amount, settings.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: CUSTOM COMBINED ANALYSIS */}
      {tab === 'custom' && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Custom Filter Explorer
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Combine category, Need/Want, payment method, and date range (e.g., Outdoor Food + Want + UPI).
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Type
                </label>
                <select
                  value={customType}
                  onChange={(e) =>
                    setCustomType(
                      e.target.value as 'Expense' | 'Income' | 'ALL'
                    )
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="Expense">Expenses</option>
                  <option value="Income">Income</option>
                  <option value="ALL">Expenses &amp; Income</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Category
                </label>
                <select
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All categories</option>
                  {allCategoryNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Purchase Type
                </label>
                <select
                  value={customPurchase}
                  onChange={(e) =>
                    setCustomPurchase(
                      e.target.value as 'ALL' | 'Need' | 'Want'
                    )
                  }
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">Any (Need or Want)</option>
                  <option value="Need">Need</option>
                  <option value="Want">Want</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Payment Method
                </label>
                <select
                  value={customPayment}
                  onChange={(e) => setCustomPayment(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="ALL">All payment methods</option>
                  {settings.paymentMethods.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          {/* Custom Summary KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Matching Total
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(customAnalysis.total, settings.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transactions
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {customAnalysis.matched.length}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Average Amount
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(customAnalysis.avg, settings.currency)}
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Share of Period Spend
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-teal-700 dark:text-teal-400 tabular-nums">
                {customAnalysis.shareOfPeriodSpend !== null
                  ? `${customAnalysis.shareOfPeriodSpend.toFixed(1)}%`
                  : '—'}
              </p>
            </div>
          </div>

          {customAnalysis.chartData.length > 0 && (
            <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 space-y-3">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Filtered Spending by Date
              </h3>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={customAnalysis.chartData}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(148,163,184,0.2)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                      width={52}
                      tickFormatter={(v) =>
                        formatCurrency(Number(v), settings.currency, {
                          compact: true,
                        })
                      }
                    />
                    <Tooltip
                      formatter={(val: unknown) =>
                        formatCurrency(Number(val) || 0, settings.currency)
                      }
                    />
                    <Bar
                      dataKey="amount"
                      name="Amount"
                      fill="#0F766E"
                      radius={[4, 4, 0, 0]}
                      maxBarSize={32}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          )}

          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Matching Transactions ({customAnalysis.matched.length})
              </h3>
            </div>
            {customAnalysis.matched.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No transactions match this filter combination.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {customAnalysis.matched.map((tx) => (
                  <li key={tx.id}>
                    <button
                      type="button"
                      onClick={() => onEditTransaction(tx)}
                      className="w-full px-5 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.description || tx.category}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {tx.category} ·{' '}
                          {formatDisplayDate(tx.date, settings.dateFormat)} ·{' '}
                          {formatDisplayTime(tx.time)} · {tx.paymentMethod}
                          {tx.purchaseType ? ` · ${tx.purchaseType}` : ''}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                        {formatCurrency(tx.amount, settings.currency)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
