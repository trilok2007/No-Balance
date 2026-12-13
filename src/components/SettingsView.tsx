import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Sun,
  Moon,
  ExternalLink,
  RefreshCw,
  FileSpreadsheet,
  FileText,
  LogOut,
  Unlink,
  Link2,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Star,
  Check,
  ShieldAlert,
  QrCode,
  Upload,
  Loader2,
  Lock,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  Budget,
  Category,
  CategoryType,
  CURRENCY_OPTIONS,
  DateFormatPreference,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  SyncStatus,
  WorkbookData,
} from '../types/finance';
import {
  formatCurrency,
  formatRelativeSyncTime,
  generateId,
  toLocalDateString,
} from '../utils/format';
import { CategoryIcon, ICON_CATALOG } from '../utils/icons';
import { exportTransactionsToCsv, exportWorkbookToExcel } from '../services/exportData';
import { validateQrImageFile } from '../services/qrStorage';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  user: User;
  workbook: WorkbookData;
  syncStatus: SyncStatus;
  isOnline: boolean;
  qrFile: File | null;
  qrLoading: boolean;
  onUploadQr: (file: File) => Promise<void>;
  onDeleteQr: () => Promise<void>;
  onSaveSettings: (next: AppSettings, summary: string) => Promise<void>;
  onSaveCategories: (
    nextCategories: Category[],
    nextPrimaryIds: string[]
  ) => Promise<void>;
  onSaveAccounts: (nextAccounts: Account[]) => Promise<void>;
  onSaveBudgets: (
    nextBudgets: Budget[],
    nextSettings: AppSettings
  ) => Promise<void>;
  onManualSync: () => void;
  onReconnect: () => void;
  onSignOut: () => void;
  onDisconnect: () => void;
}

type SettingsSection =
  | 'general'
  | 'categories'
  | 'accounts'
  | 'budgets'
  | 'data';

