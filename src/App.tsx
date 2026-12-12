import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Loader2, CheckCircle2, AlertCircle, X } from 'lucide-react';
import {
  Account,
  AppSettings,
  Budget,
  Category,
  ConfirmationRequest,
  DateRangeFilter,
  SyncConflict,
  SyncStatus,
  Transaction,
  WorkbookData,
} from './types/finance';
import {
  clearInMemoryToken,
  disconnectGoogleAccount,
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
} from './services/auth';
import {
  appendTransactionToSheet,
  AuthExpiredError,
  deleteTransactionFromSheet,
  initializeOrLoadWorkbook,
  loadCachedWorkbook,
  loadOfflineDrafts,
  loadWorkbookById,
  saveAccountsToSheet,
  saveBudgetsToSheet,
  saveCachedWorkbook,
  saveCategoriesToSheet,
  saveOfflineDrafts,
  saveSettingsToSheet,
  SyncConflictError,
  updateTransactionInSheet,
} from './services/sheetsDb';
import { formatCurrency, getPresetDateRange } from './utils/format';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AppShell, NavTab } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { ConfirmModal, ConflictModal } from './components/ConfirmModal';
import { BrandMark } from './components/BrandMark';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
}

export default function App() {
  const isOnline = useOnlineStatus();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [workbook, setWorkbook] = useState<WorkbookData | null>(null);
  const [offlineDrafts, setOfflineDrafts] = useState<Transaction[]>([]);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [initError, setInitError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [dateRange, setDateRange] = useState<DateRangeFilter>(() =>
    getPresetDateRange('this_month')
  );

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  const [confirmRequest, setConfirmRequest] =
    useState<ConfirmationRequest | null>(null);
  const [syncConflict, setSyncConflict] = useState<SyncConflict | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'success') => {
      const id = Date.now();
      setToast({ id, text, tone });
      window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 4200);
    },
    []
  );

  // Sync light/dark theme class on <html>
  const theme = workbook?.settings.theme ?? 'light';
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0B0F17' : '#0F172A');
    }
  }, [theme]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = initAuth(
      (authedUser, token) => {
        setUser(authedUser);
        setAccessToken(token);
        setAuthReady(true);
      },
      (maybeUser) => {
        setUser(maybeUser);
        setAccessToken(null);
        setAuthReady(true);
        if (maybeUser && !navigator.onLine) {
          const cached = loadCachedWorkbook(maybeUser.uid);
          if (cached) {
            setWorkbook(cached);
            setOfflineDrafts(loadOfflineDrafts(maybeUser.uid));
            setSyncStatus('offline');
          }
        }
      }
    );
    return () => unsub();
  }, []);

  const handleApiError = useCallback(
    (err: unknown, fallbackMessage: string) => {
      if (err instanceof AuthExpiredError) {
        clearInMemoryToken();
        setAccessToken(null);
        setSyncStatus('auth_expired');
        showToast(err.message, 'error');
        return;
      }
      setSyncStatus('error');
      const msg = err instanceof Error ? err.message : fallbackMessage;
      showToast(msg, 'error');
    },
    [showToast]
  );

  const bootstrapWorkbook = useCallback(
    async (authedUser: User, token: string) => {
      setSyncStatus('initializing');
      setInitError(null);
      try {
        const drafts = loadOfflineDrafts(authedUser.uid);
        setOfflineDrafts(drafts);

        const data = await initializeOrLoadWorkbook(authedUser.uid, token);
        setWorkbook(data);
        setSyncStatus('synced');
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          clearInMemoryToken();
          setAccessToken(null);
          setSyncStatus('auth_expired');
          setAuthError(err.message);
        } else {
          setSyncStatus('error');
          setInitError(
            err instanceof Error
              ? err.message
              : 'Failed to load or initialize your Google Sheets workbook.'
          );
        }
      }
    },
    []
  );

  const handleSignIn = async (forceConsent = false) => {
    setIsSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn(forceConsent);
      setUser(result.user);
      setAccessToken(result.accessToken);
      await bootstrapWorkbook(result.user, result.accessToken);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed.';
      setAuthError(msg);
      showToast(msg, 'error');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleManualSync = useCallback(async () => {
    if (!user || !workbook) return;
    if (!isOnline) {
      showToast('You are offline. Connect to the internet to sync.', 'info');
      return;
    }
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      return;
    }

    setSyncStatus('syncing');
    try {
      const fresh = await loadWorkbookById(
        user.uid,
        workbook.spreadsheetId,
        token
      );
      setWorkbook(fresh);
      setSyncStatus('synced');
      showToast('Synced with Google Sheets', 'success');
    } catch (err) {
      handleApiError(err, 'Could not refresh data from Google Sheets.');
    }
  }, [user, workbook, isOnline, accessToken, showToast, handleApiError]);

  const handleSyncOfflineDrafts = useCallback(async () => {
    if (!user || !workbook || offlineDrafts.length === 0 || !isOnline) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      return;
    }

    setSyncStatus('syncing');
    const remaining: Transaction[] = [];
    let uploadedCount = 0;

    for (const draft of offlineDrafts) {
      try {
        const cleanTx: Transaction = { ...draft, isOfflineDraft: false };
        await appendTransactionToSheet(workbook.spreadsheetId, cleanTx, token);
        uploadedCount++;
      } catch (err) {
        if (err instanceof AuthExpiredError) {
          remaining.push(draft);
          handleApiError(err, 'Session expired while syncing drafts.');
          break;
        }
        remaining.push(draft);
      }
    }

    setOfflineDrafts(remaining);
    saveOfflineDrafts(user.uid, remaining);

    if (uploadedCount > 0) {
      try {
        const fresh = await loadWorkbookById(
          user.uid,
          workbook.spreadsheetId,
          token
        );
        setWorkbook(fresh);
        setSyncStatus('synced');
        showToast(
          `Synced ${uploadedCount} offline draft${uploadedCount > 1 ? 's' : ''} to Google Sheets`,
          'success'
        );
      } catch (err) {
        handleApiError(err, 'Drafts uploaded, but refresh failed.');
      }
    }
  }, [
    user,
    workbook,
    offlineDrafts,
    isOnline,
    accessToken,
    handleApiError,
    showToast,
  ]);

  // Auto-sync drafts when connectivity returns
  useEffect(() => {
    if (isOnline && user && workbook && accessToken && offlineDrafts.length > 0) {
      void handleSyncOfflineDrafts();
    }
  }, [isOnline, user, workbook, accessToken, offlineDrafts.length, handleSyncOfflineDrafts]);

  // Combined transactions (synced + clearly tagged offline drafts)
  const mergedTransactions = useMemo(() => {
    const synced = workbook?.transactions ?? [];
    const syncedIds = new Set(synced.map((t) => t.id));
    const pending = offlineDrafts
      .filter((d) => !syncedIds.has(d.id))
      .map((d) => ({ ...d, isOfflineDraft: true }));

    return [...pending, ...synced].sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = b.time.localeCompare(a.time);
      if (timeCmp !== 0) return timeCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [workbook?.transactions, offlineDrafts]);

  // ---------- Transaction Handlers ----------

  const handleSaveNewTransaction = async (tx: Transaction) => {
    if (!user || !workbook) throw new Error('Workbook not initialized.');

    if (!isOnline) {
      const draft: Transaction = { ...tx, isOfflineDraft: true };
      const nextDrafts = [draft, ...offlineDrafts];
      setOfflineDrafts(nextDrafts);
      saveOfflineDrafts(user.uid, nextDrafts);
      showToast(
        'Saved as local offline draft (not yet synced to Google Drive)',
        'info'
      );
      return;
    }

    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      throw new Error('Your Google session expired. Please reconnect to save.');
    }

    setSyncStatus('syncing');
    try {
      await appendTransactionToSheet(workbook.spreadsheetId, tx, token);
      const nextWorkbook: WorkbookData = {
        ...workbook,
        transactions: [tx, ...workbook.transactions],
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');
      showToast(`${tx.type} saved to Google Sheets`, 'success');
    } catch (err) {
      handleApiError(err, 'Failed to save transaction to Google Sheets.');
      throw err;
    }
  };

  const executeEditTransaction = async (
    updatedTx: Transaction,
    originalUpdatedAt: string,
    forceOverwrite = false
  ) => {
    if (!user || !workbook) return;

    // If editing an unsynced offline draft, update locally
    if (offlineDrafts.some((d) => d.id === updatedTx.id)) {
      const nextDrafts = offlineDrafts.map((d) =>
        d.id === updatedTx.id ? { ...updatedTx, isOfflineDraft: true } : d
      );
      setOfflineDrafts(nextDrafts);
      saveOfflineDrafts(user.uid, nextDrafts);
      showToast('Updated local offline draft', 'info');
      return;
    }

    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      throw new Error('Google session expired. Please reconnect to update.');
    }

    setSyncStatus('syncing');
    try {
      await updateTransactionInSheet(
        workbook.spreadsheetId,
        updatedTx,
        originalUpdatedAt,
        token,
        forceOverwrite
      );
      const nextWorkbook: WorkbookData = {
        ...workbook,
        transactions: workbook.transactions.map((t) =>
          t.id === updatedTx.id ? updatedTx : t
        ),
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');
      showToast('Transaction updated in Google Sheets', 'success');
    } catch (err) {
      if (err instanceof SyncConflictError) {
        setSyncStatus('synced');
        setSyncConflict({
          transactionId: updatedTx.id,
          localTransaction: err.localTransaction,
          remoteTransaction: err.remoteTransaction,
        });
        return;
      }
      handleApiError(err, 'Failed to update transaction.');
      throw err;
    }
  };

  const handleRequestEditTransaction = async (
    updatedTx: Transaction,
    originalUpdatedAt: string
  ) => {
    if (!workbook) return;
    // Mandatory explicit user confirmation before mutating existing spreadsheet row
    await new Promise<void>((resolve) => {
      setConfirmRequest({
        title: 'Update transaction in Google Sheets?',
        description:
          'This will update the existing row in your Transactions worksheet.',
        confirmLabel: 'Update Row',
        details: [
          `Type: ${updatedTx.type} · Amount: ${formatCurrency(
            updatedTx.amount,
            workbook.settings.currency
          )}`,
          `Category: ${
            updatedTx.type === 'Transfer'
              ? `${updatedTx.fromAccount} → ${updatedTx.toAccount}`
              : updatedTx.category
          }`,
          `Date: ${updatedTx.date} at ${updatedTx.time}`,
        ],
        onConfirm: async () => {
          await executeEditTransaction(updatedTx, originalUpdatedAt, false);
          resolve();
        },
      });
      resolve();
    });
  };

  const handleRequestDeleteTransaction = (tx: Transaction) => {
    if (!user || !workbook) return;

    const isDraft = Boolean(tx.isOfflineDraft);
    setConfirmRequest({
      title: isDraft
        ? 'Delete local offline draft?'
        : 'Delete transaction from Google Sheets?',
      description: isDraft
        ? 'This unsynced draft will be permanently removed from this device.'
        : 'This will permanently delete the matching row from your Transactions worksheet in Google Drive. Balances and analytics will recalculate immediately.',
      confirmLabel: 'Delete',
      tone: 'danger',
      details: [
        `${tx.type}: ${formatCurrency(tx.amount, workbook.settings.currency)}`,
        tx.type === 'Transfer'
          ? `${tx.fromAccount} → ${tx.toAccount}`
          : `${tx.description || tx.category} (${tx.paymentMethod})`,
        `Date: ${tx.date} at ${tx.time}`,
      ],
      onConfirm: async () => {
        if (isDraft) {
          const nextDrafts = offlineDrafts.filter((d) => d.id !== tx.id);
          setOfflineDrafts(nextDrafts);
          saveOfflineDrafts(user.uid, nextDrafts);
          showToast('Offline draft deleted', 'info');
          return;
        }

        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }

        setSyncStatus('syncing');
        try {
          await deleteTransactionFromSheet(
            workbook.spreadsheetId,
            tx.id,
            token
          );
          const nextWorkbook: WorkbookData = {
            ...workbook,
            transactions: workbook.transactions.filter((t) => t.id !== tx.id),
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Transaction deleted from Google Sheets', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to delete transaction.');
        }
      },
    });
  };

  // ---------- Settings / Categories / Accounts / Budgets Handlers (with confirmation) ----------

  const handleSaveSettings = async (nextSettings: AppSettings, summary: string) => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Save settings to Google Sheets?',
      description: summary,
      confirmLabel: 'Save Settings',
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        setSyncStatus('syncing');
        try {
          await saveSettingsToSheet(workbook.spreadsheetId, nextSettings, token);
          const nextWorkbook: WorkbookData = {
            ...workbook,
            settings: nextSettings,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Preferences saved to Google Sheets', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to save settings.');
        }
      },
    });
  };

  const handleSaveCategories = async (
    nextCategories: Category[],
    nextPrimaryIds: string[]
  ) => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Update Categories worksheet?',
      description:
        'Your category list, custom order, icons, and primary 9 expense grid will be synced to Google Sheets. Existing historical transactions will not be altered.',
      confirmLabel: 'Save Categories',
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        setSyncStatus('syncing');
        try {
          const nextSettings: AppSettings = {
            ...workbook.settings,
            primaryExpenseCategoryIds: nextPrimaryIds,
          };
          await saveCategoriesToSheet(
            workbook.spreadsheetId,
            nextCategories,
            nextSettings,
            token
          );
          const iconMap = { ...nextSettings.categoryIcons };
          for (const c of nextCategories) iconMap[c.id] = c.icon;
          const nextWorkbook: WorkbookData = {
            ...workbook,
            categories: nextCategories,
            settings: { ...nextSettings, categoryIcons: iconMap },
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Categories saved to Google Sheets', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to save categories.');
        }
      },
    });
  };

  const handleSaveAccounts = async (nextAccounts: Account[]) => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Update Accounts worksheet?',
      description:
        'Your account list, types, opening balances, and active status will be updated in Google Sheets.',
      confirmLabel: 'Save Accounts',
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        setSyncStatus('syncing');
        try {
          await saveAccountsToSheet(workbook.spreadsheetId, nextAccounts, token);
          const nextWorkbook: WorkbookData = {
            ...workbook,
            accounts: nextAccounts,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Accounts saved to Google Sheets', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to save accounts.');
        }
      },
    });
  };

  const handleSaveBudgets = async (
    nextBudgets: Budget[],
    nextSettings: AppSettings
  ) => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Update Budgets and alert thresholds?',
      description:
        'Your monthly budget limits and warning thresholds will be saved to the Budgets and Settings worksheets.',
      confirmLabel: 'Save Budgets',
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        setSyncStatus('syncing');
        try {
          await saveBudgetsToSheet(workbook.spreadsheetId, nextBudgets, token);
          await saveSettingsToSheet(workbook.spreadsheetId, nextSettings, token);
          const nextWorkbook: WorkbookData = {
            ...workbook,
            budgets: nextBudgets,
            settings: nextSettings,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Budgets saved to Google Sheets', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to save budgets.');
        }
      },
    });
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setAccessToken(null);
    setWorkbook(null);
    setOfflineDrafts([]);
    setSyncStatus('idle');
    showToast('Signed out', 'info');
  };

  const handleDisconnect = () => {
    setConfirmRequest({
      title: 'Disconnect Google account?',
      description:
        'This revokes the active session token, clears local cached data on this device, and signs you out. Your spreadsheet in Google Drive will NOT be deleted.',
      confirmLabel: 'Disconnect',
      tone: 'danger',
      onConfirm: async () => {
        await disconnectGoogleAccount(user?.uid);
        setUser(null);
        setAccessToken(null);
        setWorkbook(null);
        setOfflineDrafts([]);
        setSyncStatus('idle');
        showToast('Google account disconnected', 'info');
      },
    });
  };

  // ---------- Render States ----------

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0B0F17] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3">
          <BrandMark className="w-10 h-10" />
          <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
        </div>
      </div>
    );
  }

  // Not authenticated (or needs in-memory OAuth token reconnect while online)
  if (!user || (!accessToken && !workbook)) {
    return (
      <WelcomeScreen
        returningUser={user}
        isSigningIn={isSigningIn}
        error={authError}
        onSignIn={() => void handleSignIn(false)}
        onSignOut={() => void handleSignOut()}
      />
    );
  }

  // Initializing / creating workbook for first-time or returning user
  if (!workbook) {
    return (
      <div className="min-h-screen bg-[#F8F9FA] dark:bg-[#0B0F17] flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-8 text-center space-y-4">
          <BrandMark className="w-10 h-10 mx-auto" />
          {initError ? (
            <>
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Could not connect to Google Sheets
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {initError}
              </p>
              <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={() => void handleSignIn(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-sm font-semibold"
                >
                  Retry Connection
                </button>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200"
                >
                  Sign Out
                </button>
              </div>
            </>
          ) : (
            <>
              <Loader2 className="w-6 h-6 animate-spin text-teal-600 mx-auto" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Preparing your financial workbook
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Checking Google Drive for &ldquo;No Balance - My Financial Data&rdquo; and syncing your worksheets…
              </p>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <AppShell
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenAddTransaction={() => {
          setEditingTx(null);
          setTxModalOpen(true);
        }}
        user={user}
        syncStatus={syncStatus}
        lastSyncedAt={workbook.lastSyncedAt}
        isOnline={isOnline}
        offlineDraftCount={offlineDrafts.length}
        onManualSync={() => void handleManualSync()}
        onSyncDrafts={() => void handleSyncOfflineDrafts()}
        onReconnect={() => void handleSignIn(true)}
      >
        {activeTab === 'home' && (
          <DashboardView
            transactions={mergedTransactions}
            categories={workbook.categories}
            accounts={workbook.accounts}
            settings={workbook.settings}
            budgets={workbook.budgets}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            onOpenAddTransaction={() => {
              setEditingTx(null);
              setTxModalOpen(true);
            }}
            onEditTransaction={(tx) => {
              setEditingTx(tx);
              setTxModalOpen(true);
            }}
            onNavigate={setActiveTab}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            transactions={mergedTransactions}
            categories={workbook.categories}
            settings={workbook.settings}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            onEditTransaction={(tx) => {
              setEditingTx(tx);
              setTxModalOpen(true);
            }}
            onDeleteTransaction={handleRequestDeleteTransaction}
            onOpenAddTransaction={() => {
              setEditingTx(null);
              setTxModalOpen(true);
            }}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            transactions={mergedTransactions}
            categories={workbook.categories}
            settings={workbook.settings}
            budgets={workbook.budgets}
            dateRange={dateRange}
            onDateRangeChange={setDateRange}
            onEditTransaction={(tx) => {
              setEditingTx(tx);
              setTxModalOpen(true);
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            user={user}
            workbook={workbook}
            syncStatus={syncStatus}
            isOnline={isOnline}
            onSaveSettings={handleSaveSettings}
            onSaveCategories={handleSaveCategories}
            onSaveAccounts={handleSaveAccounts}
            onSaveBudgets={handleSaveBudgets}
            onManualSync={() => void handleManualSync()}
            onReconnect={() => void handleSignIn(true)}
            onSignOut={() => void handleSignOut()}
            onDisconnect={handleDisconnect}
          />
        )}
      </AppShell>

      {/* Fast One-Handed Add / Edit Transaction Sheet */}
      <TransactionModal
        isOpen={txModalOpen}
        editingTransaction={editingTx}
        categories={workbook.categories}
        accounts={workbook.accounts}
        settings={workbook.settings}
        isOnline={isOnline}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
        }}
        onSaveNew={handleSaveNewTransaction}
        onSaveEdit={handleRequestEditTransaction}
      />

      {/* Mandatory User Confirmation Dialog for Destructive / Mutating Workspace Operations */}
      <ConfirmModal
        request={confirmRequest}
        onClose={() => setConfirmRequest(null)}
      />

      {/* Cross-Device Conflict Resolution Dialog */}
      <ConflictModal
        conflict={syncConflict}
        currency={workbook.settings.currency}
        onKeepLocal={async () => {
          if (!syncConflict) return;
          const target = syncConflict;
          setSyncConflict(null);
          await executeEditTransaction(
            target.localTransaction,
            target.remoteTransaction.updatedAt,
            true
          );
        }}
        onKeepRemote={async () => {
          setSyncConflict(null);
          await handleManualSync();
        }}
        onDismiss={() => setSyncConflict(null)}
      />

      {/* Non-intrusive Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-4 right-4 left-4 sm:left-auto z-50 flex items-center justify-between gap-3 sm:max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] px-4 py-3 shadow-lg"
        >
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100">
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}
