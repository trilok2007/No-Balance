import React, { useMemo } from 'react';
import {
  Plus,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowLeftRight,
  AlertTriangle,
  ChevronRight,
  Wallet,
  Split,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Budget,
  Category,
  DateRangeFilter,
  Transaction,
} from '../types/finance';
import {
  computeAccountBalances,
  formatCurrency,
  formatDisplayDate,
  formatDisplayTime,
  getTransactionCategoryBreakdown,
  isDateInRange,
  toLocalDateString,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { DatePeriodBar } from './DatePeriodBar';
import { NavTab } from './AppShell';

interface DashboardViewProps {
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  settings: AppSettings;
  budgets: Budget[];
  dateRange: DateRangeFilter;
  onDateRangeChange: (next: DateRangeFilter) => void;
  onOpenAddTransaction: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onNavigate: (tab: NavTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  transactions,
  categories,
  accounts,
  settings,
  budgets,
  dateRange,
  onDateRangeChange,
  onOpenAddTransaction,
  onEditTransaction,
  onNavigate,
}) => {
  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) {
      map[c.name] = c.icon;
    }
    return map;
  }, [categories]);

  const accountBalances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.isActive),
    [accounts]
  );

  const currentTotalBalance = useMemo(
    () =>
      activeAccounts.reduce(
        (sum, acc) => sum + (accountBalances[acc.name] ?? acc.openingBalance),
        0
      ),
    [activeAccounts, accountBalances]
  );

  const periodTransactions = useMemo(
    () => transactions.filter((t) => isDateInRange(t.date, dateRange)),
    [transactions, dateRange]
  );

  const { periodIncome, periodExpense, needTotal, wantTotal, categoryTotals } =
    useMemo(() => {
      let inc = 0;
      let exp = 0;
      let need = 0;
      let want = 0;
      const byCat: Record<string, number> = {};

      for (const tx of periodTransactions) {
        if (tx.type === 'Income') {
          inc += tx.amount;
        } else if (tx.type === 'Expense') {
          exp += tx.amount;
          if (tx.purchaseType === 'Need') need += tx.amount;
          else want += tx.amount;
          for (const alloc of getTransactionCategoryBreakdown(tx)) {
            byCat[alloc.category] = (byCat[alloc.category] || 0) + alloc.amount;
          }
        }
      }

      const sortedCats = Object.entries(byCat)
        .map(([name, amount]) => ({
          name,
          amount,
          pct: exp > 0 ? (amount / exp) * 100 : 0,
        }))
        .sort((a, b) => b.amount - a.amount);

      return {
        periodIncome: inc,
        periodExpense: exp,
        needTotal: need,
        wantTotal: want,
        categoryTotals: sortedCats,
      };
    }, [periodTransactions]);

  const { todayExpense, thisMonthExpense } = useMemo(() => {
    const now = new Date();
    const todayStr = toLocalDateString(now);
    const monthPrefix = todayStr.slice(0, 7); // YYYY-MM

    let todaySum = 0;
    let monthSum = 0;
    for (const tx of transactions) {
      if (tx.type !== 'Expense') continue;
      if (tx.date === todayStr) todaySum += tx.amount;
      if (tx.date.startsWith(monthPrefix)) monthSum += tx.amount;
    }
    return { todayExpense: todaySum, thisMonthExpense: monthSum };
  }, [transactions]);

  const monthlyBudget = useMemo(() => {
    const overallBudget = budgets.find(
      (b) => b.category === 'OVERALL' && b.period === 'Monthly'
    );
    return overallBudget?.amount || settings.monthlyBudget || 0;
  }, [budgets, settings.monthlyBudget]);

  const budgetUtilizationPct =
    monthlyBudget > 0 ? (thisMonthExpense / monthlyBudget) * 100 : 0;
  const remainingBudget = monthlyBudget - thisMonthExpense;

  const budgetAlertState = useMemo(() => {
    if (!settings.budgetAlerts.enabled || monthlyBudget <= 0) return null;
    if (budgetUtilizationPct >= settings.budgetAlerts.exceeded) {
      return {
        level: 'exceeded' as const,
        label: `Monthly budget exceeded (${budgetUtilizationPct.toFixed(0)}% used)`,
      };
    }
    if (budgetUtilizationPct >= settings.budgetAlerts.critical) {
      return {
        level: 'critical' as const,
        label: `${budgetUtilizationPct.toFixed(0)}% of monthly budget used`,
      };
    }
    if (budgetUtilizationPct >= settings.budgetAlerts.warning) {
      return {
        level: 'warning' as const,
        label: `${budgetUtilizationPct.toFixed(0)}% of monthly budget used`,
      };
    }
    return null;
  }, [budgetUtilizationPct, monthlyBudget, settings.budgetAlerts]);

  const recentTransactions = periodTransactions.slice(0, 6);
  const needPct = periodExpense > 0 ? (needTotal / periodExpense) * 100 : 0;
  const wantPct = periodExpense > 0 ? (wantTotal / periodExpense) * 100 : 0;

  return (
    <div className="space-y-6">
      {/* Top Heading & Period Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Overview
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {dateRange.preset === 'all_time'
              ? 'All recorded transactions'
              : `${formatDisplayDate(dateRange.startDate, settings.dateFormat)}${
                  dateRange.startDate !== dateRange.endDate
                    ? ` – ${formatDisplayDate(dateRange.endDate, settings.dateFormat)}`
                    : ''
                }`}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddTransaction}
          className="hidden sm:inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Expense</span>
        </button>
      </div>

      <DatePeriodBar value={dateRange} onChange={onDateRangeChange} />

      {/* Budget Alert Banner (Non-blocking) */}
      {budgetAlertState && (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-xs ${
            budgetAlertState.level === 'exceeded'
              ? 'border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200'
              : 'border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{budgetAlertState.label}</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            Adjust Budget
          </button>
        </div>
      )}

      {/* Primary Balance + Period Flow Section */}
      <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-3">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Current Balance
            </p>
            <p className="font-mono text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
              {formatCurrency(currentTotalBalance, settings.currency)}
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500 dark:text-slate-400">
              {activeAccounts.map((acc, idx) => (
                <React.Fragment key={acc.id}>
                  {idx > 0 && <span aria-hidden="true">·</span>}
                  <span>
                    {acc.name}:{' '}
                    <strong className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
                      {formatCurrency(
                        accountBalances[acc.name] ?? acc.openingBalance,
                        settings.currency
                      )}
                    </strong>
                  </span>
                </React.Fragment>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4 pt-4 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 lg:pl-6">
            <div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Period Income</span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatCurrency(periodIncome, settings.currency)}
              </p>
            </div>
            <div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <ArrowUpRight className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                <span>Period Expenses</span>
              </div>
              <p className="mt-1.5 font-mono text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(periodExpense, settings.currency)}
              </p>
            </div>
            <div className="col-span-2 pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Net Cashflow (Selected Period)
              </span>
              <span
                className={`font-mono font-semibold tabular-nums ${
                  periodIncome - periodExpense >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formatCurrency(periodIncome - periodExpense, settings.currency, {
                  showSign: true,
                })}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Today, Monthly Spend, and Monthly Budget Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Today&apos;s Expenditure
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(todayExpense, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Local date · {formatDisplayDate(toLocalDateString(), settings.dateFormat)}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Monthly Expenditure
          </p>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(thisMonthExpense, settings.currency)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {new Date().toLocaleDateString('en-US', {
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Monthly Budget
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
            >
              {monthlyBudget > 0 ? 'Manage' : 'Set Budget'}
            </button>
          </div>
          {monthlyBudget > 0 ? (
            <>
              <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
                {formatCurrency(Math.max(remainingBudget, 0), settings.currency)}
                <span className="ml-1.5 text-xs font-sans font-normal text-slate-500 dark:text-slate-400">
                  {remainingBudget >= 0 ? 'left' : 'over'}
                </span>
              </p>
              <div className="mt-3 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetUtilizationPct >= 100
                      ? 'bg-red-600'
                      : budgetUtilizationPct >= 90
                      ? 'bg-amber-500'
                      : 'bg-teal-600'
                  }`}
                  style={{ width: `${Math.min(budgetUtilizationPct, 100)}%` }}
                />
              </div>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {budgetUtilizationPct.toFixed(0)}% of{' '}
                {formatCurrency(monthlyBudget, settings.currency)}
              </p>
            </>
          ) : (
            <div className="mt-2">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No monthly limit set
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Set a budget in Settings to track utilization and alerts.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Main Content Split: Category Breakdown + Need vs Want */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Category Breakdown */}
        <div className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Spending by Category
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              <span>Full Analytics</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {categoryTotals.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No expenses recorded for this period.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {categoryTotals.slice(0, 6).map((item) => (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        <CategoryIcon
                          name={categoryIconMap[item.name]}
                          className="w-4 h-4"
                        />
                      </span>
                      <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                        {item.name}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2.5 shrink-0 font-mono tabular-nums">
                      <span className="text-xs text-slate-400 dark:text-slate-500">
                        {item.pct.toFixed(0)}%
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-white">
                        {formatCurrency(item.amount, settings.currency)}
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-slate-900 dark:bg-teal-500"
                      style={{ width: `${Math.max(item.pct, 2)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Need vs Want Breakdown */}
        <div className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Need vs Want
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                <span>Compare</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {periodExpense === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Classify expenses as Needs or Wants to see your split here.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Split Progress Bar */}
                <div className="h-3 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
                  <div
                    className="h-full bg-teal-600 dark:bg-teal-500 transition-all"
                    style={{ width: `${needPct}%` }}
                    title={`Need: ${needPct.toFixed(1)}%`}
                  />
                  <div
                    className="h-full bg-amber-500 dark:bg-amber-400 transition-all"
                    style={{ width: `${wantPct}%` }}
                    title={`Want: ${wantPct.toFixed(1)}%`}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4 pt-1">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-teal-700 dark:text-teal-400">
                      Needs · {needPct.toFixed(0)}%
                    </p>
                    <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(needTotal, settings.currency)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Essential spending
                    </p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
                      Wants · {wantPct.toFixed(0)}%
                    </p>
                    <p className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(wantTotal, settings.currency)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Discretionary spending
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {periodExpense > 0 && (
            <p className="mt-6 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {wantPct > 50
                ? `Wants make up ${wantPct.toFixed(0)}% of your spending in this period.`
                : `Essential Needs account for ${needPct.toFixed(0)}% of your spending in this period.`}
            </p>
          )}
        </div>
      </section>

      {/* Recent Transactions */}
      <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Recent Transactions
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('history')}
            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
          >
            <span>View All</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {transactions.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-500 dark:text-slate-400">
              <Wallet className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Your ledger is ready
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                Record your first daily expense, income, or account transfer. Every entry syncs straight to your Google Sheet.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAddTransaction}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Record First Expense</span>
            </button>
          </div>
        ) : recentTransactions.length === 0 ? (
          <div className="px-6 py-10 text-center space-y-2">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No transactions found in the selected date period.
            </p>
            <button
              type="button"
              onClick={onOpenAddTransaction}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
            >
              + Add an expense
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {recentTransactions.map((tx) => (
              <li key={tx.id}>
                <button
                  type="button"
                  onClick={() => onEditTransaction(tx)}
                  className="w-full px-5 sm:px-6 py-3.5 flex items-center justify-between gap-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors min-h-[64px]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center ${
                        tx.type === 'Income'
                          ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400'
                          : tx.type === 'Transfer'
                          ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-400'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {tx.type === 'Transfer' ? (
                        <ArrowLeftRight className="w-4 h-4" />
                      ) : tx.categorySplits && tx.categorySplits.length > 0 ? (
                        <Split className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                      ) : (
                        <CategoryIcon
                          name={categoryIconMap[tx.category]}
                          className="w-4 h-4"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {tx.type === 'Transfer'
                          ? `${tx.fromAccount} → ${tx.toAccount}`
                          : tx.description ||
                            (tx.categorySplits && tx.categorySplits.length > 0
                              ? `Split (${tx.categorySplits.length} categories)`
                              : tx.category)}
                      </p>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{formatDisplayDate(tx.date, settings.dateFormat)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatDisplayTime(tx.time)}</span>
                        {tx.type !== 'Transfer' && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{tx.paymentMethod}</span>
                          </>
                        )}
                        {tx.type === 'Expense' && tx.purchaseType && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={
                                tx.purchaseType === 'Need'
                                  ? 'text-teal-700 dark:text-teal-400 font-medium'
                                  : 'text-amber-700 dark:text-amber-400 font-medium'
                              }
                            >
                              {tx.purchaseType}
                            </span>
                          </>
                        )}
                        {tx.isOfflineDraft && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-700 dark:text-amber-400 font-medium">
                              Unsynced draft
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`font-mono text-sm font-semibold tabular-nums shrink-0 ${
                      tx.type === 'Income'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : tx.type === 'Transfer'
                        ? 'text-indigo-700 dark:text-indigo-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {tx.type === 'Income' ? '+' : tx.type === 'Expense' ? '-' : ''}
                    {formatCurrency(tx.amount, settings.currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
