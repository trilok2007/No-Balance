import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  CheckCircle2,
  Circle,
  Users,
  HandCoins,
  Pencil,
  Trash2,
  Share2,
  X,
  Check,
  Loader2,
  Info,
} from 'lucide-react';
import {
  AmountSplitParticipant,
  AppSettings,
  Receivable,
  Transaction,
} from '../types/finance';
import {
  formatCurrency,
  formatDisplayDate,
  generateId,
  getCurrencySymbol,
  roundCurrency,
  toLocalDateString,
} from '../utils/format';
import { DateInputDDMMYYYY } from './DateInputDDMMYYYY';

interface MoneyReceivedViewProps {
  receivables: Receivable[];
  transactions: Transaction[];
  settings: AppSettings;
  isOnline: boolean;
  onToggleStatus: (receivable: Receivable) => Promise<void>;
  onSaveManualReceivable: (
    receivable: Receivable,
    isEdit: boolean
  ) => Promise<void>;
  onDeleteReceivable: (receivable: Receivable) => void;
  onShareSplitTransaction: (payload: {
    totalAmount: number;
    participants: AmountSplitParticipant[];
  }) => void;
}

type StatusFilter = 'All' | 'Pending' | 'Received';

export const MoneyReceivedView: React.FC<MoneyReceivedViewProps> = ({
  receivables,
  transactions,
  settings,
  isOnline,
  onToggleStatus,
  onSaveManualReceivable,
  onDeleteReceivable,
  onShareSplitTransaction,
}) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [togglingId, setTogglingId] = useState<string | null>(null);

  // Manual Receivable Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<Receivable | null>(null);
  const [personName, setPersonName] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [dateGiven, setDateGiven] = useState(() => toLocalDateString());
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const txById = useMemo(() => {
    const map = new Map<string, Transaction>();
    for (const tx of transactions) {
      map.set(tx.id, tx);
    }
    return map;
  }, [transactions]);

  const summary = useMemo(() => {
    let received = 0;
    let pending = 0;
    let pendingCount = 0;
    let receivedCount = 0;
    for (const r of receivables) {
      const amt = Number(r.amount) || 0;
      if (r.status === 'Received') {
        received += amt;
        receivedCount += 1;
      } else {
        pending += amt;
        pendingCount += 1;
      }
    }
    received = roundCurrency(received);
    pending = roundCurrency(pending);
    return {
      total: roundCurrency(received + pending),
      received,
      pending,
      pendingCount,
      receivedCount,
    };
  }, [receivables]);

  const filteredReceivables = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return receivables
      .filter((r) => {
        if (statusFilter !== 'All' && r.status !== statusFilter) return false;
        if (!q) return true;
        return (
          r.personName.toLowerCase().includes(q) ||
          r.transactionLabel.toLowerCase().includes(q) ||
          r.note.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        // Show Pending first when viewing All, then most recent date
        if (statusFilter === 'All' && a.status !== b.status) {
          return a.status === 'Pending' ? -1 : 1;
        }
        const dateCmp = b.date.localeCompare(a.date);
        if (dateCmp !== 0) return dateCmp;
        return b.createdAt.localeCompare(a.createdAt);
      });
  }, [receivables, statusFilter, searchQuery]);

  const openAddManualModal = () => {
    setEditingEntry(null);
    setPersonName('');
    setAmountStr('');
    setDateGiven(toLocalDateString());
    setNote('');
    setFormError(null);
    setModalOpen(true);
  };

  const openEditManualModal = (entry: Receivable) => {
    setEditingEntry(entry);
    setPersonName(entry.personName);
    setAmountStr(String(entry.amount));
    setDateGiven(entry.date || toLocalDateString());
    setNote(entry.note || '');
    setFormError(null);
    setModalOpen(true);
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = personName.trim();
    const parsedAmt = parseFloat(amountStr);
    if (!trimmedName) {
      setFormError("Please enter the person's name.");
      return;
    }
    if (Number.isNaN(parsedAmt) || parsedAmt <= 0) {
      setFormError('Please enter a valid amount greater than zero.');
      return;
    }
    if (!dateGiven) {
      setFormError('Please select a valid date.');
      return;
    }

    const nowIso = new Date().toISOString();
    const entry: Receivable = editingEntry
      ? {
          ...editingEntry,
          personName: trimmedName,
          amount: roundCurrency(parsedAmt),
          date: dateGiven,
          note: note.trim(),
          updatedAt: nowIso,
        }
      : {
          id: generateId('rcv'),
          source: 'Manual',
          transactionId: '',
          transactionLabel: '',
          personName: trimmedName,
          amount: roundCurrency(parsedAmt),
          date: dateGiven,
          status: 'Pending',
          note: note.trim(),
          receivedAt: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

    setSaving(true);
    setFormError(null);
    try {
      await onSaveManualReceivable(entry, Boolean(editingEntry));
      setModalOpen(false);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Could not save entry.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (entry: Receivable) => {
    if (!isOnline || togglingId) return;
    setTogglingId(entry.id);
    try {
      await onToggleStatus(entry);
    } finally {
      setTogglingId(null);
    }
  };

  const currencySym = getCurrencySymbol(settings.currency);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
            Money Received
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Track group expense shares and money lent personally — separate from spending &amp; income.
          </p>
        </div>

        <button
          type="button"
          disabled={!isOnline}
          onClick={openAddManualModal}
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:bg-slate-800 dark:hover:bg-teal-500 transition-colors disabled:opacity-40 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add Money to Receive</span>
        </button>
      </div>

      {/* 3-Card Summary Dashboard */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Total to Receive
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatCurrency(summary.total, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {receivables.length} total entr{receivables.length === 1 ? 'y' : 'ies'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
            Received
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
            {formatCurrency(summary.received, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.receivedCount} settled
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-4">
          <p className="text-xs font-medium text-amber-700 dark:text-amber-400">
            Pending
          </p>
          <p className="mt-1.5 font-mono text-2xl font-bold text-amber-700 dark:text-amber-400 tabular-nums">
            {formatCurrency(summary.pending, settings.currency)}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">
            {summary.pendingCount} awaiting payment
          </p>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 self-start">
          {(['All', 'Pending', 'Received'] as StatusFilter[]).map((tab) => {
            const active = statusFilter === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by person, expense, or note…"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#131924] pl-9 pr-3 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
          />
        </div>
      </div>

      {/* Receivables List */}
      {filteredReceivables.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-10 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 mx-auto flex items-center justify-center">
            <HandCoins className="w-5 h-5" />
          </div>
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            {receivables.length === 0
              ? 'No money to receive yet'
              : 'No matching entries found'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            {receivables.length === 0
              ? 'Enable "Split Amount" when recording a group expense, or click "Add Money to Receive" to track money lent personally.'
              : 'Try changing the status filter or search term.'}
          </p>
        </div>
      ) : (
        <div className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden">
          {filteredReceivables.map((entry) => {
            const isReceived = entry.status === 'Received';
            const parentTx = entry.transactionId
              ? txById.get(entry.transactionId)
              : undefined;
            const isBusy = togglingId === entry.id;

            return (
              <div
                key={entry.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {/* Status Toggle Checkbox */}
                  <button
                    type="button"
                    disabled={!isOnline || isBusy}
                    onClick={() => void handleToggle(entry)}
                    aria-label={
                      isReceived
                        ? `Mark ${entry.personName} as Pending`
                        : `Mark ${entry.personName} as Received`
                    }
                    className={`mt-0.5 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl transition-colors shrink-0 disabled:opacity-50 ${
                      isReceived
                        ? 'text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                        : 'text-slate-400 hover:text-emerald-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isBusy ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : isReceived ? (
                      <CheckCircle2 className="w-5 h-5" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={`text-sm font-semibold truncate ${
                          isReceived
                            ? 'text-slate-500 dark:text-slate-400 line-through decoration-slate-300 dark:decoration-slate-600'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {entry.personName}
                      </span>
                      <span className="text-slate-300 dark:text-slate-700">·</span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        {entry.source === 'Split' ? (
                          <>
                            <Users className="w-3 h-3 text-indigo-500" />
                            <span>Group Expense</span>
                          </>
                        ) : (
                          <>
                            <HandCoins className="w-3 h-3 text-teal-600" />
                            <span>Personal Loan</span>
                          </>
                        )}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono tabular-nums">
                        {formatDisplayDate(entry.date, settings.dateFormat)}
                      </span>
                      {entry.source === 'Split' && entry.transactionLabel && (
                        <>
                          <span>·</span>
                          <span className="truncate max-w-[240px]">
                            {entry.transactionLabel}
                          </span>
                        </>
                      )}
                      {entry.note && (
                        <>
                          <span>·</span>
                          <span className="truncate max-w-[260px] italic">
                            {entry.note}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Amount + Status Toggle + Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-3 pl-12 sm:pl-0 shrink-0">
                  <div className="text-left sm:text-right">
                    <p
                      className={`font-mono text-base font-bold tabular-nums ${
                        isReceived
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-900 dark:text-white'
                      }`}
                    >
                      {formatCurrency(entry.amount, settings.currency)}
                    </p>
                    <p
                      className={`text-[11px] font-medium ${
                        isReceived
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {isReceived ? 'Received' : 'Pending'}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    {entry.source === 'Split' &&
                      parentTx?.amountSplits &&
                      parentTx.amountSplits.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            onShareSplitTransaction({
                              totalAmount: parentTx.amount,
                              participants: parentTx.amountSplits!,
                            })
                          }
                          title="Share Group Payment"
                          aria-label="Share Group Payment"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                      )}

                    {entry.source === 'Manual' && (
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => openEditManualModal(entry)}
                        title="Edit entry"
                        aria-label="Edit entry"
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => onDeleteReceivable(entry)}
                      title="Delete entry"
                      aria-label="Delete entry"
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subtle Accounting Clarity Footnote */}
      <div className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
        <Info className="w-4 h-4 shrink-0 mt-0.5 text-slate-400" />
        <span>
          Marking a payment as Received updates your Money Received tracker only and never alters your recorded expenses, income, or account balances.
        </span>
      </div>

      {/* Add / Edit Manual Receivable Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-rcv-title"
        >
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <h2
                id="manual-rcv-title"
                className="font-display text-sm font-bold text-slate-900 dark:text-white"
              >
                {editingEntry ? 'Edit Money to Receive' : 'Add Money to Receive'}
              </h2>
              <button
                type="button"
                disabled={saving}
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveManual(e)}
              className="p-5 space-y-4"
            >
              <div className="space-y-1.5">
                <label
                  htmlFor="rcv-person"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Person&apos;s Name
                </label>
                <input
                  id="rcv-person"
                  type="text"
                  autoFocus
                  maxLength={60}
                  placeholder="e.g., Rahul, Priya"
                  value={personName}
                  onChange={(e) => {
                    setPersonName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="rcv-amount"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Amount
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-mono text-slate-400">
                      {currencySym}
                    </span>
                    <input
                      id="rcv-amount"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0.01"
                      placeholder="0.00"
                      value={amountStr}
                      onChange={(e) => {
                        setAmountStr(e.target.value);
                        if (formError) setFormError(null);
                      }}
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-7 pr-3 text-sm font-mono font-semibold text-slate-900 dark:text-white tabular-nums"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="rcv-date"
                    className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                  >
                    Date Given
                  </label>
                  <DateInputDDMMYYYY
                    id="rcv-date"
                    ariaLabel="Date given"
                    value={dateGiven}
                    onChange={setDateGiven}
                    className="min-h-[44px]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="rcv-note"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Note <span className="text-slate-400">(optional)</span>
                </label>
                <input
                  id="rcv-note"
                  type="text"
                  maxLength={140}
                  placeholder="e.g., Lent for train ticket"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-teal-500"
                />
              </div>

              {formError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                >
                  {formError}
                </div>
              )}

              <div className="pt-1 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Saving…</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>{editingEntry ? 'Update Entry' : 'Save Entry'}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
