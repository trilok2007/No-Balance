import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import { Loader2, CheckCircle2, AlertCircle, X, Share2 } from 'lucide-react';
import {
  Account,
  AmountSplitParticipant,
  AppSettings,
  Budget,
  Category,
  CategoryType,
  ConfirmationRequest,
  DateRangeFilter,
  Receivable,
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
  saveReceivablesToSheet,
  saveSettingsToSheet,
  SyncConflictError,
  updateTransactionInSheet,
} from './services/sheetsDb';
import {
  deletePaymentQrFromDrive,
  fetchPaymentQrFile,
  findPaymentQrInDrive,
  uploadPaymentQrToDrive,
} from './services/qrStorage';
import {
  cleanupReceivablesAfterTransactionDelete,
  inspectDeleteTransactionReceivables,
  reconcileReceivablesForTransaction,
} from './services/receivablesSync';
import {
  formatCurrency,
  formatDisplayDate,
  generateId,
  getPresetDateRange,
} from './utils/format';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { WelcomeScreen } from './components/WelcomeScreen';
import { AppShell, NavTab } from './components/AppShell';
import { DashboardView } from './components/DashboardView';
import { HistoryView } from './components/HistoryView';
import { MoneyReceivedView } from './components/MoneyReceivedView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { TransactionModal } from './components/TransactionModal';
import { SharePaymentModal } from './components/SharePaymentModal';
import { ConfirmModal, ConflictModal } from './components/ConfirmModal';
import { BrandMark } from './components/BrandMark';

