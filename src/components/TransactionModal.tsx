import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ArrowLeftRight,
  Check,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Category,
  PurchaseType,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  generateId,
  getCurrencySymbol,
  toLocalDateString,
  toLocalTimeString,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';

interface TransactionModalProps {
  isOpen: boolean;
  editingTransaction: Transaction | null;
  categories: Category[];
  accounts: Account[];
  settings: AppSettings;
  isOnline: boolean;
  onClose: () => void;
  onSaveNew: (tx: Transaction) => Promise<void>;
  onSaveEdit: (
    updated: Transaction,
    originalUpdatedAt: string
  ) => Promise<void>;
}

export const TransactionModal: React.FC<TransactionModalProps> = ({
  isOpen,
  editingTransaction,
  categories,
  accounts,
  settings,
  isOnline,
  onClose,
  onSaveNew,
  onSaveEdit,
}) => {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.isActive),
    [accounts]
  );

  const expenseCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === 'Expense' && c.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [categories]
  );

  const incomeCategories = useMemo(
    () =>
      categories
        .filter((c) => c.type === 'Income' && c.isActive)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [categories]
  );

  // Respect user's primary 9 selection & display order
  const { primaryExpenseCats, extraExpenseCats } = useMemo(() => {
    const primarySet = new Set(settings.primaryExpenseCategoryIds);
    const chosen = expenseCategories.filter((c) => primarySet.has(c.id));
    const fallback = expenseCategories.filter((c) => !primarySet.has(c.id));
    const combinedPrimary = [...chosen, ...fallback].slice(0, 9);
    const primaryIdsFinal = new Set(combinedPrimary.map((c) => c.id));
    const extras = expenseCategories.filter((c) => !primaryIdsFinal.has(c.id));
    return { primaryExpenseCats: combinedPrimary, extraExpenseCats: extras };
  }, [expenseCategories, settings.primaryExpenseCategoryIds]);

  const [mode, setMode] = useState<TransactionType>('Expense');
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(() => toLocalDateString());
  const [time, setTime] = useState(() => toLocalTimeString());
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [paymentMethod, setPaymentMethod] = useState(
    settings.preferredPaymentMethod || 'UPI'
  );
  const [purchaseType, setPurchaseType] = useState<PurchaseType>('Want');
  const [fromAccount, setFromAccount] = useState('Bank');
  const [toAccount, setToAccount] = useState('Cash');
  const [notes, setNotes] = useState('');
  const [showMoreCategories, setShowMoreCategories] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submitLockRef = useRef(false);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const defaultBankName = useMemo(
    () =>
      activeAccounts.find((a) => a.type === 'Bank')?.name ||
      activeAccounts[0]?.name ||
      'Bank',
    [activeAccounts]
  );
  const defaultCashName = useMemo(
    () =>
      activeAccounts.find((a) => a.type === 'Cash')?.name ||
      activeAccounts[1]?.name ||
      activeAccounts[0]?.name ||
      'Cash',
    [activeAccounts]
  );

  // Reset form when opening
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setSubmitting(false);
    submitLockRef.current = false;
    setShowMoreCategories(false);

    if (editingTransaction) {
      setMode(editingTransaction.type);
      setAmountStr(String(editingTransaction.amount));
      setDate(editingTransaction.date || toLocalDateString());
      setTime(editingTransaction.time || toLocalTimeString());
      setDescription(editingTransaction.description || '');
      setCategory(editingTransaction.category || '');
      setPaymentMethod(
        editingTransaction.paymentMethod ||
          settings.preferredPaymentMethod ||
          'UPI'
      );
      setPurchaseType(
        editingTransaction.type === 'Expense'
          ? editingTransaction.purchaseType || 'Want'
          : ''
      );
      setFromAccount(editingTransaction.fromAccount || defaultBankName);
      setToAccount(editingTransaction.toAccount || defaultCashName);
      setNotes(editingTransaction.notes || '');
      setShowNotes(Boolean(editingTransaction.notes));
    } else {
      const now = new Date();
      const defPay = settings.preferredPaymentMethod || 'UPI';
      setMode('Expense');
      setAmountStr('');
      setDate(toLocalDateString(now));
      setTime(toLocalTimeString(now));
      setDescription('');
      setCategory(primaryExpenseCats[0]?.name || 'Groceries');
      setPaymentMethod(defPay);
      setPurchaseType('Want');
      setFromAccount(defPay === 'Cash' ? defaultCashName : defaultBankName);
      setToAccount(defPay === 'Cash' ? defaultBankName : defaultCashName);
      setNotes('');
      setShowNotes(false);

      setTimeout(() => {
        amountInputRef.current?.focus();
      }, 60);
    }
  }, [
    isOpen,
    editingTransaction,
    settings.preferredPaymentMethod,
    primaryExpenseCats,
    defaultBankName,
    defaultCashName,
  ]);

  const handleModeChange = (nextMode: TransactionType) => {
    setMode(nextMode);
    setError(null);
    setShowMoreCategories(false);
    if (nextMode === 'Expense') {
      if (!expenseCategories.some((c) => c.name === category)) {
        setCategory(primaryExpenseCats[0]?.name || 'Groceries');
      }
      setPurchaseType(purchaseType || 'Want');
    } else if (nextMode === 'Income') {
      if (!incomeCategories.some((c) => c.name === category)) {
        setCategory(incomeCategories[0]?.name || 'Salary');
      }
    } else if (nextMode === 'Transfer') {
      if (fromAccount === toAccount && activeAccounts.length >= 2) {
        setFromAccount(activeAccounts[0].name);
        setToAccount(activeAccounts[1].name);
      }
    }
  };

  const handlePaymentMethodChange = (method: string) => {
    setPaymentMethod(method);
    if (mode === 'Expense') {
      if (method.toLowerCase() === 'cash') {
        setFromAccount(defaultCashName);
      } else {
        setFromAccount(defaultBankName);
      }
    } else if (mode === 'Income') {
      if (method.toLowerCase() === 'cash') {
        setToAccount(defaultCashName);
      } else {
        setToAccount(defaultBankName);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting) return;

    const parsedAmount = parseFloat(amountStr);
    if (!amountStr.trim() || Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError('Please enter a valid amount greater than zero.');
      return;
    }

    if (!date || !time) {
      setError('Please select both a valid date and time.');
      return;
    }

    if (mode === 'Expense') {
      if (!category) {
        setError('Please choose a category for this expense.');
        return;
      }
      if (purchaseType !== 'Need' && purchaseType !== 'Want') {
        setError('Please classify this expense as Need or Want.');
        return;
      }
    }

    if (mode === 'Income' && !category) {
      setError('Please choose an income category.');
      return;
    }

    if (mode === 'Transfer') {
      if (!fromAccount || !toAccount) {
        setError('Please select both source and destination accounts.');
        return;
      }
      if (fromAccount === toAccount) {
        setError('Source and destination accounts cannot be the same.');
        return;
      }
    }

    const nowIso = new Date().toISOString();
    const roundedAmount = Math.round(parsedAmount * 100) / 100;

    const tx: Transaction = {
      id: editingTransaction ? editingTransaction.id : generateId('tx'),
      date,
      time,
      type: mode,
      amount: roundedAmount,
      description: description.trim(),
      category: mode === 'Transfer' ? 'Transfer' : category,
      paymentMethod: mode === 'Transfer' ? 'Transfer' : paymentMethod,
      purchaseType: mode === 'Expense' ? purchaseType : '',
      notes: notes.trim(),
      fromAccount:
        mode === 'Expense' || mode === 'Transfer' ? fromAccount : '',
      toAccount: mode === 'Income' || mode === 'Transfer' ? toAccount : '',
      createdAt: editingTransaction ? editingTransaction.createdAt : nowIso,
      updatedAt: nowIso,
    };

    submitLockRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
      if (editingTransaction) {
        await onSaveEdit(tx, editingTransaction.updatedAt);
      } else {
        await onSaveNew(tx);
      }
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not save transaction. Please try again.'
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const currencySym = getCurrencySymbol(settings.currency);
  const selectedIsInExtra = extraExpenseCats.some((c) => c.name === category);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="w-full sm:max-w-lg max-h-[94vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131924] border-t sm:border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center">
          <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        {/* Header + Mode Switcher */}
        <div className="px-5 pt-3 pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 min-w-0">
            <h2 id="tx-modal-title" className="sr-only">
              {editingTransaction ? 'Edit Transaction' : 'Add Transaction'}
            </h2>
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => handleModeChange('Expense')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'Expense'
                    ? 'bg-slate-900 dark:bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('Income')}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  mode === 'Income'
                    ? 'bg-emerald-700 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Income
              </button>
            </div>

            {/* Transfer: less prominent side option */}
            <button
              type="button"
              onClick={() => handleModeChange('Transfer')}
              className={`min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap ${
                mode === 'Transfer'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
              title="Move money between accounts"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              <span>Transfer</span>
            </button>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="transaction-entry-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-5"
        >
          {/* Prominent Amount Input */}
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 px-4 py-3.5">
            <label
              htmlFor="tx-amount"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400"
            >
              {mode === 'Expense'
                ? 'Expense Amount'
                : mode === 'Income'
                ? 'Income Amount'
                : 'Transfer Amount'}
            </label>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-2xl sm:text-3xl font-semibold text-slate-400 dark:text-slate-500 select-none">
                {currencySym}
              </span>
              <input
                ref={amountInputRef}
                id="tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                placeholder="0.00"
                value={amountStr}
                onChange={(e) => {
                  setAmountStr(e.target.value);
                  if (error) setError(null);
                }}
                className="w-full bg-transparent font-mono text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white placeholder:text-slate-300 dark:placeholder:text-slate-700 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Purchase Type (Mandatory for Expense) */}
          {mode === 'Expense' && (
            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Purchase Type
              </span>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setPurchaseType('Need')}
                  className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-all ${
                    purchaseType === 'Need'
                      ? 'border-teal-600 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Need</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPurchaseType('Want')}
                  className={`min-h-[48px] flex items-center justify-center gap-2 rounded-xl border text-sm font-semibold transition-all ${
                    purchaseType === 'Want'
                      ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 shadow-xs'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-slate-600 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Want</span>
                </button>
              </div>
            </div>
          )}

          {/* Category Grid (Expense: Max 9 + More; Income: All Active) */}
          {mode !== 'Transfer' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {mode === 'Expense' ? 'Category' : 'Income Category'}
                </span>
                {mode === 'Expense' && extraExpenseCats.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowMoreCategories((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[32px] px-1"
                  >
                    <span>
                      {showMoreCategories
                        ? 'Show primary 9'
                        : `More (${extraExpenseCats.length})`}
                    </span>
                    {showMoreCategories ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                {(mode === 'Expense'
                  ? primaryExpenseCats
                  : incomeCategories
                ).map((cat) => {
                  const selected = category === cat.name;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.name)}
                      className={`min-h-[68px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1.5 text-center transition-all ${
                        selected
                          ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600/20 text-white dark:text-teal-200 shadow-xs'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <CategoryIcon name={cat.icon} className="w-4 h-4 shrink-0" />
                      <span className="text-[11px] font-medium leading-tight line-clamp-1">
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Expanded extra categories list */}
              {mode === 'Expense' &&
                extraExpenseCats.length > 0 &&
                (showMoreCategories || selectedIsInExtra) && (
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                    <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
                      More Categories
                    </p>
                    <div className="grid grid-cols-3 gap-2">
                      {extraExpenseCats.map((cat) => {
                        const selected = category === cat.name;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setCategory(cat.name)}
                            className={`min-h-[60px] p-2 rounded-xl border flex flex-col items-center justify-center gap-1 text-center transition-all ${
                              selected
                                ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600/20 text-white dark:text-teal-200'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            <CategoryIcon name={cat.icon} className="w-4 h-4 shrink-0" />
                            <span className="text-[11px] font-medium leading-tight line-clamp-1">
                              {cat.name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>
          )}

          {/* Transfer Accounts */}
          {mode === 'Transfer' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="tx-from-account"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  From Account
                </label>
                <select
                  id="tx-from-account"
                  value={fromAccount}
                  onChange={(e) => {
                    const next = e.target.value;
                    setFromAccount(next);
                    if (next === toAccount) {
                      const other = activeAccounts.find((a) => a.name !== next);
                      if (other) setToAccount(other.name);
                    }
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.name}>
                      {acc.name} ({acc.type})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="tx-to-account"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  To Account
                </label>
                <select
                  id="tx-to-account"
                  value={toAccount}
                  onChange={(e) => setToAccount(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {activeAccounts.map((acc) => (
                    <option
                      key={acc.id}
                      value={acc.name}
                      disabled={acc.name === fromAccount}
                    >
                      {acc.name} ({acc.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Payment Method + Account (Expense & Income) */}
          {mode !== 'Transfer' && (
            <div className="space-y-3">
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Payment Method
                </span>
                <div className="flex flex-wrap gap-2">
                  {settings.paymentMethods.map((method) => {
                    const active = paymentMethod === method;
                    return (
                      <button
                        key={method}
                        type="button"
                        onClick={() => handlePaymentMethodChange(method)}
                        className={`min-h-[40px] px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/50 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        {method}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="tx-account-select"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  {mode === 'Expense' ? 'Paid From Account' : 'Deposited Into Account'}
                </label>
                <select
                  id="tx-account-select"
                  value={mode === 'Expense' ? fromAccount : toAccount}
                  onChange={(e) => {
                    if (mode === 'Expense') setFromAccount(e.target.value);
                    else setToAccount(e.target.value);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {activeAccounts.map((acc) => (
                    <option key={acc.id} value={acc.name}>
                      {acc.name} ({acc.type})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Description */}
          {mode !== 'Transfer' && (
            <div className="space-y-1.5">
              <label
                htmlFor="tx-desc"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Description <span className="text-slate-400">(optional)</span>
              </label>
              <input
                id="tx-desc"
                type="text"
                maxLength={120}
                placeholder={
                  mode === 'Expense'
                    ? 'e.g., Bought groceries, Lunch, Movie tickets'
                    : 'e.g., Monthly salary, Client invoice'
                }
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-teal-500"
              />
            </div>
          )}

          {/* Date & Time */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="tx-date"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Date
              </label>
              <input
                id="tx-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="tx-time"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400"
              >
                Time
              </label>
              <input
                id="tx-time"
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Optional Notes */}
          <div>
            {!showNotes ? (
              <button
                type="button"
                onClick={() => setShowNotes(true)}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200 py-1"
              >
                + Add notes (optional)
              </button>
            ) : (
              <div className="space-y-1.5">
                <label
                  htmlFor="tx-notes"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Notes <span className="text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="tx-notes"
                  rows={2}
                  maxLength={500}
                  placeholder="Additional details…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-teal-500"
                />
              </div>
            )}
          </div>

          {!isOnline && !editingTransaction && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <WifiOff className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                You are offline. Saving will store a local unsynced draft on this device until your connection returns.
              </span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}
        </form>

        {/* Sticky Footer Save CTA */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-[#131924] pb-safe">
          <button
            type="submit"
            form="transaction-entry-form"
            disabled={submitting || (!isOnline && Boolean(editingTransaction))}
            className="w-full min-h-[48px] rounded-xl bg-slate-900 dark:bg-teal-600 text-white font-display text-sm font-semibold flex items-center justify-center gap-2 hover:bg-slate-800 dark:hover:bg-teal-500 active:scale-[0.99] transition-all disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Saving to Google Sheets…</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4" />
                <span>
                  {editingTransaction
                    ? 'Update Transaction'
                    : !isOnline
                    ? `Save Offline ${mode} Draft`
                    : `Save ${mode}`}
                </span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
