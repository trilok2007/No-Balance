import React, { useMemo, useRef, useState } from 'react';
import {
  Search,
  SlidersHorizontal,
  MoreVertical,
  Pencil,
  Trash2,
  ArrowLeftRight,
  X,
  Plus,
  Split,
  Users,
  Share2,
} from 'lucide-react';
import {
  AmountSplitParticipant,
  AppSettings,
  Category,
  DateRangeFilter,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  formatCurrency,
  formatDisplayTime,
  formatGroupDateLabel,
  getPresetDateRange,
  getTransactionCategoryBreakdown,
  isDateInRange,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { DatePeriodBar } from './DatePeriodBar';

interface HistoryViewProps {
  transactions: Transaction[];
  categories: Category[];
  settings: AppSettings;
  dateRange: DateRangeFilter;
  onDateRangeChange: (next: DateRangeFilter) => void;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onOpenAddTransaction: () => void;
  onShareSplitTransaction: (payload: {
    totalAmount: number;
    participants: AmountSplitParticipant[];
  }) => void;
}

const PAGE_SIZE = 35;

export const HistoryView: React.FC<HistoryViewProps> = ({
  transactions,
  categories,
  settings,
  dateRange,
  onDateRangeChange,
  onEditTransaction,
  onDeleteTransaction,
  onOpenAddTransaction,
  onShareSplitTransaction,
}) => {
  const [search, setSearch] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [typeFilter, setTypeFilter] = useState<'ALL' | TransactionType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [paymentFilter, setPaymentFilter] = useState<string>('ALL');
  const [purchaseFilter, setPurchaseFilter] = useState<'ALL' | 'Need' | 'Want'>(
    'ALL'
  );
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [actionSheetTx, setActionSheetTx] = useState<Transaction | null>(null);

  const longPressTimerRef = useRef<number | null>(null);

  const categoryIconMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) {
      map[c.name] = c.icon;
    }
    return map;
  }, [categories]);

  const allCategoryNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of categories) names.add(c.name);
    for (const t of transactions) {
      if (t.type === 'Transfer') continue;
      for (const alloc of getTransactionCategoryBreakdown(t)) {
        if (alloc.category && alloc.category !== 'Split') {
          names.add(alloc.category);
        }
      }
    }
    return Array.from(names).sort();
  }, [categories, transactions]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (typeFilter !== 'ALL') count++;
    if (categoryFilter !== 'ALL') count++;
    if (paymentFilter !== 'ALL') count++;
    if (purchaseFilter !== 'ALL') count++;
    if (minAmount.trim()) count++;
    if (maxAmount.trim()) count++;
    return count;
  }, [
    typeFilter,
    categoryFilter,
    paymentFilter,
    purchaseFilter,
    minAmount,
    maxAmount,
  ]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minVal = minAmount.trim() ? parseFloat(minAmount) : null;
    const maxVal = maxAmount.trim() ? parseFloat(maxAmount) : null;

    return transactions.filter((tx) => {
      if (!isDateInRange(tx.date, dateRange)) return false;
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'ALL') {
        const matchesCat =
          tx.category === categoryFilter ||
          Boolean(
            tx.categorySplits?.some((s) => s.category === categoryFilter)
          );
        if (!matchesCat) return false;
      }
      if (paymentFilter !== 'ALL' && tx.paymentMethod !== paymentFilter)
        return false;
      if (purchaseFilter !== 'ALL' && tx.purchaseType !== purchaseFilter)
        return false;
      if (minVal !== null && !Number.isNaN(minVal) && tx.amount < minVal)
        return false;
      if (maxVal !== null && !Number.isNaN(maxVal) && tx.amount > maxVal)
        return false;

      if (q) {
        const splitTexts = [
          ...(tx.categorySplits || []).map(
            (s) => `${s.category} ${s.description || ''}`
          ),
          ...(tx.amountSplits || []).map((p) => p.name),
        ];
        const haystack = [
          tx.description,
          tx.category,
          tx.paymentMethod,
          tx.notes,
          tx.fromAccount,
          tx.toAccount,
          tx.purchaseType,
          ...splitTexts,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    transactions,
    dateRange,
    typeFilter,
    categoryFilter,
    paymentFilter,
    purchaseFilter,
    minAmount,
    maxAmount,
    search,
  ]);

  const summary = useMemo(() => {
    let exp = 0;
    let inc = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'Expense') exp += tx.amount;
      else if (tx.type === 'Income') inc += tx.amount;
    }
    return { exp, inc, count: filteredTransactions.length };
  }, [filteredTransactions]);

  const paginated = filteredTransactions.slice(0, visibleCount);

  const groupedByDate = useMemo(() => {
    const groups: Array<{
      date: string;
      items: Transaction[];
      dayExpense: number;
      dayIncome: number;
    }> = [];

    const map = new Map<
      string,
      { date: string; items: Transaction[]; dayExpense: number; dayIncome: number }
    >();

    for (const tx of paginated) {
      let group = map.get(tx.date);
      if (!group) {
        group = { date: tx.date, items: [], dayExpense: 0, dayIncome: 0 };
        map.set(tx.date, group);
        groups.push(group);
      }
      group.items.push(tx);
      if (tx.type === 'Expense') group.dayExpense += tx.amount;
      else if (tx.type === 'Income') group.dayIncome += tx.amount;
    }

    return groups;
  }, [paginated]);

  const clearAllFilters = () => {
    setTypeFilter('ALL');
    setCategoryFilter('ALL');
    setPaymentFilter('ALL');
    setPurchaseFilter('ALL');
    setMinAmount('');
    setMaxAmount('');
    setSearch('');
  };

  const startLongPress = (tx: Transaction) => {
    if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = window.setTimeout(() => {
      setActionSheetTx(tx);
    }, 480);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Transaction History
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.count} transaction{summary.count === 1 ? '' : 's'} · Expenses{' '}
            <span className="font-mono font-medium text-slate-800 dark:text-slate-200 tabular-nums">
              {formatCurrency(summary.exp, settings.currency)}
            </span>{' '}
            · Income{' '}
            <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400 tabular-nums">
              {formatCurrency(summary.inc, settings.currency)}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenAddTransaction}
          className="hidden sm:inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-slate-900 dark:bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Entry</span>
        </button>
      </div>

      {/* Extended Date Filter */}
      <DatePeriodBar
        value={dateRange}
        onChange={onDateRangeChange}
        extendedPresets
      />

      {/* Search & Filter Toggle */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Search description, category, notes, payment method…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] pl-10 pr-4 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-teal-500"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowFilters((v) => !v)}
          className={`min-h-[44px] px-3.5 rounded-xl border inline-flex items-center gap-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            showFilters || activeFilterCount > 0
              ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
              : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
        </button>
      </div>

      {/* Expandable Filters Panel */}
      {showFilters && (
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Transaction Type
              </label>
              <select
                value={typeFilter}
                onChange={(e) =>
                  setTypeFilter(e.target.value as 'ALL' | TransactionType)
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All types</option>
                <option value="Expense">Expenses</option>
                <option value="Income">Income</option>
                <option value="Transfer">Transfers</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Category
              </label>
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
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
                Payment Method
              </label>
              <select
                value={paymentFilter}
                onChange={(e) => setPaymentFilter(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">All payment methods</option>
                {settings.paymentMethods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Purchase Type
              </label>
              <select
                value={purchaseFilter}
                onChange={(e) =>
                  setPurchaseFilter(e.target.value as 'ALL' | 'Need' | 'Want')
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">Need &amp; Want</option>
                <option value="Need">Need only</option>
                <option value="Want">Want only</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Min Amount
              </label>
              <input
                type="number"
                inputMode="decimal"
                placeholder="0"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Max Amount
              </label>
              <input
                type="number"
                inputMode="decimal"
                placeholder="Any"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {activeFilterCount > 0 && (
            <div className="flex justify-end pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline"
              >
                Reset all filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* Grouped Chronological List */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 px-6 py-12 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
            No matching transactions
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {transactions.length > 0
              ? `You have ${transactions.length} recorded transaction${
                  transactions.length === 1 ? '' : 's'
                } outside the active date range or filters.`
              : 'Record your first expense, income, or transfer to see it here.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            {transactions.length > 0 && dateRange.preset !== 'all_time' && (
              <button
                type="button"
                onClick={() => onDateRangeChange(getPresetDateRange('all_time'))}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-teal-600 text-xs font-medium text-white hover:bg-slate-800 dark:hover:bg-teal-500"
              >
                Show All Time
              </button>
            )}
            {(activeFilterCount > 0 || search) && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Clear filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByDate.map((group) => (
            <section
              key={group.date}
              className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-2.5 bg-slate-50/80 dark:bg-slate-900/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {formatGroupDateLabel(group.date, settings.dateFormat)}
                </h2>
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {group.dayIncome > 0 && (
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{formatCurrency(group.dayIncome, settings.currency)}
                    </span>
                  )}
                  {group.dayExpense > 0 && (
                    <span>
                      -{formatCurrency(group.dayExpense, settings.currency)}
                    </span>
                  )}
                </div>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {group.items.map((tx) => (
                  <li
                    key={tx.id}
                    onTouchStart={() => startLongPress(tx)}
                    onTouchEnd={cancelLongPress}
                    onTouchMove={cancelLongPress}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setActionSheetTx(tx);
                    }}
                    className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 flex-1">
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

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {tx.type === 'Transfer'
                            ? `${tx.fromAccount} → ${tx.toAccount}`
                            : tx.description ||
                              (tx.categorySplits && tx.categorySplits.length > 0
                                ? `Split (${tx.categorySplits.length} categories)`
                                : tx.category)}
                        </p>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500 dark:text-slate-400">
                          {tx.description &&
                            tx.type !== 'Transfer' &&
                            !(tx.categorySplits && tx.categorySplits.length > 0) && (
                              <>
                                <span>{tx.category}</span>
                                <span aria-hidden="true">·</span>
                              </>
                            )}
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

                        {/* Category Split Breakdown Summary */}
                        {tx.categorySplits && tx.categorySplits.length > 0 && (
                          <p className="mt-1 text-[11px] text-teal-700 dark:text-teal-400 leading-relaxed">
                            {tx.categorySplits
                              .map(
                                (s) =>
                                  `${s.category} ${formatCurrency(
                                    s.amount,
                                    settings.currency
                                  )}`
                              )
                              .join(' · ')}
                          </p>
                        )}

                        {/* Group Payment Split Summary */}
                        {tx.amountSplits && tx.amountSplits.length > 0 && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-indigo-600 dark:text-indigo-400">
                            <Users className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              Split:{' '}
                              {tx.amountSplits
                                .map(
                                  (p) =>
                                    `${p.name} ${formatCurrency(
                                      p.amount,
                                      settings.currency
                                    )}`
                                )
                                .join(', ')}
                            </span>
                          </p>
                        )}

                        {tx.notes && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {tx.notes}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-mono text-sm font-semibold tabular-nums ${
                          tx.type === 'Income'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : tx.type === 'Transfer'
                            ? 'text-indigo-700 dark:text-indigo-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {tx.type === 'Income'
                          ? '+'
                          : tx.type === 'Expense'
                          ? '-'
                          : ''}
                        {formatCurrency(tx.amount, settings.currency)}
                      </span>

                      {/* Desktop Explicit Share (if Split Amount), Edit & Delete */}
                      <div className="hidden sm:flex items-center gap-1 ml-1">
                        {tx.amountSplits && tx.amountSplits.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              onShareSplitTransaction({
                                totalAmount: tx.amount,
                                participants: tx.amountSplits!,
                              })
                            }
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors"
                            aria-label="Share Group Payment"
                            title="Share Group Payment"
                          >
                            <Share2 className="w-4 h-4" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onEditTransaction(tx)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                          aria-label="Edit transaction"
                          title="Edit"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors"
                          aria-label="Delete transaction"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Mobile Obvious Three-Dot Menu (in addition to long-press) */}
                      <button
                        type="button"
                        onClick={() => setActionSheetTx(tx)}
                        className="sm:hidden min-h-[44px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                        aria-label="Transaction actions"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {filteredTransactions.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((n) => n + PAGE_SIZE)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Load more ({filteredTransactions.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* Mobile Action Sheet (triggered by three-dot button or long-press) */}
      {actionSheetTx && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setActionSheetTx(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4 space-y-2 shadow-xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-2 pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {actionSheetTx.type === 'Transfer'
                    ? `${actionSheetTx.fromAccount} → ${actionSheetTx.toAccount}`
                    : actionSheetTx.description || actionSheetTx.category}
                </p>
                <p className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatCurrency(actionSheetTx.amount, settings.currency)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionSheetTx(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400"
                aria-label="Close actions"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {actionSheetTx.amountSplits && actionSheetTx.amountSplits.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const target = actionSheetTx;
                  setActionSheetTx(null);
                  onShareSplitTransaction({
                    totalAmount: target.amount,
                    participants: target.amountSplits!,
                  });
                }}
                className="w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <Share2 className="w-4 h-4" />
                <span>Share Group Payment</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const target = actionSheetTx;
                setActionSheetTx(null);
                onEditTransaction(target);
              }}
              className="w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Pencil className="w-4 h-4 text-slate-500" />
              <span>Edit Transaction</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const target = actionSheetTx;
                setActionSheetTx(null);
                onDeleteTransaction(target);
              }}
              className="w-full min-h-[48px] px-4 rounded-xl flex items-center gap-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Transaction</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