interface SharePayload {
  totalAmount: number;
  participants: AmountSplitParticipant[];
}

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error' | 'info';
  actionLabel?: string;
  onAction?: () => void;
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

  // Payment QR (loaded privately via Google Drive Bearer auth, kept strictly in memory)
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [qrLoading, setQrLoading] = useState(false);

  // Share Group Payment Modal state
  const [sharePayload, setSharePayload] = useState<SharePayload | null>(null);

  const [confirmRequest, setConfirmRequest] =
    useState<ConfirmationRequest | null>(null);
  const [syncConflict, setSyncConflict] = useState<SyncConflict | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = useCallback(
    (
      text: string,
      tone: ToastMessage['tone'] = 'success',
      action?: { label: string; onClick: () => void }
    ) => {
      const id = Date.now();
      setToast({
        id,
        text,
        tone,
        actionLabel: action?.label,
        onAction: action?.onClick,
      });
      window.setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, action ? 7000 : 4200);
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

  // Privately load user's uploaded Payment QR from Google Drive (never exposed publicly)
  const loadPrivateQrCode = useCallback(
    async (data: WorkbookData, token: string, uid: string) => {
      setQrLoading(true);
      try {
        let fileId = data.settings.paymentQrFileId;
        let mimeType = data.settings.paymentQrMimeType;
        let fileName = data.settings.paymentQrFileName;

        // Fallback discovery across devices if settings hadn't saved fileId yet
        if (!fileId) {
          const discovered = await findPaymentQrInDrive(token);
          if (discovered) {
            fileId = discovered.fileId;
            mimeType = discovered.mimeType;
            fileName = discovered.fileName;
            const patchedSettings: AppSettings = {
              ...data.settings,
              paymentQrFileId: fileId,
              paymentQrMimeType: mimeType,
              paymentQrFileName: fileName,
            };
            const patchedData = { ...data, settings: patchedSettings };
            setWorkbook(patchedData);
            saveCachedWorkbook(uid, patchedData);
          }
        }

        if (fileId) {
          const file = await fetchPaymentQrFile(
            fileId,
            token,
            mimeType,
            fileName
          );
          setQrFile(file);
        } else {
          setQrFile(null);
        }
      } catch {
        // Non-fatal; user can still use the app or re-upload QR
        setQrFile(null);
      } finally {
        setQrLoading(false);
      }
    },
    []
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
        void loadPrivateQrCode(data, token, authedUser.uid);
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
    [loadPrivateQrCode]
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
      void loadPrivateQrCode(fresh, token, user.uid);
      showToast('Synced with Google Sheets', 'success');
    } catch (err) {
      handleApiError(err, 'Could not refresh data from Google Sheets.');
    }
  }, [
    user,
    workbook,
    isOnline,
    accessToken,
    showToast,
    handleApiError,
    loadPrivateQrCode,
  ]);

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
    let workingReceivables = workbook.receivables || [];
    let receivablesChanged = false;

    for (const draft of offlineDrafts) {
      try {
        const cleanTx: Transaction = { ...draft, isOfflineDraft: false };
        await appendTransactionToSheet(workbook.spreadsheetId, cleanTx, token);
        const recResult = reconcileReceivablesForTransaction(
          workingReceivables,
          cleanTx
        );
        if (recResult.changed) {
          workingReceivables = recResult.nextReceivables;
          receivablesChanged = true;
        }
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

    if (receivablesChanged) {
      try {
        await saveReceivablesToSheet(
          workbook.spreadsheetId,
          workingReceivables,
          token
        );
      } catch {
        // Non-fatal; will reconcile on next edit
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
  }, [
    isOnline,
    user,
    workbook,
    accessToken,
    offlineDrafts.length,
    handleSyncOfflineDrafts,
  ]);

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

  const pendingReceivablesCount = useMemo(
    () =>
      (workbook?.receivables || []).filter((r) => r.status === 'Pending')
        .length,
    [workbook?.receivables]
  );

  // ---------- Quick Custom Category Creation (Feature 1) ----------

  const handleQuickCreateCategory = async (params: {
    name: string;
    icon: string;
    type: CategoryType;
  }): Promise<Category> => {
    if (!user || !workbook) throw new Error('Workbook not initialized.');
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      throw new Error('Your Google session expired. Please reconnect.');
    }

    const sameTypeCount = workbook.categories.filter(
      (c) => c.type === params.type
    ).length;

    const newCat: Category = {
      id: generateId(params.type === 'Expense' ? 'cat_exp' : 'cat_inc'),
      name: params.name.trim(),
      type: params.type,
      displayOrder: sameTypeCount + 1,
      isActive: true,
      createdAt: new Date().toISOString(),
      icon: params.icon || 'Tag',
      isPrimary: false,
    };

    const nextCategories = [...workbook.categories, newCat];
    const nextSettings: AppSettings = {
      ...workbook.settings,
      categoryIcons: {
        ...workbook.settings.categoryIcons,
        [newCat.id]: newCat.icon,
      },
    };

    setSyncStatus('syncing');
    try {
      await saveCategoriesToSheet(
        workbook.spreadsheetId,
        nextCategories,
        nextSettings,
        token
      );
      const nextWorkbook: WorkbookData = {
        ...workbook,
        categories: nextCategories,
        settings: nextSettings,
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');
      showToast(`Category "${newCat.name}" added`, 'success');
      return newCat;
    } catch (err) {
      handleApiError(err, 'Could not save new category.');
      throw err;
    }
  };

  // ---------- Transaction Handlers (with Split Transaction & Split Amount Receivables Sync) ----------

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

      // Feature 8A: Automatically create Pending receivables for non-self Split Amount participants
      const recSync = reconcileReceivablesForTransaction(
        workbook.receivables || [],
        tx
      );
      if (recSync.changed) {
        await saveReceivablesToSheet(
          workbook.spreadsheetId,
          recSync.nextReceivables,
          token
        );
      }

      const nextWorkbook: WorkbookData = {
        ...workbook,
        transactions: [tx, ...workbook.transactions],
        receivables: recSync.nextReceivables,
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');

      if (tx.amountSplits && tx.amountSplits.length > 0) {
        const shareData: SharePayload = {
          totalAmount: tx.amount,
          participants: tx.amountSplits,
        };
        showToast(
          `${tx.type} saved & split added to Money Received`,
          'success',
          {
            label: 'Share Split',
            onClick: () => setSharePayload(shareData),
          }
        );
      } else {
        showToast(`${tx.type} saved to Google Sheets`, 'success');
      }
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

      // Feature 10: Reconcile associated receivables transparently without deleting Received records
      const recSync = reconcileReceivablesForTransaction(
        workbook.receivables || [],
        updatedTx
      );
      if (recSync.changed) {
        await saveReceivablesToSheet(
          workbook.spreadsheetId,
          recSync.nextReceivables,
          token
        );
      }

      const nextWorkbook: WorkbookData = {
        ...workbook,
        transactions: workbook.transactions.map((t) =>
          t.id === updatedTx.id ? updatedTx : t
        ),
        receivables: recSync.nextReceivables,
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');

      if (recSync.warnings.length > 0) {
        showToast(recSync.warnings[0], 'info');
      } else {
        showToast('Transaction updated in Google Sheets', 'success');
      }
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

    const previewSync = reconcileReceivablesForTransaction(
      workbook.receivables || [],
      updatedTx
    );

    const details = [
      `Type: ${updatedTx.type} · Amount: ${formatCurrency(
        updatedTx.amount,
        workbook.settings.currency
      )}`,
      `Category: ${
        updatedTx.type === 'Transfer'
          ? `${updatedTx.fromAccount} → ${updatedTx.toAccount}`
          : updatedTx.categorySplits && updatedTx.categorySplits.length > 0
          ? `Split (${updatedTx.categorySplits.length} categories)`
          : updatedTx.category
      }`,
      `Date: ${formatDisplayDate(updatedTx.date, workbook.settings.dateFormat)} at ${
        updatedTx.time
      }`,
      ...previewSync.warnings,
    ];

    await new Promise<void>((resolve) => {
      setConfirmRequest({
        title: 'Update transaction in Google Sheets?',
        description:
          'This will update the existing row in your Transactions worksheet and keep any linked Money Received entries synchronized.',
        confirmLabel: 'Update Row',
        details,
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
    const impact = inspectDeleteTransactionReceivables(
      workbook.receivables || [],
      tx.id
    );

    const details: string[] = [
      `${tx.type}: ${formatCurrency(tx.amount, workbook.settings.currency)}`,
      tx.type === 'Transfer'
        ? `${tx.fromAccount} → ${tx.toAccount}`
        : `${tx.description || tx.category} (${tx.paymentMethod})`,
      `Date: ${formatDisplayDate(tx.date, workbook.settings.dateFormat)} at ${
        tx.time
      }`,
    ];

    if (impact.linkedPending.length > 0) {
      details.push(
        `Money Received: ${impact.linkedPending.length} linked Pending entr${
          impact.linkedPending.length === 1 ? 'y' : 'ies'
        } will be removed.`
      );
    }
    if (impact.linkedReceived.length > 0) {
      details.push(
        `Money Received: ${impact.linkedReceived.length} already-Received record${
          impact.linkedReceived.length === 1 ? '' : 's'
        } will be preserved (not silently deleted).`
      );
    }

    setConfirmRequest({
      title: isDraft
        ? 'Delete local offline draft?'
        : 'Delete transaction from Google Sheets?',
      description: isDraft
        ? 'This unsynced draft will be permanently removed from this device.'
        : 'This will permanently delete the matching row from your Transactions worksheet in Google Drive. Balances and analytics will recalculate immediately.',
      confirmLabel: 'Delete',
      tone: 'danger',
      details,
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

          const cleaned = cleanupReceivablesAfterTransactionDelete(
            workbook.receivables || [],
            tx.id
          );
          if (cleaned.changed) {
            await saveReceivablesToSheet(
              workbook.spreadsheetId,
              cleaned.nextReceivables,
              token
            );
          }

          const nextWorkbook: WorkbookData = {
            ...workbook,
            transactions: workbook.transactions.filter((t) => t.id !== tx.id),
            receivables: cleaned.nextReceivables,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast(
            impact.linkedReceived.length > 0
              ? 'Transaction deleted; already-received payment records preserved'
              : 'Transaction deleted from Google Sheets',
            'success'
          );
        } catch (err) {
          handleApiError(err, 'Failed to delete transaction.');
        }
      },
    });
  };

  // ---------- Money Received Handlers (Strictly Separate from Expenses/Income/Balances) ----------

  const handleToggleReceivableStatus = async (entry: Receivable) => {
    if (!user || !workbook) return;
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      return;
    }

    const nowIso = new Date().toISOString();
    const nextStatus = entry.status === 'Received' ? 'Pending' : 'Received';
    const nextReceivables = (workbook.receivables || []).map((r) =>
      r.id === entry.id
        ? {
            ...r,
            status: nextStatus as Receivable['status'],
            receivedAt: nextStatus === 'Received' ? nowIso : '',
            updatedAt: nowIso,
          }
        : r
    );

    setSyncStatus('syncing');
    try {
      await saveReceivablesToSheet(
        workbook.spreadsheetId,
        nextReceivables,
        token
      );
      const nextWorkbook: WorkbookData = {
        ...workbook,
        receivables: nextReceivables,
        lastSyncedAt: nowIso,
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');
      showToast(
        nextStatus === 'Received'
          ? `Marked ${entry.personName} as Received`
          : `Reverted ${entry.personName} back to Pending`,
        'success'
      );
    } catch (err) {
      handleApiError(err, 'Failed to update status in Google Sheets.');
    }
  };

  const handleSaveManualReceivable = async (
    entry: Receivable,
    isEdit: boolean
  ) => {
    if (!user || !workbook) throw new Error('Workbook not initialized.');
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      throw new Error('Google session expired. Please reconnect.');
    }

    const existing = workbook.receivables || [];
    const nextReceivables = isEdit
      ? existing.map((r) => (r.id === entry.id ? entry : r))
      : [entry, ...existing];

    setSyncStatus('syncing');
    try {
      await saveReceivablesToSheet(
        workbook.spreadsheetId,
        nextReceivables,
        token
      );
      const nextWorkbook: WorkbookData = {
        ...workbook,
        receivables: nextReceivables,
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setSyncStatus('synced');
      showToast(
        isEdit
          ? 'Updated Money Received entry'
          : `Added ${entry.personName} to Money Received`,
        'success'
      );
    } catch (err) {
      handleApiError(err, 'Failed to save Money Received entry.');
      throw err;
    }
  };

  const handleDeleteReceivable = (entry: Receivable) => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Delete Money Received entry?',
      description:
        'This removes the record from your Money Received tracker in Google Sheets. Your expense and income history will not be affected.',
      confirmLabel: 'Delete',
      tone: 'danger',
      details: [
        `Person: ${entry.personName}`,
        `Amount: ${formatCurrency(entry.amount, workbook.settings.currency)} (${entry.status})`,
        `Date: ${formatDisplayDate(entry.date, workbook.settings.dateFormat)}`,
      ],
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        const nextReceivables = (workbook.receivables || []).filter(
          (r) => r.id !== entry.id
        );
        setSyncStatus('syncing');
        try {
          await saveReceivablesToSheet(
            workbook.spreadsheetId,
            nextReceivables,
            token
          );
          const nextWorkbook: WorkbookData = {
            ...workbook,
            receivables: nextReceivables,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setSyncStatus('synced');
          showToast('Money Received entry deleted', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to delete entry.');
        }
      },
    });
  };

  // ---------- Payment QR Upload / Delete (Private Google Drive) ----------

  const handleUploadQr = async (file: File) => {
    if (!user || !workbook) throw new Error('Workbook not initialized.');
    const token = accessToken || getAccessToken();
    if (!token) {
      setSyncStatus('auth_expired');
      throw new Error('Google session expired. Please reconnect.');
    }

    setSyncStatus('syncing');
    try {
      const uploaded = await uploadPaymentQrToDrive(
        file,
        token,
        workbook.settings.paymentQrFileId
      );
      const nextSettings: AppSettings = {
        ...workbook.settings,
        paymentQrFileId: uploaded.fileId,
        paymentQrMimeType: uploaded.mimeType,
        paymentQrFileName: uploaded.fileName,
      };
      await saveSettingsToSheet(workbook.spreadsheetId, nextSettings, token);
      const nextWorkbook: WorkbookData = {
        ...workbook,
        settings: nextSettings,
        lastSyncedAt: new Date().toISOString(),
      };
      setWorkbook(nextWorkbook);
      saveCachedWorkbook(user.uid, nextWorkbook);
      setQrFile(file);
      setSyncStatus('synced');
      showToast('Payment QR code saved privately to your Google Drive', 'success');
    } catch (err) {
      handleApiError(err, 'Failed to upload Payment QR code.');
      throw err;
    }
  };

  const handleDeleteQr = async () => {
    if (!user || !workbook) return;
    setConfirmRequest({
      title: 'Delete your Payment QR code?',
      description:
        'This will permanently remove your uploaded Payment QR image from Google Drive.',
      confirmLabel: 'Delete QR',
      tone: 'danger',
      onConfirm: async () => {
        const token = accessToken || getAccessToken();
        if (!token) {
          setSyncStatus('auth_expired');
          return;
        }
        setSyncStatus('syncing');
        try {
          if (workbook.settings.paymentQrFileId) {
            await deletePaymentQrFromDrive(
              workbook.settings.paymentQrFileId,
              token
            );
          }
          const nextSettings: AppSettings = {
            ...workbook.settings,
            paymentQrFileId: undefined,
            paymentQrMimeType: undefined,
            paymentQrFileName: undefined,
          };
          await saveSettingsToSheet(
            workbook.spreadsheetId,
            nextSettings,
            token
          );
          const nextWorkbook: WorkbookData = {
            ...workbook,
            settings: nextSettings,
            lastSyncedAt: new Date().toISOString(),
          };
          setWorkbook(nextWorkbook);
          saveCachedWorkbook(user.uid, nextWorkbook);
          setQrFile(null);
          setSyncStatus('synced');
          showToast('Payment QR code deleted', 'success');
        } catch (err) {
          handleApiError(err, 'Failed to delete Payment QR code.');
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
    setQrFile(null);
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
        setQrFile(null);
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
        pendingReceivablesCount={pendingReceivablesCount}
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
            onShareSplitTransaction={(payload) => setSharePayload(payload)}
          />
        )}

        {activeTab === 'receivables' && (
          <MoneyReceivedView
            receivables={workbook.receivables || []}
            transactions={mergedTransactions}
            settings={workbook.settings}
            isOnline={isOnline}
            onToggleStatus={handleToggleReceivableStatus}
            onSaveManualReceivable={handleSaveManualReceivable}
            onDeleteReceivable={handleDeleteReceivable}
            onShareSplitTransaction={(payload) => setSharePayload(payload)}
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
            qrFile={qrFile}
            qrLoading={qrLoading}
            onUploadQr={handleUploadQr}
            onDeleteQr={handleDeleteQr}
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
        onQuickCreateCategory={handleQuickCreateCategory}
        onOpenSharePayment={(payload) => setSharePayload(payload)}
      />

      {/* Share Group Payment Modal (Strict WhatsApp format + Private QR image attachment) */}
      <SharePaymentModal
        isOpen={Boolean(sharePayload)}
        totalAmount={sharePayload?.totalAmount ?? 0}
        participants={sharePayload?.participants ?? []}
        currencyCode={workbook.settings.currency}
        qrFile={qrFile}
        qrLoading={qrLoading}
        hasQrConfigured={Boolean(workbook.settings.paymentQrFileId)}
        onClose={() => setSharePayload(null)}
        onOpenQrSettings={() => setActiveTab('settings')}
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
          className="fixed top-4 right-4 left-4 sm:left-auto z-50 flex items-center justify-between gap-3 sm:max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131924] px-4 py-3 shadow-lg"
        >
          <div className="flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-100">
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onAction;
                  setToast(null);
                  fn?.();
                }}
                className="min-h-[30px] px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Share2 className="w-3 h-3" />
                <span>{toast.actionLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