const PREDEFINED_CATEGORY_IDS = new Set([
  ...DEFAULT_EXPENSE_CATEGORIES.map((c) => c.id),
  ...DEFAULT_INCOME_CATEGORIES.map((c) => c.id),
]);

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  workbook,
  syncStatus,
  isOnline,
  qrFile,
  qrLoading,
  onUploadQr,
  onDeleteQr,
  onSaveSettings,
  onSaveCategories,
  onSaveAccounts,
  onSaveBudgets,
  onManualSync,
  onReconnect,
  onSignOut,
  onDisconnect,
}) => {
  const [section, setSection] = useState<SettingsSection>('general');

  // Local Preferences Draft
  const [prefCurrency, setPrefCurrency] = useState(workbook.settings.currency);
  const [prefDateFormat, setPrefDateFormat] = useState<DateFormatPreference>(
    workbook.settings.dateFormat
  );
  const [prefTimezone, setPrefTimezone] = useState(workbook.settings.timezone);
  const [prefTheme, setPrefTheme] = useState(workbook.settings.theme);

  // Payment QR Code upload state
  const qrInputRef = useRef<HTMLInputElement | null>(null);
  const [qrUploading, setQrUploading] = useState(false);
  const [qrError, setQrError] = useState<string | null>(null);

  const qrPreviewUrl = useMemo(() => {
    if (!qrFile) return null;
    return URL.createObjectURL(qrFile);
  }, [qrFile]);

  useEffect(() => {
    return () => {
      if (qrPreviewUrl) URL.revokeObjectURL(qrPreviewUrl);
    };
  }, [qrPreviewUrl]);

  // Category Management State
  const [catTab, setCatTab] = useState<CategoryType>('Expense');
  const [localCats, setLocalCats] = useState<Category[]>(workbook.categories);
  const [localPrimaryIds, setLocalPrimaryIds] = useState<string[]>(
    workbook.settings.primaryExpenseCategoryIds
  );
  const [newCatName, setNewCatName] = useState('');
  const [newCatIcon, setNewCatIcon] = useState('Zap');
  const [showNewCatIcons, setShowNewCatIcons] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [draggedCatId, setDraggedCatId] = useState<string | null>(null);

  // Keep local drafts aligned when workbook updates from Quick Create or remote sync
  useEffect(() => {
    setLocalCats(workbook.categories);
    setLocalPrimaryIds(workbook.settings.primaryExpenseCategoryIds);
    setPrefCurrency(workbook.settings.currency);
    setPrefDateFormat(workbook.settings.dateFormat);
    setPrefTimezone(workbook.settings.timezone);
    setPrefTheme(workbook.settings.theme);
  }, [workbook.categories, workbook.settings]);

  const handleQrFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validationErr = validateQrImageFile(file);
    if (validationErr) {
      setQrError(validationErr);
      return;
    }
    setQrError(null);
    setQrUploading(true);
    try {
      await onUploadQr(file);
    } catch (err) {
      setQrError(
        err instanceof Error ? err.message : 'Could not upload QR image.'
      );
    } finally {
      setQrUploading(false);
    }
  };

  // Accounts & Payment Methods State
  const [localAccounts, setLocalAccounts] = useState<Account[]>(
    workbook.accounts
  );
  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<Account['type']>('Bank');
  const [newAccBalance, setNewAccBalance] = useState('0');
  const [localPaymentMethods, setLocalPaymentMethods] = useState<string[]>(
    workbook.settings.paymentMethods
  );
  const [localDefaultPayment, setLocalDefaultPayment] = useState<string>(
    workbook.settings.preferredPaymentMethod
  );
  const [newPaymentMethod, setNewPaymentMethod] = useState('');

  // Budgets & Alerts State
  const [overallBudgetStr, setOverallBudgetStr] = useState(
    String(workbook.settings.monthlyBudget || '')
  );
  const [localBudgets, setLocalBudgets] = useState<Budget[]>(workbook.budgets);
  const [newBudgetCategory, setNewBudgetCategory] = useState(
    workbook.categories.find((c) => c.type === 'Expense')?.name || 'Groceries'
  );
  const [newBudgetAmount, setNewBudgetAmount] = useState('');
  const [alertsEnabled, setAlertsEnabled] = useState(
    workbook.settings.budgetAlerts.enabled
  );
  const [warnThreshold, setWarnThreshold] = useState(
    String(workbook.settings.budgetAlerts.warning)
  );
  const [critThreshold, setCritThreshold] = useState(
    String(workbook.settings.budgetAlerts.critical)
  );
  const [exceedThreshold, setExceedThreshold] = useState(
    String(workbook.settings.budgetAlerts.exceeded)
  );

  const visibleCats = useMemo(
    () =>
      localCats
        .filter((c) => c.type === catTab)
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [localCats, catTab]
  );

  const expenseCatNames = useMemo(
    () =>
      workbook.categories
        .filter((c) => c.type === 'Expense' && c.isActive)
        .map((c) => c.name),
    [workbook.categories]
  );

  const moveCategory = (catId: string, direction: -1 | 1) => {
    const list = [...visibleCats];
    const idx = list.findIndex((c) => c.id === catId);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(idx, 1);
    list.splice(targetIdx, 0, moved);
    const reordered = list.map((c, i) => ({ ...c, displayOrder: i + 1 }));
    const others = localCats.filter((c) => c.type !== catTab);
    setLocalCats([...others, ...reordered]);
  };

  const reorderCategoryDrop = (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const list = [...visibleCats];
    const fromIdx = list.findIndex((c) => c.id === sourceId);
    const toIdx = list.findIndex((c) => c.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = list.splice(fromIdx, 1);
    list.splice(toIdx, 0, moved);
    const reordered = list.map((c, i) => ({ ...c, displayOrder: i + 1 }));
    const others = localCats.filter((c) => c.type !== catTab);
    setLocalCats([...others, ...reordered]);
  };

  const togglePrimaryCategory = (catId: string) => {
    setLocalPrimaryIds((prev) => {
      if (prev.includes(catId)) {
        return prev.filter((id) => id !== catId);
      }
      if (prev.length >= 9) {
        return [...prev.slice(0, 8), catId];
      }
      return [...prev, catId];
    });
  };

  const addLocalCategory = () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    const exists = localCats.some(
      (c) =>
        c.type === catTab && c.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (exists) return;

    const newCat: Category = {
      id: generateId(catTab === 'Expense' ? 'cat_exp' : 'cat_inc'),
      name: trimmed,
      type: catTab,
      displayOrder: visibleCats.length + 1,
      isActive: true,
      createdAt: new Date().toISOString(),
      icon: newCatIcon,
      isPrimary: false,
    };
    setLocalCats((prev) => [...prev, newCat]);
    setNewCatName('');
  };

  const addLocalAccount = () => {
    const trimmed = newAccName.trim();
    if (!trimmed) return;
    const bal = parseFloat(newAccBalance) || 0;
    const acc: Account = {
      id: generateId('acc'),
      name: trimmed,
      type: newAccType,
      openingBalance: bal,
      isActive: true,
    };
    setLocalAccounts((prev) => [...prev, acc]);
    setNewAccName('');
    setNewAccBalance('0');
  };

  const addCategoryBudget = () => {
    const amt = parseFloat(newBudgetAmount);
    if (!newBudgetCategory || Number.isNaN(amt) || amt <= 0) return;
    const existingIdx = localBudgets.findIndex(
      (b) => b.category === newBudgetCategory && b.period === 'Monthly'
    );
    const today = toLocalDateString();
    if (existingIdx >= 0) {
      setLocalBudgets((prev) =>
        prev.map((b, i) => (i === existingIdx ? { ...b, amount: amt } : b))
      );
    } else {
      setLocalBudgets((prev) => [
        ...prev,
        {
          id: generateId('bud'),
          category: newBudgetCategory,
          amount: amt,
          period: 'Monthly',
          startDate: today,
          endDate: '',
          createdAt: new Date().toISOString(),
        },
      ]);
    }
    setNewBudgetAmount('');
  };

  const isSyncing = syncStatus === 'syncing' || syncStatus === 'initializing';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Settings
        </h1>
        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Preferences, categories, accounts, budgets, and Google Drive synchronization.
        </p>
      </div>

      {/* Section Navigation */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200/70 dark:border-slate-800 shrink-0">
          {(
            [
              { id: 'general', label: 'Profile & Preferences' },
              { id: 'categories', label: 'Categories' },
              { id: 'accounts', label: 'Accounts & Payments' },
              { id: 'budgets', label: 'Budgets' },
              { id: 'data', label: 'Data & Sync' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                section === item.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: PROFILE & PREFERENCES */}
      {section === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Google Account
            </h2>
            <div className="flex items-center gap-3.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full border border-slate-200 dark:border-slate-700 object-cover"
                />
              ) : (
                <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center font-semibold text-slate-700 dark:text-slate-200">
                  {(user.displayName || user.email || 'U')[0].toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {user.displayName || 'Google Account'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {user.email}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <PWAInstallButton variant="full" />
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </section>

          <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Display &amp; Regional Preferences
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Currency
                </label>
                <select
                  value={prefCurrency}
                  onChange={(e) => setPrefCurrency(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  {CURRENCY_OPTIONS.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Date Format
                </label>
                <select
                  value={prefDateFormat}
                  onChange={(e) =>
                    setPrefDateFormat(e.target.value as DateFormatPreference)
                  }
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                >
                  <option value="DD/MM/YYYY">13/12/2026 (DD/MM/YYYY)</option>
                  <option value="DD MMM YYYY">13 Dec 2026 (DD MMM YYYY)</option>
                  <option value="MM/DD/YYYY">12/13/2026 (MM/DD/YYYY)</option>
                  <option value="YYYY-MM-DD">2026-12-13 (YYYY-MM-DD)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Timezone
                </label>
                <input
                  type="text"
                  value={prefTimezone}
                  onChange={(e) => setPrefTimezone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                  Theme
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPrefTheme('light')}
                    className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-2 text-xs font-medium ${
                      prefTheme === 'light'
                        ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Sun className="w-4 h-4" />
                    <span>Light</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrefTheme('dark')}
                    className={`min-h-[44px] rounded-xl border flex items-center justify-center gap-2 text-xs font-medium ${
                      prefTheme === 'dark'
                        ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    <Moon className="w-4 h-4" />
                    <span>Dark</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                disabled={!isOnline}
                onClick={() =>
                  void onSaveSettings(
                    {
                      ...workbook.settings,
                      currency: prefCurrency,
                      dateFormat: prefDateFormat,
                      timezone: prefTimezone.trim() || 'UTC',
                      theme: prefTheme,
                    },
                    'Update currency, date format, timezone, and theme preferences in Google Sheets.'
                  )
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
              >
                Save Preferences
              </button>
            </div>
          </section>

          {/* Feature 6: My Payment QR Code */}
          <section className="lg:col-span-12 rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                  <span>My Payment QR Code</span>
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Upload your personal UPI or payment QR code (PNG or JPG) to attach automatically when sharing group payments.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 shrink-0">
                <Lock className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                <span>Stored privately in your Google Drive</span>
              </span>
            </div>

            <input
              ref={qrInputRef}
              type="file"
              accept="image/png,image/jpeg,image/jpg"
              onChange={(e) => void handleQrFileSelected(e)}
              className="hidden"
            />

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              {qrLoading || qrUploading ? (
                <div className="w-32 h-32 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-slate-400 shrink-0">
                  <Loader2 className="w-6 h-6 animate-spin" />
                  <span className="text-[11px]">
                    {qrUploading ? 'Uploading…' : 'Loading…'}
                  </span>
                </div>
              ) : qrPreviewUrl ? (
                <img
                  src={qrPreviewUrl}
                  alt="My Payment QR Code"
                  className="w-32 h-32 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-1.5 shrink-0"
                />
              ) : (
                <div className="w-32 h-32 rounded-xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center gap-1.5 text-slate-400 shrink-0">
                  <QrCode className="w-7 h-7" />
                  <span className="text-[11px]">No QR uploaded</span>
                </div>
              )}

              <div className="space-y-3 flex-1 min-w-0">
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    {qrFile
                      ? workbook.settings.paymentQrFileName || 'Personal Payment QR'
                      : 'Add your personal payment QR image'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {qrFile
                      ? 'Your QR code is synced privately to your Google Drive and ready to attach whenever you tap Share Group Payment.'
                      : 'Supports PNG and JPG images up to 5 MB. Only your authenticated Google account can access this file.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!isOnline || qrUploading}
                    onClick={() => qrInputRef.current?.click()}
                    className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-40"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{qrFile ? 'Replace QR Code' : 'Upload QR Code'}</span>
                  </button>

                  {qrFile && (
                    <button
                      type="button"
                      disabled={!isOnline || qrUploading}
                      onClick={() => void onDeleteQr()}
                      className="min-h-[42px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete QR Code</span>
                    </button>
                  )}
                </div>

                {qrError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {qrError}
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 2: CATEGORY MANAGEMENT */}
      {section === 'categories' && (
        <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Manage Categories
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Drag or use arrows to reorder. Star up to 9 Expense categories ({localPrimaryIds.length}/9) for the primary entry grid. Renaming or deactivating never alters historical transactions.
              </p>
            </div>

            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start">
              <button
                type="button"
                onClick={() => setCatTab('Expense')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  catTab === 'Expense'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => setCatTab('Income')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium ${
                  catTab === 'Income'
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                Income
              </button>
            </div>
          </div>

          {/* Add New Category with Visual Icon Picker */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => setShowNewCatIcons((v) => !v)}
                title="Choose category icon"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-2 text-xs font-medium shrink-0"
              >
                <CategoryIcon name={newCatIcon} className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                <span>
                  {ICON_CATALOG.find((i) => i.name === newCatIcon)?.label || newCatIcon}
                </span>
              </button>
              <input
                type="text"
                placeholder={`New ${catTab.toLowerCase()} category name…`}
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={addLocalCategory}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Add</span>
              </button>
            </div>

            {showNewCatIcons && (
              <div className="grid grid-cols-6 sm:grid-cols-10 gap-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-800 max-h-40 overflow-y-auto">
                {ICON_CATALOG.map((item) => {
                  const selected = newCatIcon === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      title={item.label}
                      onClick={() => {
                        setNewCatIcon(item.name);
                        setShowNewCatIcons(false);
                      }}
                      className={`min-h-[38px] rounded-lg border flex items-center justify-center transition-colors ${
                        selected
                          ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      <CategoryIcon name={item.name} className="w-4 h-4" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Category List (Drag & Drop + Touch Arrows + Edit/Delete Custom Categories) */}
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {visibleCats.map((cat, idx) => {
              const isPrimary = localPrimaryIds.includes(cat.id);
              const isEditing = editingCatId === cat.id;
              const isCustom = !PREDEFINED_CATEGORY_IDS.has(cat.id);

              return (
                <li
                  key={cat.id}
                  draggable
                  onDragStart={() => setDraggedCatId(cat.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => {
                    if (draggedCatId) {
                      reorderCategoryDrop(draggedCatId, cat.id);
                      setDraggedCatId(null);
                    }
                  }}
                  className={`py-3 space-y-2.5 ${!cat.isActive ? 'opacity-50' : ''}`}
                >
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <GripVertical className="w-4 h-4 text-slate-400 cursor-grab shrink-0 hidden sm:block" />
                      <span className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-300 shrink-0">
                        <CategoryIcon name={cat.icon} className="w-4 h-4" />
                      </span>

                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2 flex-1">
                          <input
                            type="text"
                            value={cat.name}
                            onChange={(e) =>
                              setLocalCats((prev) =>
                                prev.map((c) =>
                                  c.id === cat.id
                                    ? { ...c, name: e.target.value }
                                    : c
                                )
                              )
                            }
                            className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-white"
                          />
                          <select
                            value={cat.icon}
                            onChange={(e) =>
                              setLocalCats((prev) =>
                                prev.map((c) =>
                                  c.id === cat.id
                                    ? { ...c, icon: e.target.value }
                                    : c
                                )
                              )
                            }
                            className="min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-xs text-slate-900 dark:text-white"
                          >
                            {ICON_CATALOG.map((item) => (
                              <option key={item.name} value={item.name}>
                                {item.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="min-h-[36px] px-2.5 rounded-lg bg-teal-700 text-white text-xs font-medium inline-flex items-center gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Done
                          </button>
                        </div>
                      ) : (
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {cat.name}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {cat.isActive ? 'Active' : 'Inactive'}
                            {isCustom ? ' · Custom' : ''}
                            {catTab === 'Expense' && isPrimary
                              ? ' · Primary 9 grid'
                              : ''}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {catTab === 'Expense' && (
                        <button
                          type="button"
                          onClick={() => togglePrimaryCategory(cat.id)}
                          className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg transition-colors ${
                            isPrimary
                              ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                              : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                          title={
                            isPrimary
                              ? 'Shown in primary 9 expense grid'
                              : 'Pin to primary 9 expense grid'
                          }
                          aria-label="Toggle primary grid"
                        >
                          <Star
                            className="w-4 h-4"
                            fill={isPrimary ? 'currentColor' : 'none'}
                          />
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveCategory(cat.id, -1)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label="Move up"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === visibleCats.length - 1}
                        onClick={() => moveCategory(cat.id, 1)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
                        aria-label="Move down"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setEditingCatId(isEditing ? null : cat.id)
                        }
                        className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Edit
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setLocalCats((prev) =>
                            prev.map((c) =>
                              c.id === cat.id
                                ? { ...c, isActive: !c.isActive }
                                : c
                            )
                          )
                        }
                        className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {cat.isActive ? 'Hide' : 'Show'}
                      </button>

                      {isCustom && (
                        <button
                          type="button"
                          onClick={() => {
                            setLocalCats((prev) =>
                              prev.filter((c) => c.id !== cat.id)
                            );
                            setLocalPrimaryIds((prev) =>
                              prev.filter((id) => id !== cat.id)
                            );
                          }}
                          title="Delete custom category (past transactions keep their category name)"
                          aria-label={`Delete ${cat.name}`}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  {isEditing && (
                    <div className="pl-11 grid grid-cols-7 sm:grid-cols-12 gap-1.5 pt-1">
                      {ICON_CATALOG.map((item) => {
                        const selected = cat.icon === item.name;
                        return (
                          <button
                            key={item.name}
                            type="button"
                            title={item.label}
                            onClick={() =>
                              setLocalCats((prev) =>
                                prev.map((c) =>
                                  c.id === cat.id
                                    ? { ...c, icon: item.name }
                                    : c
                                )
                              )
                            }
                            className={`min-h-[34px] rounded-lg border flex items-center justify-center transition-colors ${
                              selected
                                ? 'border-slate-900 dark:border-teal-500 bg-slate-900 dark:bg-teal-600 text-white'
                                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            <CategoryIcon name={item.name} className="w-3.5 h-3.5" />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => void onSaveCategories(localCats, localPrimaryIds)}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
            >
              Save Categories to Google Sheets
            </button>
          </div>
        </section>
      )}

      {/* SECTION 3: ACCOUNTS & PAYMENT METHODS */}
      {section === 'accounts' && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Accounts
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Track Cash, Bank, and custom accounts. Set opening balances to match your real starting cash and bank amounts.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
              <input
                type="text"
                placeholder="Account name (e.g., Savings)"
                value={newAccName}
                onChange={(e) => setNewAccName(e.target.value)}
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <select
                value={newAccType}
                onChange={(e) =>
                  setNewAccType(e.target.value as Account['type'])
                }
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="Bank">Bank</option>
                <option value="Cash">Cash</option>
                <option value="Wallet">Wallet</option>
                <option value="Credit">Credit</option>
                <option value="Investment">Investment</option>
                <option value="Other">Other</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder="Opening"
                  value={newAccBalance}
                  onChange={(e) => setNewAccBalance(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={addLocalAccount}
                  className="min-h-[42px] px-3.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold shrink-0"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {localAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className={`p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center ${
                    !acc.isActive ? 'opacity-50' : ''
                  }`}
                >
                  <input
                    type="text"
                    value={acc.name}
                    onChange={(e) =>
                      setLocalAccounts((prev) =>
                        prev.map((a) =>
                          a.id === acc.id ? { ...a, name: e.target.value } : a
                        )
                      )
                    }
                    className="sm:col-span-4 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm font-medium text-slate-900 dark:text-slate-100"
                  />
                  <select
                    value={acc.type}
                    onChange={(e) =>
                      setLocalAccounts((prev) =>
                        prev.map((a) =>
                          a.id === acc.id
                            ? { ...a, type: e.target.value as Account['type'] }
                            : a
                        )
                      )
                    }
                    className="sm:col-span-3 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                    <option value="Wallet">Wallet</option>
                    <option value="Credit">Credit</option>
                    <option value="Investment">Investment</option>
                    <option value="Other">Other</option>
                  </select>
                  <div className="sm:col-span-3 flex items-center gap-1.5">
                    <span className="text-xs text-slate-400">Opening:</span>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={acc.openingBalance}
                      onChange={(e) =>
                        setLocalAccounts((prev) =>
                          prev.map((a) =>
                            a.id === acc.id
                              ? {
                                  ...a,
                                  openingBalance:
                                    parseFloat(e.target.value) || 0,
                                }
                              : a
                          )
                        )
                      }
                      className="w-full min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 text-xs font-mono text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end">
                    <button
                      type="button"
                      onClick={() =>
                        setLocalAccounts((prev) =>
                          prev.map((a) =>
                            a.id === acc.id
                              ? { ...a, isActive: !a.isActive }
                              : a
                          )
                        )
                      }
                      className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {acc.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!isOnline}
                onClick={() => void onSaveAccounts(localAccounts)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
              >
                Save Accounts
              </button>
            </div>
          </section>

          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Payment Methods
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Customize available payment options and set your default for rapid expense entry.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Add payment method (e.g., Credit Card, NetBanking)…"
                value={newPaymentMethod}
                onChange={(e) => setNewPaymentMethod(e.target.value)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  const trimmed = newPaymentMethod.trim();
                  if (!trimmed || localPaymentMethods.includes(trimmed)) return;
                  setLocalPaymentMethods((prev) => [...prev, trimmed]);
                  setNewPaymentMethod('');
                }}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold"
              >
                Add
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {localPaymentMethods.map((method) => (
                <div
                  key={method}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <label className="flex items-center gap-2.5 text-sm text-slate-800 dark:text-slate-200 cursor-pointer">
                    <input
                      type="radio"
                      name="default-payment-method"
                      checked={localDefaultPayment === method}
                      onChange={() => setLocalDefaultPayment(method)}
                      className="accent-teal-600"
                    />
                    <span>{method}</span>
                    {localDefaultPayment === method && (
                      <span className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                        · Default
                      </span>
                    )}
                  </label>
                  {localPaymentMethods.length > 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        const next = localPaymentMethods.filter(
                          (m) => m !== method
                        );
                        setLocalPaymentMethods(next);
                        if (localDefaultPayment === method && next[0]) {
                          setLocalDefaultPayment(next[0]);
                        }
                      }}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                      aria-label={`Remove ${method}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!isOnline}
                onClick={() =>
                  void onSaveSettings(
                    {
                      ...workbook.settings,
                      paymentMethods: localPaymentMethods,
                      preferredPaymentMethod: localDefaultPayment,
                    },
                    'Update payment methods and default payment selection in Google Sheets.'
                  )
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
              >
                Save Payment Methods
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SECTION 4: BUDGETS & ALERTS */}
      {section === 'budgets' && (
        <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Monthly Budgets &amp; Alerts
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set an overall monthly spending limit and optional category budgets. Alerts inform you without blocking transaction entry.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Overall Monthly Spending Budget ({workbook.settings.currency})
              </label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                placeholder="e.g., 30000"
                value={overallBudgetStr}
                onChange={(e) => setOverallBudgetStr(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 text-sm font-mono text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={alertsEnabled}
                  onChange={(e) => setAlertsEnabled(e.target.checked)}
                  className="accent-teal-600 w-4 h-4"
                />
                <span>Enable budget warning thresholds</span>
              </label>
              <div className="grid grid-cols-3 gap-2">
                <label className="text-[11px] text-slate-500 dark:text-slate-400">
                  Warning %
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={warnThreshold}
                    onChange={(e) => setWarnThreshold(e.target.value)}
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 dark:text-slate-400">
                  High %
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={critThreshold}
                    onChange={(e) => setCritThreshold(e.target.value)}
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
                <label className="text-[11px] text-slate-500 dark:text-slate-400">
                  Exceeded %
                  <input
                    type="number"
                    min="1"
                    max="200"
                    value={exceedThreshold}
                    onChange={(e) => setExceedThreshold(e.target.value)}
                    className="mt-1 w-full min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2 font-mono text-xs text-slate-900 dark:text-white"
                  />
                </label>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Category Monthly Budgets
            </h3>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={newBudgetCategory}
                onChange={(e) => setNewBudgetCategory(e.target.value)}
                className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs text-slate-900 dark:text-slate-100"
              >
                {expenseCatNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
              <input
                type="number"
                inputMode="decimal"
                placeholder="Monthly limit"
                value={newBudgetAmount}
                onChange={(e) => setNewBudgetAmount(e.target.value)}
                className="sm:w-44 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 text-xs font-mono text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={addCategoryBudget}
                className="min-h-[42px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold whitespace-nowrap"
              >
                Add / Update
              </button>
            </div>

            {localBudgets.filter((b) => b.category !== 'OVERALL').length ===
            0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No per-category budgets added yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {localBudgets
                  .filter((b) => b.category !== 'OVERALL')
                  .map((b) => (
                    <li
                      key={b.id}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {b.category}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {b.period} limit
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatCurrency(b.amount, workbook.settings.currency)}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setLocalBudgets((prev) =>
                              prev.filter((item) => item.id !== b.id)
                            )
                          }
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                          aria-label={`Delete ${b.category} budget`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  ))}
              </ul>
            )}
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => {
                const overallAmt = Math.max(0, parseFloat(overallBudgetStr) || 0);
                const otherBudgets = localBudgets.filter(
                  (b) => b.category !== 'OVERALL'
                );
                const nextBudgets: Budget[] =
                  overallAmt > 0
                    ? [
                        {
                          id: 'bud_overall_monthly',
                          category: 'OVERALL',
                          amount: overallAmt,
                          period: 'Monthly',
                          startDate: toLocalDateString(),
                          endDate: '',
                          createdAt: new Date().toISOString(),
                        },
                        ...otherBudgets,
                      ]
                    : otherBudgets;

                const nextSettings: AppSettings = {
                  ...workbook.settings,
                  monthlyBudget: overallAmt,
                  budgetAlerts: {
                    enabled: alertsEnabled,
                    warning: parseInt(warnThreshold, 10) || 75,
                    critical: parseInt(critThreshold, 10) || 90,
                    exceeded: parseInt(exceedThreshold, 10) || 100,
                  },
                };

                void onSaveBudgets(nextBudgets, nextSettings);
              }}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold hover:bg-slate-800 dark:hover:bg-teal-500 disabled:opacity-50"
            >
              Save Budgets to Google Sheets
            </button>
          </div>
        </section>
      )}

      {/* SECTION 5: DATA MANAGEMENT, SYNC & RECOVERY */}
      {section === 'data' && (
        <div className="space-y-6">
          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  Google Sheets Connection
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Workbook: No Balance - My Financial Data · Last synced{' '}
                  {formatRelativeSyncTime(workbook.lastSyncedAt)}
                </p>
              </div>
              <a
                href={workbook.spreadsheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap self-start"
              >
                <span>Open in Google Sheets</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">Status</p>
                <p className="mt-1 font-semibold text-slate-900 dark:text-white capitalize">
                  {!isOnline
                    ? 'Offline'
                    : syncStatus === 'auth_expired'
                    ? 'Reconnect required'
                    : syncStatus === 'error'
                    ? 'Sync error'
                    : 'Connected'}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">
                  Recorded Transactions
                </p>
                <p className="mt-1 font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                  {workbook.transactions.length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800">
                <p className="text-slate-500 dark:text-slate-400">
                  Spreadsheet ID
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate">
                  {workbook.spreadsheetId}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                disabled={!isOnline || isSyncing}
                onClick={onManualSync}
                className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`}
                />
                <span>Sync Now</span>
              </button>

              <button
                type="button"
                onClick={() => exportWorkbookToExcel(workbook)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                <span>Export to Excel (.xlsx)</span>
              </button>

              <button
                type="button"
                onClick={() => exportTransactionsToCsv(workbook)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <FileText className="w-4 h-4 text-slate-500" />
                <span>Export Transactions CSV</span>
              </button>
            </div>
          </section>

          {/* Reconnect / Disconnect */}
          <section className="rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Account Connection &amp; Recovery
            </h2>

            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={onReconnect}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-2"
              >
                <Link2 className="w-4 h-4" />
                <span>Reconnect Google Account</span>
              </button>
              <button
                type="button"
                onClick={onDisconnect}
                className="min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 inline-flex items-center gap-2"
              >
                <Unlink className="w-4 h-4" />
                <span>Disconnect Google Account</span>
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800 p-4 space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                <ShieldAlert className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>Data Recovery Instructions</span>
              </div>
              <p>
                Your financial records live exclusively inside your personal Google Drive spreadsheet named{' '}
                <strong>No Balance - My Financial Data</strong>. Disconnecting or signing out never deletes your Google Sheet.
              </p>
              <p>
                If you accidentally edit or delete rows directly in Google Sheets, open the spreadsheet via the button above and select{' '}
                <strong>File → Version history → See version history</strong> to restore any earlier snapshot. Then tap{' '}
                <strong>Sync Now</strong> in No Balance.
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
