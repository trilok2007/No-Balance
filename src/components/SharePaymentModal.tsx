import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  Download,
  QrCode,
  ExternalLink,
  AlertCircle,
  Loader2,
  Settings,
} from 'lucide-react';
import { AmountSplitParticipant } from '../types/finance';
import {
  buildGroupPaymentMessage,
  buildWhatsAppTextUrl,
  canShareFilesNatively,
  downloadQrImageFile,
  shareGroupPaymentNative,
} from '../services/sharePayment';

interface SharePaymentModalProps {
  isOpen: boolean;
  totalAmount: number;
  participants: AmountSplitParticipant[];
  currencyCode: string;
  qrFile: File | null;
  qrLoading: boolean;
  hasQrConfigured: boolean;
  onClose: () => void;
  onOpenQrSettings?: () => void;
}

export const SharePaymentModal: React.FC<SharePaymentModalProps> = ({
  isOpen,
  totalAmount,
  participants,
  currencyCode,
  qrFile,
  qrLoading,
  hasQrConfigured,
  onClose,
  onOpenQrSettings,
}) => {
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const messageText = useMemo(
    () => buildGroupPaymentMessage(totalAmount, participants, currencyCode),
    [totalAmount, participants, currencyCode]
  );

  const qrPreviewUrl = useMemo(() => {
    if (!qrFile) return null;
    return URL.createObjectURL(qrFile);
  }, [qrFile]);

  useEffect(() => {
    return () => {
      if (qrPreviewUrl) URL.revokeObjectURL(qrPreviewUrl);
    };
  }, [qrPreviewUrl]);

  useEffect(() => {
    if (isOpen) {
      setCopied(false);
      setStatusMessage(null);
      setFallbackNotice(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const nativeFileShareSupported = canShareFilesNatively(qrFile);

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(messageText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setStatusMessage('Copy failed. Please select and copy the message above.');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    setStatusMessage(null);
    setFallbackNotice(null);
    try {
      const outcome = await shareGroupPaymentNative({
        text: messageText,
        qrFile,
      });

      if (outcome.status === 'shared_with_qr') {
        setStatusMessage('Shared split summary with your payment QR image.');
      } else if (outcome.status === 'shared_text_only') {
        setStatusMessage('Shared split summary.');
      } else if (outcome.status === 'fallback') {
        if (outcome.reason === 'no_file_share_support' && qrFile) {
          setFallbackNotice(
            'This browser does not support attaching image files directly to WhatsApp. Copy the split text (or open WhatsApp) and download your QR image below to attach it manually.'
          );
        } else {
          setFallbackNotice(
            'Direct app sharing is not available in this browser. Use WhatsApp Web or Copy Message below.'
          );
        }
      }
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-xs sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-payment-title"
    >
      <div className="w-full sm:max-w-md max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131924] border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            <h3
              id="share-payment-title"
              className="font-display text-sm font-bold text-slate-900 dark:text-white"
            >
              Share Group Payment
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Exact Message Preview */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Message Preview
              </span>
              <button
                type="button"
                onClick={() => void handleCopyText()}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline min-h-[28px] px-1"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy text</span>
                  </>
                )}
              </button>
            </div>
            <pre className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-3.5 text-sm font-mono whitespace-pre-wrap text-slate-900 dark:text-slate-100 leading-relaxed select-all">
              {messageText}
            </pre>
          </div>

          {/* Payment QR Attachment Status */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 bg-white dark:bg-slate-900/40">
            <div className="flex items-start gap-3">
              {qrLoading ? (
                <div className="w-16 h-16 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
                </div>
              ) : qrPreviewUrl ? (
                <img
                  src={qrPreviewUrl}
                  alt="Your payment QR code"
                  className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-200 dark:border-slate-700 p-1 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 shrink-0">
                  <QrCode className="w-6 h-6" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold text-slate-900 dark:text-white">
                  {qrLoading
                    ? 'Loading your Payment QR…'
                    : qrFile
                    ? 'Payment QR ready to attach'
                    : hasQrConfigured
                    ? 'Payment QR unavailable right now'
                    : 'No Payment QR uploaded yet'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {qrFile
                    ? nativeFileShareSupported
                      ? 'Your QR image will be attached directly as an image file when you share.'
                      : 'Your browser cannot auto-attach image files. Download the QR below and send it alongside the copied message.'
                    : 'Upload your personal payment QR code in Settings to attach it when sharing group expenses.'}
                </p>
                {!qrFile && !qrLoading && onOpenQrSettings && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenQrSettings();
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline pt-0.5"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Upload QR in Settings</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {fallbackNotice && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{fallbackNotice}</span>
            </div>
          )}

          {statusMessage && (
            <div className="rounded-xl border border-teal-200 dark:border-teal-900/60 bg-teal-50 dark:bg-teal-950/40 px-3.5 py-2.5 text-xs text-teal-800 dark:text-teal-200">
              {statusMessage}
            </div>
          )}

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              disabled={sharing || qrLoading}
              onClick={() => void handleShare()}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-display text-sm font-semibold flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
            >
              {sharing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Opening Share Sheet…</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" />
                  <span>
                    {qrFile && nativeFileShareSupported
                      ? 'Share to WhatsApp with QR'
                      : 'Share Group Payment'}
                  </span>
                </>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2">
              <a
                href={buildWhatsAppTextUrl(messageText)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>WhatsApp (Text)</span>
              </a>

              {qrFile ? (
                <button
                  type="button"
                  onClick={() => downloadQrImageFile(qrFile)}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download QR</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleCopyText()}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center justify-center gap-1.5"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-teal-600" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Message</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
