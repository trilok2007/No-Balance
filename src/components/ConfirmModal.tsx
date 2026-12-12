import React, { useState } from 'react';
import { AlertTriangle, Loader2, X } from 'lucide-react';
import { ConfirmationRequest, SyncConflict } from '../types/finance';
import { formatCurrency, formatDisplayDate, formatDisplayTime } from '../utils/format';

interface ConfirmModalProps {
  request: ConfirmationRequest | null;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  request,
  onClose,
}) => {
  const [busy, setBusy] = useState(false);

  if (!request) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await request.onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {request.tone === 'danger' && (
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
            )}
            <div>
              <h3
                id="confirm-modal-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                {request.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {request.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] -mt-2 -mr-2 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            aria-label="Cancel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {request.details && request.details.length > 0 && (
          <ul className="mt-4 space-y-1.5 rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-300">
            {request.details.map((line, i) => (
              <li key={i} className="leading-relaxed">
                {line}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            {request.cancelLabel || 'Cancel'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleConfirm()}
            className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-medium text-white transition-colors whitespace-nowrap disabled:opacity-60 ${
              request.tone === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-slate-900 hover:bg-slate-800 dark:bg-teal-600 dark:hover:bg-teal-500'
            }`}
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{request.confirmLabel || 'Confirm'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

interface ConflictModalProps {
  conflict: SyncConflict | null;
  currency: string;
  onKeepLocal: () => Promise<void>;
  onKeepRemote: () => Promise<void>;
  onDismiss: () => void;
}

export const ConflictModal: React.FC<ConflictModalProps> = ({
  conflict,
  currency,
  onKeepLocal,
  onKeepRemote,
  onDismiss,
}) => {
  const [busy, setBusy] = useState<'local' | 'remote' | null>(null);

  if (!conflict) return null;

  const { localTransaction, remoteTransaction } = conflict;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 p-6 shadow-xl">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Sync Conflict Detected
            </h3>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              This transaction was updated on another device since you last synced. Choose which version to keep in Google Sheets.
            </p>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <p className="text-xs font-semibold text-teal-700 dark:text-teal-400">
              Your Edits (This Device)
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatCurrency(localTransaction.amount, currency)}
            </p>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200 truncate">
              {localTransaction.description || localTransaction.category || localTransaction.type}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {formatDisplayDate(localTransaction.date)} · {formatDisplayTime(localTransaction.time)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              Latest in Google Sheets
            </p>
            <p className="mt-1 font-mono text-lg font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatCurrency(remoteTransaction.amount, currency)}
            </p>
            <p className="mt-1 text-sm text-slate-700 dark:text-slate-200 truncate">
              {remoteTransaction.description || remoteTransaction.category || remoteTransaction.type}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {formatDisplayDate(remoteTransaction.date)} · {formatDisplayTime(remoteTransaction.time)}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={onDismiss}
            className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={async () => {
              setBusy('remote');
              try {
                await onKeepRemote();
              } finally {
                setBusy(null);
              }
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {busy === 'remote' && <Loader2 className="w-4 h-4 animate-spin" />}
            Keep Google Sheets Version
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={async () => {
              setBusy('local');
              try {
                await onKeepLocal();
              } finally {
                setBusy(null);
              }
            }}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 dark:bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:hover:bg-teal-500"
          >
            {busy === 'local' && <Loader2 className="w-4 h-4 animate-spin" />}
            Overwrite with My Edits
          </button>
        </div>
      </div>
    </div>
  );
};
