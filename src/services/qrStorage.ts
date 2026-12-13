import { AuthExpiredError } from './sheetsDb';

export interface UploadedQrMeta {
  fileId: string;
  mimeType: string;
  fileName: string;
}

const MAX_QR_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_QR_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg']);

export function validateQrImageFile(file: File): string | null {
  const mime = file.type.toLowerCase();
  if (!ALLOWED_QR_MIME_TYPES.has(mime)) {
    return 'Please upload a PNG or JPG image of your payment QR code.';
  }
  if (file.size > MAX_QR_FILE_SIZE_BYTES) {
    return 'QR image must be 5 MB or smaller.';
  }
  return null;
}

/**
 * Uploads the user's personal payment QR code privately to their own Google Drive
 * using the existing drive.file scope. No public permissions are ever granted.
 */
export async function uploadPaymentQrToDrive(
  file: File,
  accessToken: string,
  previousFileId?: string
): Promise<UploadedQrMeta> {
  const validationErr = validateQrImageFile(file);
  if (validationErr) {
    throw new Error(validationErr);
  }

  const normalizedMime =
    file.type.toLowerCase() === 'image/jpg' ? 'image/jpeg' : file.type.toLowerCase();
  const ext = normalizedMime === 'image/png' ? 'png' : 'jpg';
  const fileName = `No Balance - Payment QR.${ext}`;

  const metadata = {
    name: fileName,
    mimeType: normalizedMime,
    appProperties: {
      noBalanceQr: 'true',
    },
  };

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', file, fileName);

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok) {
    let msg = `Failed to upload QR code (${res.status})`;
    try {
      const errJson = await res.json();
      if (errJson?.error?.message) msg = errJson.error.message;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }

  const json = (await res.json()) as {
    id: string;
    name?: string;
    mimeType?: string;
  };

  // Clean up previous QR file silently after new one succeeds
  if (previousFileId && previousFileId !== json.id) {
    try {
      await deletePaymentQrFromDrive(previousFileId, accessToken);
    } catch {
      // Non-fatal cleanup error
    }
  }

  return {
    fileId: json.id,
    mimeType: json.mimeType || normalizedMime,
    fileName: json.name || fileName,
  };
}

/**
 * Fetches the user's private payment QR image as an authenticated Blob/File
 * (never exposed via a public URL).
 */
export async function fetchPaymentQrFile(
  fileId: string,
  accessToken: string,
  fallbackMimeType = 'image/png',
  fallbackFileName = 'payment-qr.png'
): Promise<File | null> {
  if (!fileId) return null;

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Could not load your saved QR code (${res.status}).`);
  }

  const blob = await res.blob();
  const mime =
    blob.type && blob.type.startsWith('image/')
      ? blob.type
      : fallbackMimeType || 'image/png';
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : 'png';
  const safeName = fallbackFileName.endsWith(`.${ext}`)
    ? fallbackFileName
    : `payment-qr.${ext}`;

  return new File([blob], safeName, { type: mime });
}

/**
 * Fallback discovery if a user signs in on a new device and settings didn't have the ID yet.
 */
export async function findPaymentQrInDrive(
  accessToken: string
): Promise<UploadedQrMeta | null> {
  const query = `trashed=false and appProperties has { key='noBalanceQr' and value='true' }`;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      query
    )}&fields=files(id,name,mimeType)&orderBy=modifiedTime desc&pageSize=1`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) throw new AuthExpiredError();
  if (!res.ok) return null;

  const json = (await res.json()) as {
    files?: Array<{ id: string; name?: string; mimeType?: string }>;
  };
  const first = json.files?.[0];
  if (!first?.id) return null;

  return {
    fileId: first.id,
    mimeType: first.mimeType || 'image/png',
    fileName: first.name || 'payment-qr.png',
  };
}

export async function deletePaymentQrFromDrive(
  fileId: string,
  accessToken: string
): Promise<void> {
  if (!fileId) return;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw new AuthExpiredError();
  }
  if (!res.ok && res.status !== 404) {
    throw new Error(`Could not delete QR code from Google Drive (${res.status}).`);
  }
}
