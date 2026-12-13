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
  Plus,
  Trash2,
  Split,
  Users,
  Share2,
} from 'lucide-react';
import {
  Account,
  AmountSplitParticipant,
  AppSettings,
  Category,
  CategorySplitItem,
  CategoryType,
  PurchaseType,
  Transaction,
  TransactionType,
} from '../types/finance';
import {
  formatCurrency,
  generateId,
  getCurrencySymbol,
  roundCurrency,
  toLocalDateString,
  toLocalTimeString,
} from '../utils/format';
import { CategoryIcon } from '../utils/icons';
import { DateInputDDMMYYYY } from './DateInputDDMMYYYY';
import { QuickCategoryModal } from './QuickCategoryModal';

interface CategorySplitDraft {
  id: string;
  category: string;
  amountStr: string;
  description: string;
}

interface AmountSplitDraft {
  id: string;
  name: string;
  amountStr: string;
  isSelf: boolean;
}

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
  onQuickCreateCategory: (params: {
    name: string;
    icon: string;
    type: CategoryType;
  }) => Promise<Category>;
  onOpenSharePayment: (payload: {
    totalAmount: number;
    participants: AmountSplitParticipant[];
  }) => void;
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
  onQuickCreateCategory,
  onOpenSharePayment,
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

  // Feature 1: Quick Custom Category Creation modal
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatTargetSplitId, setQuickCatTargetSplitId] = useState<string | null>(null);

  // Feature 4: Split Transaction (multi-category breakdown)
  const [splitTxEnabled, setSplitTxEnabled] = useState(false);
  const [categorySplitDrafts, setCategorySplitDrafts] = useState<CategorySplitDraft[]>([]);

  // Feature 5: Split Amount (group payment / people split)
  const [splitAmountEnabled, setSplitAmountEnabled] = useState(false);
  const [amountSplitDrafts, setAmountSplitDrafts] = useState<AmountSplitDraft[]>([]);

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
    setQuickCatOpen(false);
    setQuickCatTargetSplitId(null);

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

      if (
        editingTransaction.categorySplits &&
        editingTransaction.categorySplits.length > 0
      ) {
        setSplitTxEnabled(true);
        setCategorySplitDrafts(
          editingTransaction.categorySplits.map((s) => ({
            id: s.id || generateId('cs'),
            category: s.category,
            amountStr: String(s.amount),
            description: s.description || '',
          }))
        );
      } else {
        setSplitTxEnabled(false);
        setCategorySplitDrafts([]);
      }

      if (
        editingTransaction.amountSplits &&
        editingTransaction.amountSplits.length > 0
      ) {
        setSplitAmountEnabled(true);
        setAmountSplitDrafts(
          editingTransaction.amountSplits.map((p) => ({
            id: p.id || generateId('ap'),
            name: p.name,
            amountStr: String(p.amount),
            isSelf: Boolean(p.isSelf),
          }))
        );
      } else {
        setSplitAmountEnabled(false);
        setAmountSplitDrafts([]);
      }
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
      setSplitTxEnabled(false);
      setCategorySplitDrafts([]);
      setSplitAmountEnabled(false);
      setAmountSplitDrafts([]);

      setTimeout(() => {
        amountInputRef.current?.focus();
      }, 60);
    }
    // Only reset when modal opens or editingTransaction changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingTransaction]);

  const activeCategoryPool = mode === 'Income' ? incomeCategories : expenseCategories;

  const parsedMainAmount = useMemo(() => {
    const n = parseFloat(amountStr);
    return Number.isFinite(n) && n > 0 ? roundCurrency(n) : 0;
  }, [amountStr]);

  const catSplitAllocated = useMemo(
    () =>
      roundCurrency(
        categorySplitDrafts.reduce(
          (sum, item) => sum + (parseFloat(item.amountStr) || 0),
          0
        )
      ),
    [categorySplitDrafts]
  );

  const catSplitRemaining = useMemo(
    () => roundCurrency(parsedMainAmount - catSplitAllocated),
    [parsedMainAmount, catSplitAllocated]
  );

  const amtSplitAllocated = useMemo(
    () =>
      roundCurrency(
        amountSplitDrafts.reduce(
          (sum, p) => sum + (parseFloat(p.amountStr) || 0),
          0
        )
      ),
    [amountSplitDrafts]
  );

  const amtSplitRemaining = useMemo(
    () => roundCurrency(parsedMainAmount - amtSplitAllocated),
    [parsedMainAmount, amtSplitAllocated]
  );

  const validAmountSplitParticipants = useMemo<AmountSplitParticipant[]>(() => {
    return amountSplitDrafts
      .filter((p) => p.name.trim().length > 0 && (parseFloat(p.amountStr) || 0) > 0)
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        amount: roundCurrency(parseFloat(p.amountStr) || 0),
        isSelf: p.isSelf,
      }));
  }, [amountSplitDrafts]);

  const isAmountSplitValidForShare =
    splitAmountEnabled &&
    parsedMainAmount > 0 &&
    validAmountSplitParticipants.length > 0 &&
    validAmountSplitParticipants.length === amountSplitDrafts.length &&
    Math.abs(amtSplitRemaining) < 0.01;

  const handleModeChange = (nextMode: TransactionType) => {
    setMode(nextMode);
    setError(null);
    setShowMoreCategories(false);
    if (nextMode === 'Transfer') {
      setSplitTxEnabled(false);
      setSplitAmountEnabled(false);
      if (fromAccount === toAccount && activeAccounts.length >= 2) {
        setFromAccount(activeAccounts[0].name);
        setToAccount(activeAccounts[1].name);
      }
    } else if (nextMode === 'Expense') {
      if (!expenseCategories.some((c) => c.name === category)) {
        setCategory(primaryExpenseCats[0]?.name || 'Groceries');
      }
      setPurchaseType(purchaseType || 'Want');
    } else if (nextMode === 'Income') {
      setSplitAmountEnabled(false);
      if (!incomeCategories.some((c) => c.name === category)) {
        setCategory(incomeCategories[0]?.name || 'Salary');
      }
    }
  };

  const handleToggleSplitTx = () => {
    const next = !splitTxEnabled;
    setSplitTxEnabled(next);
    setError(null);
    if (next && categorySplitDrafts.length === 0) {
      const firstCat =
        category && activeCategoryPool.some((c) => c.name === category)
          ? category
          : activeCategoryPool[0]?.name || 'Groceries';
      const secondCat =
        activeCategoryPool.find((c) => c.name !== firstCat)?.name || firstCat;
      setCategorySplitDrafts([
        { id: generateId('cs'), category: firstCat, amountStr: '', description: '' },
        { id: generateId('cs'), category: secondCat, amountStr: '', description: '' },
      ]);
    }
  };

  const handleToggleSplitAmount = () => {
    const next = !splitAmountEnabled;
    setSplitAmountEnabled(next);
    setError(null);
    if (next && amountSplitDrafts.length === 0) {
      setAmountSplitDrafts([
        { id: generateId('ap'), name: 'Me', amountStr: '', isSelf: true },
        { id: generateId('ap'), name: '', amountStr: '', isSelf: false },
      ]);
    }
  };

  const handleAddCategorySplitRow = () => {
    const used = new Set(categorySplitDrafts.map((d) => d.category));
    const suggested =
      activeCategoryPool.find((c) => !used.has(c.name))?.name ||
      activeCategoryPool[0]?.name ||
      'Groceries';
    setCategorySplitDrafts((prev) => [
      ...prev,
      { id: generateId('cs'), category: suggested, amountStr: '', description: '' },
    ]);
  };

  const handleAddParticipantRow = () => {
    setAmountSplitDrafts((prev) => [
      ...prev,
      { id: generateId('ap'), name: '', amountStr: '', isSelf: false },
    ]);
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

  const handleQuickCategorySaved = async (params: {
    name: string;
    icon: string;
    type: CategoryType;
  }): Promise<Category> => {
    const created = await onQuickCreateCategory(params);
    if (quickCatTargetSplitId) {
      setCategorySplitDrafts((prev) =>
        prev.map((item) =>
          item.id === quickCatTargetSplitId
            ? { ...item, category: created.name }
            : item
        )
      );
      setQuickCatTargetSplitId(null);
    } else {
      setCategory(created.name);
      // Automatically reveal extra categories if the new category isn't in the first 9
      setShowMoreCategories(true);
    }
    return created;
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

    const roundedAmount = roundCurrency(parsedAmount);

    if (mode === 'Expense') {
      if (!splitTxEnabled && !category) {
        setError('Please choose a category for this expense.');
        return;
      }
      if (purchaseType !== 'Need' && purchaseType !== 'Want') {
        setError('Please classify this expense as Need or Want.');
        return;
      }
    }

    if (mode === 'Income' && !splitTxEnabled && !category) {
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

    // Validate Split Transaction breakdown if enabled
    let finalCategorySplits: CategorySplitItem[] | undefined;
    if (mode !== 'Transfer' && splitTxEnabled) {
      if (categorySplitDrafts.length < 2) {
        setError('Split Transaction requires at least 2 breakdown items.');
        return;
      }
      for (const item of categorySplitDrafts) {
        const val = parseFloat(item.amountStr);
        if (!item.category) {
          setError('Please select a category for every breakdown item.');
          return;
        }
        if (Number.isNaN(val) || val <= 0) {
          setError('Every breakdown item must have an amount greater than zero.');
          return;
        }
      }
      if (Math.abs(catSplitAllocated - roundedAmount) >= 0.01) {
        setError(
          `Split breakdown total (${formatCurrency(
            catSplitAllocated,
            settings.currency
          )}) must equal the main transaction amount (${formatCurrency(
            roundedAmount,
            settings.currency
          )}).`
        );
        return;
      }
      finalCategorySplits = categorySplitDrafts.map((item) => ({
        id: item.id,
        category: item.category,
        amount: roundCurrency(parseFloat(item.amountStr)),
        ...(item.description.trim() ? { description: item.description.trim() } : {}),
      }));
    }

    // Validate Split Amount participants if enabled
    let finalAmountSplits: AmountSplitParticipant[] | undefined;
    if (mode === 'Expense' && splitAmountEnabled) {
      if (amountSplitDrafts.length === 0) {
        setError('Add at least one person to split the payment.');
        return;
      }
      for (const p of amountSplitDrafts) {
        const val = parseFloat(p.amountStr);
        if (!p.name.trim()) {
          setError('Please enter a name for every person in the payment split.');
          return;
        }
        if (Number.isNaN(val) || val <= 0) {
          setError(`Enter a valid amount greater than zero for ${p.name.trim()}.`);
          return;
        }
      }
      if (Math.abs(amtSplitAllocated - roundedAmount) >= 0.01) {
        setError(
          `People split total (${formatCurrency(
            amtSplitAllocated,
            settings.currency
          )}) must equal the main transaction amount (${formatCurrency(
            roundedAmount,
            settings.currency
          )}).`
        );
        return;
      }
      finalAmountSplits = amountSplitDrafts.map((p) => ({
        id: p.id,
        name: p.name.trim(),
        amount: roundCurrency(parseFloat(p.amountStr)),
        isSelf: p.isSelf,
      }));
    }

    const nowIso = new Date().toISOString();
    const resolvedCategory =
      mode === 'Transfer'
        ? 'Transfer'
        : finalCategorySplits && finalCategorySplits.length > 0
        ? 'Split'
        : category;

    const tx: Transaction = {
      id: editingTransaction ? editingTransaction.id : generateId('tx'),
      date,
      time,
      type: mode,
      amount: roundedAmount,
      description: description.trim(),
      category: resolvedCategory,
      paymentMethod: mode === 'Transfer' ? 'Transfer' : paymentMethod,
      purchaseType: mode === 'Expense' ? purchaseType : '',
      notes: notes.trim(),
      fromAccount:
        mode === 'Expense' || mode === 'Transfer' ? fromAccount : '',
      toAccount: mode === 'Income' || mode === 'Transfer' ? toAccount : '',
      createdAt: editingTransaction ? editingTransaction.createdAt : nowIso,
      updatedAt: nowIso,
      ...(finalCategorySplits ? { categorySplits: finalCategorySplits } : {}),
      ...(finalAmountSplits ? { amountSplits: finalAmountSplits } : {}),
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
  const canSubmitSplits =
    (!splitTxEnabled ||
      (categorySplitDrafts.length >= 2 &&
        Math.abs(catSplitRemaining) < 0.01 &&
        categorySplitDrafts.every(
          (i) => i.category && (parseFloat(i.amountStr) || 0) > 0
        ))) &&
    (!splitAmountEnabled ||
      (amountSplitDrafts.length > 0 &&
        Math.abs(amtSplitRemaining) < 0.01 &&
        amountSplitDrafts.every(
          (p) => p.name.trim().length > 0 && (parseFloat(p.amountStr) || 0) > 0
        )));

  return (
    <>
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

            {/* Independent Split Toggles (Compact, OFF by default) */}
            {mode !== 'Transfer' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={splitTxEnabled}
                  onClick={handleToggleSplitTx}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                    splitTxEnabled
                      ? 'border-teal-600 bg-teal-50/70 dark:bg-teal-950/40 text-teal-900 dark:text-teal-200'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 text-xs font-semibold">
                    <Split className="w-4 h-4 shrink-0" />
                    <span>Split Transaction</span>
                  </span>
                  <span
                    className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                      splitTxEnabled
                        ? 'bg-teal-600 justify-end'
                        : 'bg-slate-300 dark:bg-slate-700 justify-start'
                    }`}
                  >
                    <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                  </span>
                </button>

                {mode === 'Expense' && (
                  <button
                    type="button"
                    role="switch"
                    aria-checked={splitAmountEnabled}
                    onClick={handleToggleSplitAmount}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-left transition-colors ${
                      splitAmountEnabled
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/40 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-semibold">
                      <Users className="w-4 h-4 shrink-0" />
                      <span>Split Amount</span>
                    </span>
                    <span
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                        splitAmountEnabled
                          ? 'bg-indigo-600 justify-end'
                          : 'bg-slate-300 dark:bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
                    </span>
                  </button>
                )}
              </div>
            )}

            {/* Category Grid (when Split Transaction is OFF) */}
            {mode !== 'Transfer' && !splitTxEnabled && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    {mode === 'Expense' ? 'Category' : 'Income Category'}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!isOnline}
                      onClick={() => {
                        setQuickCatTargetSplitId(null);
                        setQuickCatOpen(true);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-teal-700 dark:hover:text-teal-400 min-h-[32px] px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>New Category</span>
                    </button>
                    {mode === 'Expense' && extraExpenseCats.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowMoreCategories((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[32px] px-1"
                      >
                        <span>
                          {showMoreCategories
                            ? 'Show less'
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

            {/* Feature 4: Transaction Breakdown (when Split Transaction is ON) */}
            {mode !== 'Transfer' && splitTxEnabled && (
              <div className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/40 dark:bg-teal-950/20 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Transaction Breakdown
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Allocate the total across categories without double-counting
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddCategorySplitRow}
                    className="min-h-[32px] px-2.5 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1 hover:opacity-90 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Item</span>
                  </button>
                </div>

                {/* Summary Bar */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Main
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(parsedMainAmount, settings.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Allocated
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(catSplitAllocated, settings.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Remaining
                    </p>
                    <p
                      className={`font-mono text-xs font-bold tabular-nums ${
                        Math.abs(catSplitRemaining) < 0.01 && parsedMainAmount > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(catSplitRemaining, settings.currency)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {categorySplitDrafts.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2.5 space-y-2"
                    >
                      <div className="flex items-center gap-2">
                        <select
                          aria-label={`Item ${idx + 1} category`}
                          value={item.category}
                          onChange={(e) => {
                            if (e.target.value === '__NEW__') {
                              setQuickCatTargetSplitId(item.id);
                              setQuickCatOpen(true);
                              return;
                            }
                            const val = e.target.value;
                            setCategorySplitDrafts((prev) =>
                              prev.map((row) =>
                                row.id === item.id ? { ...row, category: val } : row
                              )
                            );
                          }}
                          className="flex-1 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-medium text-slate-900 dark:text-white"
                        >
                          {activeCategoryPool.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                          {isOnline && (
                            <option value="__NEW__">+ New Category…</option>
                          )}
                        </select>

                        <div className="relative w-28 shrink-0">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                            {currencySym}
                          </span>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="0.01"
                            min="0.01"
                            placeholder="0"
                            aria-label={`Item ${idx + 1} amount`}
                            value={item.amountStr}
                            onChange={(e) => {
                              const val = e.target.value;
                              setCategorySplitDrafts((prev) =>
                                prev.map((row) =>
                                  row.id === item.id
                                    ? { ...row, amountStr: val }
                                    : row
                                )
                              );
                            }}
                            className="w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-6 pr-2 text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums"
                          />
                        </div>

                        {categorySplitDrafts.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setCategorySplitDrafts((prev) =>
                                prev.filter((row) => row.id !== item.id)
                              )
                            }
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                            aria-label="Remove breakdown item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      <input
                        type="text"
                        maxLength={80}
                        placeholder="Item note (optional)"
                        value={item.description}
                        onChange={(e) => {
                          const val = e.target.value;
                          setCategorySplitDrafts((prev) =>
                            prev.map((row) =>
                              row.id === item.id
                                ? { ...row, description: val }
                                : row
                            )
                          );
                        }}
                        className="w-full min-h-[34px] rounded-lg border border-slate-200/80 dark:border-slate-800 bg-transparent px-2.5 text-xs text-slate-700 dark:text-slate-300 placeholder:text-slate-400"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Feature 5: People & Payment Split (when Split Amount is ON) */}
            {mode === 'Expense' && splitAmountEnabled && (
              <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      People &amp; Payment Split
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Other people&apos;s shares auto-track in Money Received
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddParticipantRow}
                    className="min-h-[32px] px-2.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1 hover:bg-indigo-700 shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Person</span>
                  </button>
                </div>

                {/* Summary Bar */}
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 p-2.5 text-center">
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Main
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(parsedMainAmount, settings.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Allocated
                    </p>
                    <p className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                      {formatCurrency(amtSplitAllocated, settings.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400 font-medium">
                      Remaining
                    </p>
                    <p
                      className={`font-mono text-xs font-bold tabular-nums ${
                        Math.abs(amtSplitRemaining) < 0.01 && parsedMainAmount > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {formatCurrency(amtSplitRemaining, settings.currency)}
                    </p>
                  </div>
                </div>

                <div className="space-y-2">
                  {amountSplitDrafts.map((person, idx) => (
                    <div
                      key={person.id}
                      className="flex items-center gap-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setAmountSplitDrafts((prev) =>
                            prev.map((row) =>
                              row.id === person.id
                                ? {
                                    ...row,
                                    isSelf: !row.isSelf,
                                    name: !row.isSelf
                                      ? row.name.trim() || 'Me'
                                      : row.name === 'Me'
                                      ? ''
                                      : row.name,
                                  }
                                : row
                            )
                          )
                        }
                        title={
                          person.isSelf
                            ? 'Marked as your own share (not added to Money Received)'
                            : 'Click to mark as your own share'
                        }
                        className={`min-h-[36px] px-2 rounded-lg text-[11px] font-semibold border shrink-0 transition-colors ${
                          person.isSelf
                            ? 'border-indigo-600 bg-indigo-600 text-white'
                            : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        Me
                      </button>

                      <input
                        type="text"
                        maxLength={50}
                        placeholder={person.isSelf ? 'Me' : `Person ${idx + 1}`}
                        aria-label={`Person ${idx + 1} name`}
                        value={person.name}
                        onChange={(e) => {
                          const val = e.target.value;
                          setAmountSplitDrafts((prev) =>
                            prev.map((row) =>
                              row.id === person.id ? { ...row, name: val } : row
                            )
                          );
                        }}
                        className="flex-1 min-w-0 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs font-medium text-slate-900 dark:text-white placeholder:text-slate-400"
                      />

                      <div className="relative w-24 shrink-0">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-400">
                          {currencySym}
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min="0.01"
                          placeholder="0"
                          aria-label={`Person ${idx + 1} amount`}
                          value={person.amountStr}
                          onChange={(e) => {
                            const val = e.target.value;
                            setAmountSplitDrafts((prev) =>
                              prev.map((row) =>
                                row.id === person.id
                                  ? { ...row, amountStr: val }
                                  : row
                              )
                            );
                          }}
                          className="w-full min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-5 pr-2 text-xs font-mono font-semibold text-slate-900 dark:text-white tabular-nums"
                        />
                      </div>

                      {amountSplitDrafts.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setAmountSplitDrafts((prev) =>
                              prev.filter((row) => row.id !== person.id)
                            )
                          }
                          className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                          aria-label="Remove person"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Quick Share Group Payment trigger */}
                <button
                  type="button"
                  disabled={!isAmountSplitValidForShare}
                  onClick={() =>
                    onOpenSharePayment({
                      totalAmount: parsedMainAmount,
                      participants: validAmountSplitParticipants,
                    })
                  }
                  className="w-full min-h-[40px] rounded-xl border border-emerald-600/40 bg-emerald-600/10 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-emerald-600/20 transition-colors disabled:opacity-40"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Share Group Payment</span>
                </button>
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
                      ? 'e.g., Dinner with friends, Monthly supermarket run'
                      : 'e.g., Monthly salary, Client invoice'
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-slate-400 dark:focus:border-teal-500"
                />
              </div>
            )}

            {/* Date (DD/MM/YYYY) & Time */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="tx-date"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400"
                >
                  Date
                </label>
                <DateInputDDMMYYYY
                  id="tx-date"
                  ariaLabel="Transaction date"
                  value={date}
                  onChange={setDate}
                  className="min-h-[44px]"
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
              disabled={
                submitting ||
                (!isOnline && Boolean(editingTransaction)) ||
                !canSubmitSplits
              }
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

      {/* Quick Custom Category Modal */}
      <QuickCategoryModal
        isOpen={quickCatOpen}
        categoryType={mode === 'Income' ? 'Income' : 'Expense'}
        existingCategories={categories}
        onClose={() => {
          setQuickCatOpen(false);
          setQuickCatTargetSplitId(null);
        }}
        onCreateCategory={handleQuickCategorySaved}
      />
    </>
  );
};
