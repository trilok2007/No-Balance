import { AmountSplitParticipant } from '../types/finance';
import { formatCurrency } from '../utils/format';

/**
 * STRICT MESSAGE FORMAT:
 * Contains ONLY the total amount and each person's name with their individual amount.
 * No greetings, no payment instructions, no descriptions, no dates, no extra sentences, no URLs.
 */
export function buildGroupPaymentMessage(
  totalAmount: number,
  participants: AmountSplitParticipant[],
  currencyCode: string
): string {
  const validParticipants = participants.filter(
    (p) => p.name.trim().length > 0 && Number(p.amount) > 0
  );
  const lines = validParticipants.map(
    (p) => `${p.name.trim()} – ${formatCurrency(Number(p.amount), currencyCode)}`
  );
  return `Total: ${formatCurrency(totalAmount, currencyCode)}\n\n${lines.join('\n')}`;
}

export type ShareOutcome =
  | { status: 'shared_with_qr' }
  | { status: 'shared_text_only' }
  | { status: 'cancelled' }
  | { status: 'fallback'; reason: 'no_file_share_support' | 'no_share_api' };

export function canShareFilesNatively(file: File | null): boolean {
  if (!file || typeof navigator === 'undefined') return false;
  if (typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/**
 * Attempts native Web Share API with the QR image attached as an actual File when available.
 * Never fabricates attachment or inserts links into the message.
 */
export async function shareGroupPaymentNative(params: {
  text: string;
  qrFile: File | null;
}): Promise<ShareOutcome> {
  const { text, qrFile } = params;

  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
    return { status: 'fallback', reason: 'no_share_api' };
  }

  // Case 1: QR code exists and browser supports sharing image files natively
  if (qrFile) {
    if (canShareFilesNatively(qrFile)) {
      try {
        await navigator.share({
          files: [qrFile],
          text,
        });
        return { status: 'shared_with_qr' };
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return { status: 'cancelled' };
        }
        return { status: 'fallback', reason: 'no_file_share_support' };
      }
    }
    // Browser cannot attach files via navigator.share — do NOT silently drop QR and pretend it attached
    return { status: 'fallback', reason: 'no_file_share_support' };
  }

  // Case 2: No QR uploaded — share text cleanly via native share sheet
  try {
    await navigator.share({ text });
    return { status: 'shared_text_only' };
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { status: 'cancelled' };
    }
    return { status: 'fallback', reason: 'no_share_api' };
  }
}

export function buildWhatsAppTextUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function downloadQrImageFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name || 'payment-qr.png';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
