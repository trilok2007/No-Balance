import {
  Account,
  AmountSplitParticipant,
  AppSettings,
  Budget,
  Category,
  CategorySplitItem,
  createDefaultAccounts,
  createDefaultCategories,
  createDefaultSettings,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  DEFAULT_PAYMENT_METHODS,
  PurchaseType,
  Receivable,
  ReceivableSource,
  ReceivableStatus,
  Transaction,
  TransactionType,
  WorkbookData,
} from '../types/finance';

export const WORKBOOK_TITLE = 'No Balance - My Financial Data';

export const SHEET_NAMES = {
  TRANSACTIONS: 'Transactions',
  CATEGORIES: 'Categories',
  ACCOUNTS: 'Accounts',
  SETTINGS: 'Settings',
  BUDGETS: 'Budgets',
  RECEIVABLES: 'Receivables',
} as const;

export const HEADERS = {
  TRANSACTIONS: [
    'Transaction ID',
    'Transaction Date',
    'Transaction Time',
    'Transaction Type',
    'Amount',
    'Description',
    'Category',
    'Payment Method',
    'Purchase Type',
    'Notes',
    'From Account',
    'To Account',
    'Created At',
    'Updated At',
    'Category Splits',
    'Amount Splits',
  ],
  CATEGORIES: [
    'Category ID',
    'Category Name',
    'Category Type',
    'Display Order',
    'Is Active',
    'Created At',
  ],
  ACCOUNTS: [
    'Account ID',
    'Account Name',
    'Account Type',
    'Opening Balance',
    'Is Active',
  ],
  SETTINGS: ['Key', 'Value', 'Updated At'],
  BUDGETS: [
    'Budget ID',
    'Category',
    'Budget Amount',
    'Budget Period',
    'Start Date',
    'End Date',
    'Created At',
  ],
  RECEIVABLES: [
    'Receivable ID',
    'Source Type',
    'Transaction ID',
    'Transaction Label',
    'Participant ID',
    'Person Name',
    'Amount',
    'Date',
    'Status',
    'Note',
    'Received At',
    'Created At',
    'Updated At',
  ],
};

export class AuthExpiredError extends Error {
  constructor(message = 'Your Google session expired. Please reconnect to sync.') {
    super(message);
    this.name = 'AuthExpiredError';
  }
}

export class SyncConflictError extends Error {
  remoteTransaction: Transaction;
  localTransaction: Transaction;

  constructor(localTx: Transaction, remoteTx: Transaction) {
    super(
      'This transaction was modified on another device since your last sync.'
    );
    this.name = 'SyncConflictError';
    this.localTransaction = localTx;
    this.remoteTransaction = remoteTx;
  }
}

async function googleFetch<T>(
  url: string,
  accessToken: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  if (res.status === 401) {
    throw new AuthExpiredError();
  }

  if (!res.ok) {
    let errDetail = `Google API error (${res.status})`;
    try {
      const json = await res.json();
      if (json?.error?.message) {
        errDetail = json.error.message;
      }
      if (
        res.status === 403 &&
        (errDetail.toLowerCase().includes('insufficient') ||
          errDetail.toLowerCase().includes('scope'))
      ) {
        throw new AuthExpiredError(
          'Missing Drive or Sheets permissions. Please reconnect and approve spreadsheet access.'
        );
      }
    } catch (e) {
      if (e instanceof AuthExpiredError) throw e;
    }
    throw new Error(errDetail);
  }

  if (res.status === 204) {
    return {} as T;
  }

  return res.json() as Promise<T>;
}

function sheetIdStorageKey(uid: string): string {
  return `no_balance_sheet_id_${uid}`;
}

function cacheStorageKey(uid: string): string {
  return `no_balance_cache_${uid}`;
}

function draftsStorageKey(uid: string): string {
  return `no_balance_drafts_${uid}`;
}

export function loadCachedWorkbook(uid: string): WorkbookData | null {
  try {
    const raw = localStorage.getItem(cacheStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkbookData;
    if (parsed && Array.isArray(parsed.transactions)) {
      parsed.transactions = parsed.transactions.map((tx) => ({
        ...tx,
        date: normalizeSheetDate(tx.date),
        time: normalizeSheetTime(tx.time),
        createdAt: normalizeSheetIso(tx.createdAt),
        updatedAt: normalizeSheetIso(tx.updatedAt),
      }));
    }
    if (parsed) {
      parsed.receivables = Array.isArray(parsed.receivables)
        ? parsed.receivables.map((r) => ({
            ...r,
            date: normalizeSheetDate(r.date),
            createdAt: normalizeSheetIso(r.createdAt),
            updatedAt: normalizeSheetIso(r.updatedAt),
          }))
        : [];
      if (parsed.settings && !parsed.settings.dateFormat) {
        parsed.settings.dateFormat = 'DD/MM/YYYY';
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveCachedWorkbook(uid: string, data: WorkbookData): void {
  try {
    localStorage.setItem(cacheStorageKey(uid), JSON.stringify(data));
    localStorage.setItem(sheetIdStorageKey(uid), data.spreadsheetId);
  } catch {
    // Storage quota exceeded; ignore safely
  }
}

export function loadOfflineDrafts(uid: string): Transaction[] {
  try {
    const raw = localStorage.getItem(draftsStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Transaction[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveOfflineDrafts(uid: string, drafts: Transaction[]): void {
  try {
    localStorage.setItem(draftsStorageKey(uid), JSON.stringify(drafts));
  } catch {
    // Ignore storage error
  }
}

// ---------- Date/Time Normalization (handles both RAW strings & legacy Sheets serial numbers) ----------

const SHEETS_EPOCH_UTC_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

export function normalizeSheetDate(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';

  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value > 1000 && value < 200000) {
      const serialDays = Math.floor(value);
      const d = new Date(SHEETS_EPOCH_UTC_MS + serialDays * MS_PER_DAY);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  const str = String(value).trim();
  if (!str) return '';

  // Already YYYY-MM-DD (optionally with ISO time suffix)
  const isoMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }

  // YYYY/MM/DD
  const slashIso = str.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (slashIso) {
    return `${slashIso[1]}-${slashIso[2].padStart(2, '0')}-${slashIso[3].padStart(2, '0')}`;
  }

  // Numeric string representing Google Sheets serial date (e.g., "46368")
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = parseFloat(str);
    if (num > 1000 && num < 200000) {
      const serialDays = Math.floor(num);
      const d = new Date(SHEETS_EPOCH_UTC_MS + serialDays * MS_PER_DAY);
      const y = d.getUTCFullYear();
      const m = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  }

  // Fallback parse for human-formatted dates edited directly in Sheets
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const day = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  return str;
}

export function normalizeSheetTime(value: unknown): string {
  if (value === null || value === undefined || value === '') return '00:00';

  if (typeof value === 'number' && Number.isFinite(value)) {
    const frac = ((value % 1) + 1) % 1;
    const totalMinutes = Math.round(frac * 24 * 60) % (24 * 60);
    const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
    const mm = String(totalMinutes % 60).padStart(2, '0');
    return `${hh}:${mm}`;
  }

  const str = String(value).trim();
  if (!str) return '00:00';

  // 12-hour clock e.g. "2:30 PM" or "2:30:00 PM"
  const ampmMatch = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)$/i);
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    const m = ampmMatch[2];
    const period = ampmMatch[3].toUpperCase();
    if (period === 'PM' && h < 12) h += 12;
    if (period === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }

  // 24-hour clock e.g. "14:30" or "9:05:00"
  const h24Match = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?/);
  if (h24Match) {
    return `${h24Match[1].padStart(2, '0')}:${h24Match[2]}`;
  }

  // Numeric string representing fractional day serial time (e.g., "0.6041666667")
  if (/^\d*(\.\d+)$/.test(str) || /^\d+\.\d+$/.test(str)) {
    const num = parseFloat(str);
    if (!Number.isNaN(num)) {
      const frac = ((num % 1) + 1) % 1;
      const totalMinutes = Math.round(frac * 24 * 60) % (24 * 60);
      const hh = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
      const mm = String(totalMinutes % 60).padStart(2, '0');
      return `${hh}:${mm}`;
    }
  }

  return str;
}

export function normalizeSheetIso(value: unknown): string {
  if (value === null || value === undefined || value === '') {
    return new Date().toISOString();
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 1000) {
    return new Date(SHEETS_EPOCH_UTC_MS + value * MS_PER_DAY).toISOString();
  }
  const str = String(value).trim();
  if (/^\d+(\.\d+)?$/.test(str)) {
    const num = parseFloat(str);
    if (num > 1000 && num < 200000) {
      return new Date(SHEETS_EPOCH_UTC_MS + num * MS_PER_DAY).toISOString();
    }
  }
  return str || new Date().toISOString();
}

// ---------- Serialization Helpers ----------

function parseCategorySplits(raw: unknown): CategorySplitItem[] | undefined {
  if (!raw) return undefined;
  const str = String(raw).trim();
  if (!str) return undefined;
  try {
    const parsed = JSON.parse(str);
    if (!Array.isArray(parsed) || parsed.length === 0) return undefined;
    const cleaned: CategorySplitItem[] = parsed
      .filter((item) => item && typeof item === 'object' && item.category)
      .map((item, idx) => ({
        id: String(item.id || `cs_${idx}`),
        category: String(item.category),
        amount: parseFloat(String(item.amount ?? '0')) || 0,
        description: item.description ? String(item.description) : undefined,
      }))
      .filter((item) => item.amount > 0);
    return cleaned.length > 0 ? cleaned : undefined;
  } catch {
    return undefined;
  }
}

function parseAmountSplits(raw: unknown): AmountSplitParticipant[] | undefined {
  if (!raw) return undefined;
  const str = String(raw).trim();
  if (!str) return undefined;
  try {
    const parsed = JSON.parse(str);
    if (!Array.isArray(parsed) || parsed.length === 0) return undefined;
    const cleaned: AmountSplitParticipant[] = parsed
      .filter((item) => item && typeof item === 'object' && item.name)
      .map((item, idx) => ({
        id: String(item.id || `ap_${idx}`),
        name: String(item.name),
        amount: parseFloat(String(item.amount ?? '0')) || 0,
        isSelf: Boolean(item.isSelf),
      }))
      .filter((item) => item.amount > 0);
    return cleaned.length > 0 ? cleaned : undefined;
  } catch {
    return undefined;
  }
}

function transactionToRow(tx: Transaction): (string | number)[] {
  return [
    tx.id,
    tx.date,
    tx.time,
    tx.type,
    tx.amount,
    tx.description || '',
    tx.category || '',
    tx.paymentMethod || '',
    tx.type === 'Expense' ? tx.purchaseType || 'Want' : '',
    tx.notes || '',
    tx.fromAccount || '',
    tx.toAccount || '',
    tx.createdAt,
    tx.updatedAt,
    tx.categorySplits && tx.categorySplits.length > 0
      ? JSON.stringify(tx.categorySplits)
      : '',
    tx.amountSplits && tx.amountSplits.length > 0
      ? JSON.stringify(tx.amountSplits)
      : '',
  ];
}

function rowToTransaction(row: unknown[]): Transaction | null {
  if (!row || !row[0]) return null;
  const rawType = String(row[3] || 'Expense') as TransactionType;
  const type: TransactionType =
    rawType === 'Income' || rawType === 'Transfer' ? rawType : 'Expense';
  const amount = parseFloat(String(row[4] ?? '0'));
  if (Number.isNaN(amount)) return null;

  const rawPurchase = String(row[8] || '') as PurchaseType;
  const purchaseType: PurchaseType =
    type === 'Expense'
      ? rawPurchase === 'Need'
        ? 'Need'
        : 'Want'
      : '';

  const categorySplits = parseCategorySplits(row[14]);
  const amountSplits = parseAmountSplits(row[15]);

  return {
    id: String(row[0]),
    date: normalizeSheetDate(row[1]),
    time: normalizeSheetTime(row[2]),
    type,
    amount,
    description: String(row[5] || ''),
    category: String(row[6] || ''),
    paymentMethod: String(row[7] || ''),
    purchaseType,
    notes: String(row[9] || ''),
    fromAccount: String(row[10] || ''),
    toAccount: String(row[11] || ''),
    createdAt: normalizeSheetIso(row[12]),
    updatedAt: normalizeSheetIso(row[13] ?? row[12]),
    ...(categorySplits ? { categorySplits } : {}),
    ...(amountSplits ? { amountSplits } : {}),
  };
}

function receivableToRow(r: Receivable): (string | number)[] {
  return [
    r.id,
    r.source,
    r.transactionId || '',
    r.transactionLabel || '',
    r.participantId || '',
    r.personName,
    Number(r.amount) || 0,
    r.date,
    r.status,
    r.note || '',
    r.receivedAt || '',
    r.createdAt,
    r.updatedAt,
  ];
}

function rowToReceivable(row: unknown[]): Receivable | null {
  if (!row || !row[0]) return null;
  const amount = parseFloat(String(row[6] ?? '0'));
  if (Number.isNaN(amount)) return null;
  const source: ReceivableSource =
    String(row[1]) === 'Split' ? 'Split' : 'Manual';
  const status: ReceivableStatus =
    String(row[8]) === 'Received' ? 'Received' : 'Pending';
  return {
    id: String(row[0]),
    source,
    transactionId: String(row[2] || ''),
    transactionLabel: String(row[3] || ''),
    participantId: row[4] ? String(row[4]) : undefined,
    personName: String(row[5] || 'Unknown'),
    amount,
    date: normalizeSheetDate(row[7]),
    status,
    note: String(row[9] || ''),
    receivedAt: row[10] ? normalizeSheetIso(row[10]) : '',
    createdAt: normalizeSheetIso(row[11]),
    updatedAt: normalizeSheetIso(row[12] ?? row[11]),
  };
}

function categoryToRow(c: Category): (string | number | boolean)[] {
  return [
    c.id,
    c.name,
    c.type,
    c.displayOrder,
    c.isActive ? 'TRUE' : 'FALSE',
    c.createdAt,
  ];
}

function rowToCategory(
  row: string[],
  iconMap: Record<string, string>,
  primaryIds: string[]
): Category | null {
  if (!row || !row[0]) return null;
  const id = String(row[0]);
  const name = String(row[1] || 'Unnamed');
  const type = row[2] === 'Income' ? 'Income' : 'Expense';
  const displayOrder = parseInt(String(row[3] || '99'), 10) || 99;
  const isActive = String(row[4] ?? 'TRUE').toUpperCase() !== 'FALSE';
  const createdAt = String(row[5] || new Date().toISOString());

  const defaultMatch = [
    ...DEFAULT_EXPENSE_CATEGORIES,
    ...DEFAULT_INCOME_CATEGORIES,
  ].find((d) => d.id === id || d.name.toLowerCase() === name.toLowerCase());

  return {
    id,
    name,
    type,
    displayOrder,
    isActive,
    createdAt,
    icon: iconMap[id] || defaultMatch?.icon || 'Tag',
    isPrimary:
      type === 'Expense'
        ? primaryIds.length > 0
          ? primaryIds.includes(id)
          : displayOrder <= 9
        : true,
  };
}

function accountToRow(a: Account): (string | number)[] {
  return [
    a.id,
    a.name,
    a.type,
    Number(a.openingBalance) || 0,
    a.isActive ? 'TRUE' : 'FALSE',
  ];
}

function rowToAccount(row: string[]): Account | null {
  if (!row || !row[0]) return null;
  const rawType = String(row[2] || 'Bank');
  const validTypes = ['Cash', 'Bank', 'Wallet', 'Credit', 'Investment', 'Other'];
  return {
    id: String(row[0]),
    name: String(row[1] || 'Account'),
    type: (validTypes.includes(rawType) ? rawType : 'Other') as Account['type'],
    openingBalance: parseFloat(String(row[3] ?? '0')) || 0,
    isActive: String(row[4] ?? 'TRUE').toUpperCase() !== 'FALSE',
  };
}

function budgetToRow(b: Budget): (string | number)[] {
  return [
    b.id,
    b.category,
    Number(b.amount) || 0,
    b.period,
    b.startDate,
    b.endDate,
    b.createdAt,
  ];
}

function rowToBudget(row: unknown[]): Budget | null {
  if (!row || !row[0]) return null;
  return {
    id: String(row[0]),
    category: String(row[1] || ''),
    amount: parseFloat(String(row[2] ?? '0')) || 0,
    period: row[3] === 'Yearly' ? 'Yearly' : 'Monthly',
    startDate: normalizeSheetDate(row[4]),
    endDate: normalizeSheetDate(row[5]),
    createdAt: normalizeSheetIso(row[6]),
  };
}

function settingsToRows(settings: AppSettings, nowIso: string): string[][] {
  return [
    ['Currency', settings.currency, nowIso],
    ['Timezone', settings.timezone, nowIso],
    ['Date Format', settings.dateFormat, nowIso],
    ['Date Format Version', '2', nowIso],
    ['Preferred Payment Method', settings.preferredPaymentMethod, nowIso],
    ['Payment Methods', JSON.stringify(settings.paymentMethods), nowIso],
    ['Category Preferences', JSON.stringify(settings.categoryIcons), nowIso],
    [
      'Category Order',
      JSON.stringify(settings.primaryExpenseCategoryIds),
      nowIso,
    ],
    ['Monthly Budget', String(settings.monthlyBudget || 0), nowIso],
    ['Theme Preference', settings.theme, nowIso],
    ['Budget Alerts', JSON.stringify(settings.budgetAlerts), nowIso],
    ['Payment QR File ID', settings.paymentQrFileId || '', nowIso],
    ['Payment QR Mime Type', settings.paymentQrMimeType || '', nowIso],
    ['Payment QR File Name', settings.paymentQrFileName || '', nowIso],
  ];
}

function rowsToSettings(rows: string[][]): AppSettings {
  const defaults = createDefaultSettings();
  const map: Record<string, string> = {};
  for (const r of rows) {
    if (r && r[0]) {
      map[String(r[0]).trim()] = String(r[1] ?? '');
    }
  }

  let paymentMethods = defaults.paymentMethods;
  if (map['Payment Methods']) {
    try {
      const parsed = JSON.parse(map['Payment Methods']);
      if (Array.isArray(parsed) && parsed.length > 0) paymentMethods = parsed;
    } catch {
      paymentMethods = [...DEFAULT_PAYMENT_METHODS];
    }
  }

  let categoryIcons = { ...defaults.categoryIcons };
  if (map['Category Preferences']) {
    try {
      const parsed = JSON.parse(map['Category Preferences']);
      if (parsed && typeof parsed === 'object') {
        categoryIcons = { ...categoryIcons, ...parsed };
      }
    } catch {
      // keep defaults
    }
  }

  let primaryExpenseCategoryIds = defaults.primaryExpenseCategoryIds;
  if (map['Category Order']) {
    try {
      const parsed = JSON.parse(map['Category Order']);
      if (Array.isArray(parsed) && parsed.length > 0) {
        primaryExpenseCategoryIds = parsed;
      }
    } catch {
      // keep defaults
    }
  }

  let budgetAlerts = defaults.budgetAlerts;
  if (map['Budget Alerts']) {
    try {
      const parsed = JSON.parse(map['Budget Alerts']);
      if (parsed && typeof parsed === 'object') {
        budgetAlerts = { ...defaults.budgetAlerts, ...parsed };
      }
    } catch {
      // keep defaults
    }
  }

  const rawDateFmt = map['Date Format'];
  const dateFmtVersion = map['Date Format Version'];
  // Upgrade legacy v1 default ('DD MMM YYYY') cleanly to 'DD/MM/YYYY'; respect explicit v2 selections
  let dateFormat: AppSettings['dateFormat'] = 'DD/MM/YYYY';
  if (
    rawDateFmt === 'DD/MM/YYYY' ||
    rawDateFmt === 'MM/DD/YYYY' ||
    rawDateFmt === 'YYYY-MM-DD'
  ) {
    dateFormat = rawDateFmt;
  } else if (rawDateFmt === 'DD MMM YYYY' && dateFmtVersion === '2') {
    dateFormat = 'DD MMM YYYY';
  }

  return {
    currency: map['Currency'] || defaults.currency,
    timezone: map['Timezone'] || defaults.timezone,
    dateFormat,
    preferredPaymentMethod:
      map['Preferred Payment Method'] || defaults.preferredPaymentMethod,
    paymentMethods,
    categoryIcons,
    primaryExpenseCategoryIds,
    monthlyBudget: parseFloat(map['Monthly Budget'] || '0') || 0,
    theme: map['Theme Preference'] === 'dark' ? 'dark' : 'light',
    budgetAlerts,
    paymentQrFileId: map['Payment QR File ID'] || undefined,
    paymentQrMimeType: map['Payment QR Mime Type'] || undefined,
    paymentQrFileName: map['Payment QR File Name'] || undefined,
  };
}

// ---------- Discovery & Initialization ----------

interface DriveFileMeta {
  id: string;
  name: string;
  trashed?: boolean;
  appProperties?: Record<string, string>;
}

async function verifySpreadsheetAccessible(
  spreadsheetId: string,
  accessToken: string
): Promise<boolean> {
  try {
    const meta = await googleFetch<DriveFileMeta>(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(
        spreadsheetId
      )}?fields=id,name,trashed`,
      accessToken
    );
    return Boolean(meta?.id) && !meta.trashed;
  } catch (err) {
    if (err instanceof AuthExpiredError) throw err;
    return false;
  }
}

async function findExistingWorkbook(
  uid: string,
  accessToken: string
): Promise<string | null> {
  // 1. Check cached ID keyed by Firebase UID
  const cachedId = localStorage.getItem(sheetIdStorageKey(uid));
  if (cachedId) {
    const valid = await verifySpreadsheetAccessible(cachedId, accessToken);
    if (valid) return cachedId;
  }

  // 2. Query Drive by appProperties tag (stable across devices and renames)
  const propQuery = `mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and appProperties has { key='noBalanceApp' and value='true' }`;
  const byProp = await googleFetch<{ files?: DriveFileMeta[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      propQuery
    )}&fields=files(id,name,modifiedTime,appProperties)&orderBy=modifiedTime desc&pageSize=5`,
    accessToken
  );

  if (byProp.files && byProp.files.length > 0) {
    const foundId = byProp.files[0].id;
    localStorage.setItem(sheetIdStorageKey(uid), foundId);
    return foundId;
  }

  // 3. Fallback query by workbook name (in case user created one previously with this app)
  const nameQuery = `mimeType='application/vnd.google-apps.spreadsheet' and trashed=false and name='${WORKBOOK_TITLE}'`;
  const byName = await googleFetch<{ files?: DriveFileMeta[] }>(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(
      nameQuery
    )}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc&pageSize=5`,
    accessToken
  );

  if (byName.files && byName.files.length > 0) {
    const foundId = byName.files[0].id;
    // Tag it with appProperties for resilient multi-device lookup
    try {
      await googleFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(foundId)}`,
        accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify({
            appProperties: { noBalanceApp: 'true', schemaVersion: '1' },
          }),
        }
      );
    } catch {
      // Non-fatal
    }
    localStorage.setItem(sheetIdStorageKey(uid), foundId);
    return foundId;
  }

  return null;
}

async function createNewWorkbook(
  uid: string,
  accessToken: string
): Promise<string> {
  const nowIso = new Date().toISOString();
  const created = await googleFetch<{ spreadsheetId: string }>(
    'https://sheets.googleapis.com/v4/spreadsheets',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        properties: { title: WORKBOOK_TITLE },
        sheets: [
          { properties: { title: SHEET_NAMES.TRANSACTIONS, gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: SHEET_NAMES.CATEGORIES, gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: SHEET_NAMES.ACCOUNTS, gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: SHEET_NAMES.SETTINGS, gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: SHEET_NAMES.BUDGETS, gridProperties: { frozenRowCount: 1 } } },
          { properties: { title: SHEET_NAMES.RECEIVABLES, gridProperties: { frozenRowCount: 1 } } },
        ],
      }),
    }
  );

  const spreadsheetId = created.spreadsheetId;

  // Tag file with appProperties so returning devices find it reliably
  try {
    await googleFetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}`,
      accessToken,
      {
        method: 'PATCH',
        body: JSON.stringify({
          appProperties: { noBalanceApp: 'true', schemaVersion: '2' },
        }),
      }
    );
  } catch {
    // Non-fatal if Drive metadata patch fails
  }

  const defaultCategories = createDefaultCategories(nowIso);
  const defaultAccounts = createDefaultAccounts();
  const defaultSettings = createDefaultSettings();
  const settingRows = settingsToRows(defaultSettings, nowIso);

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'RAW',
        data: [
          {
            range: `${SHEET_NAMES.TRANSACTIONS}!A1:P1`,
            values: [HEADERS.TRANSACTIONS],
          },
          {
            range: `${SHEET_NAMES.CATEGORIES}!A1:F${defaultCategories.length + 1}`,
            values: [
              HEADERS.CATEGORIES,
              ...defaultCategories.map(categoryToRow),
            ],
          },
          {
            range: `${SHEET_NAMES.ACCOUNTS}!A1:E${defaultAccounts.length + 1}`,
            values: [HEADERS.ACCOUNTS, ...defaultAccounts.map(accountToRow)],
          },
          {
            range: `${SHEET_NAMES.SETTINGS}!A1:C${settingRows.length + 1}`,
            values: [HEADERS.SETTINGS, ...settingRows],
          },
          {
            range: `${SHEET_NAMES.BUDGETS}!A1:G1`,
            values: [HEADERS.BUDGETS],
          },
          {
            range: `${SHEET_NAMES.RECEIVABLES}!A1:M1`,
            values: [HEADERS.RECEIVABLES],
          },
        ],
      }),
    }
  );

  localStorage.setItem(sheetIdStorageKey(uid), spreadsheetId);
  return spreadsheetId;
}

interface SpreadsheetMetaResponse {
  spreadsheetId: string;
  spreadsheetUrl: string;
  sheets: Array<{
    properties: {
      sheetId: number;
      title: string;
    };
  }>;
}

async function ensureRequiredSheetsExist(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetaResponse> {
  const meta = await googleFetch<SpreadsheetMetaResponse>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,sheets.properties`,
    accessToken
  );

  const existingTitles = new Set(meta.sheets.map((s) => s.properties.title));
  const required = [
    SHEET_NAMES.TRANSACTIONS,
    SHEET_NAMES.CATEGORIES,
    SHEET_NAMES.ACCOUNTS,
    SHEET_NAMES.SETTINGS,
    SHEET_NAMES.BUDGETS,
    SHEET_NAMES.RECEIVABLES,
  ];
  const missing = required.filter((name) => !existingTitles.has(name));

  if (missing.length > 0) {
    await googleFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          })),
        }),
      }
    );

    const nowIso = new Date().toISOString();
    const initRanges: Array<{ range: string; values: unknown[][] }> = [];
    for (const title of missing) {
      if (title === SHEET_NAMES.TRANSACTIONS) {
        initRanges.push({
          range: `${title}!A1:P1`,
          values: [HEADERS.TRANSACTIONS],
        });
      } else if (title === SHEET_NAMES.CATEGORIES) {
        const cats = createDefaultCategories(nowIso);
        initRanges.push({
          range: `${title}!A1:F${cats.length + 1}`,
          values: [HEADERS.CATEGORIES, ...cats.map(categoryToRow)],
        });
      } else if (title === SHEET_NAMES.ACCOUNTS) {
        const accs = createDefaultAccounts();
        initRanges.push({
          range: `${title}!A1:E${accs.length + 1}`,
          values: [HEADERS.ACCOUNTS, ...accs.map(accountToRow)],
        });
      } else if (title === SHEET_NAMES.SETTINGS) {
        const sets = createDefaultSettings();
        const rows = settingsToRows(sets, nowIso);
        initRanges.push({
          range: `${title}!A1:C${rows.length + 1}`,
          values: [HEADERS.SETTINGS, ...rows],
        });
      } else if (title === SHEET_NAMES.BUDGETS) {
        initRanges.push({
          range: `${title}!A1:G1`,
          values: [HEADERS.BUDGETS],
        });
      } else if (title === SHEET_NAMES.RECEIVABLES) {
        initRanges.push({
          range: `${title}!A1:M1`,
          values: [HEADERS.RECEIVABLES],
        });
      }
    }

    if (initRanges.length > 0) {
      await googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values:batchUpdate`,
        accessToken,
        {
          method: 'POST',
          body: JSON.stringify({
            valueInputOption: 'RAW',
            data: initRanges,
          }),
        }
      );
    }

    return googleFetch<SpreadsheetMetaResponse>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}?fields=spreadsheetId,spreadsheetUrl,sheets.properties`,
      accessToken
    );
  }

  // Non-destructive schema upgrade for existing Transactions tabs: ensure O1:P1 headers exist
  try {
    const headerRes = await googleFetch<{ values?: string[][] }>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}/values/${encodeURIComponent(`${SHEET_NAMES.TRANSACTIONS}!O1:P1`)}`,
      accessToken
    );
    const existingExtra = headerRes.values?.[0] || [];
    if (existingExtra.length < 2 || !existingExtra[0] || !existingExtra[1]) {
      await googleFetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
          spreadsheetId
        )}/values/${encodeURIComponent(`${SHEET_NAMES.TRANSACTIONS}!O1:P1`)}?valueInputOption=RAW`,
        accessToken,
        {
          method: 'PUT',
          body: JSON.stringify({
            values: [['Category Splits', 'Amount Splits']],
          }),
        }
      );
    }
  } catch {
    // Non-fatal if header upgrade cannot run right now
  }

  return meta;
}

export async function initializeOrLoadWorkbook(
  uid: string,
  accessToken: string
): Promise<WorkbookData> {
  let spreadsheetId = await findExistingWorkbook(uid, accessToken);
  if (!spreadsheetId) {
    spreadsheetId = await createNewWorkbook(uid, accessToken);
  }
  return loadWorkbookById(uid, spreadsheetId, accessToken);
}

export async function loadWorkbookById(
  uid: string,
  spreadsheetId: string,
  accessToken: string
): Promise<WorkbookData> {
  const meta = await ensureRequiredSheetsExist(spreadsheetId, accessToken);

  const ranges = [
    `${SHEET_NAMES.TRANSACTIONS}!A2:P`,
    `${SHEET_NAMES.CATEGORIES}!A2:F`,
    `${SHEET_NAMES.ACCOUNTS}!A2:E`,
    `${SHEET_NAMES.SETTINGS}!A2:C`,
    `${SHEET_NAMES.BUDGETS}!A2:G`,
    `${SHEET_NAMES.RECEIVABLES}!A2:M`,
  ];

  const query = ranges
    .map((r) => `ranges=${encodeURIComponent(r)}`)
    .join('&');

  const batch = await googleFetch<{
    valueRanges: Array<{ range: string; values?: string[][] }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values:batchGet?${query}&valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );

  const txRows = batch.valueRanges?.[0]?.values || [];
  const catRows = batch.valueRanges?.[1]?.values || [];
  const accRows = batch.valueRanges?.[2]?.values || [];
  const setRows = batch.valueRanges?.[3]?.values || [];
  const budRows = batch.valueRanges?.[4]?.values || [];
  const recRows = batch.valueRanges?.[5]?.values || [];

  const settings = rowsToSettings(setRows);

  const transactions = txRows
    .map(rowToTransaction)
    .filter((t): t is Transaction => t !== null)
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = b.time.localeCompare(a.time);
      if (timeCmp !== 0) return timeCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });

  let categories = catRows
    .map((r) =>
      rowToCategory(r, settings.categoryIcons, settings.primaryExpenseCategoryIds)
    )
    .filter((c): c is Category => c !== null)
    .sort((a, b) => a.displayOrder - b.displayOrder);

  if (categories.length === 0) {
    categories = createDefaultCategories(new Date().toISOString());
  }

  let accounts = accRows
    .map(rowToAccount)
    .filter((a): a is Account => a !== null);

  if (accounts.length === 0) {
    accounts = createDefaultAccounts();
  }

  const budgets = budRows
    .map(rowToBudget)
    .filter((b): b is Budget => b !== null);

  const receivables = recRows
    .map(rowToReceivable)
    .filter((r): r is Receivable => r !== null)
    .sort((a, b) => {
      const dateCmp = b.date.localeCompare(a.date);
      if (dateCmp !== 0) return dateCmp;
      return b.createdAt.localeCompare(a.createdAt);
    });

  const data: WorkbookData = {
    spreadsheetId,
    spreadsheetUrl:
      meta.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
    transactions,
    categories,
    accounts,
    settings,
    budgets,
    receivables,
    lastSyncedAt: new Date().toISOString(),
  };

  saveCachedWorkbook(uid, data);
  return data;
}

// ---------- Transaction CRUD with Duplicate Prevention & Conflict Detection ----------

async function fetchTransactionRowsWithIndex(
  spreadsheetId: string,
  accessToken: string
): Promise<Array<{ rowNumber: number; tx: Transaction }>> {
  const res = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${SHEET_NAMES.TRANSACTIONS}!A2:P`)}?valueRenderOption=UNFORMATTED_VALUE`,
    accessToken
  );

  const rows = res.values || [];
  const indexed: Array<{ rowNumber: number; tx: Transaction }> = [];
  rows.forEach((row, i) => {
    const tx = rowToTransaction(row);
    if (tx) {
      indexed.push({ rowNumber: i + 2, tx });
    }
  });
  return indexed;
}

export async function appendTransactionToSheet(
  spreadsheetId: string,
  transaction: Transaction,
  accessToken: string
): Promise<void> {
  // Check for duplicate transaction ID before appending (protects offline sync & double taps)
  const existing = await googleFetch<{ values?: string[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${SHEET_NAMES.TRANSACTIONS}!A2:A`)}`,
    accessToken
  );

  const existingIds = new Set(
    (existing.values || []).map((r) => String(r[0] || ''))
  );
  if (existingIds.has(transaction.id)) {
    return; // Already persisted; idempotent no-op
  }

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${SHEET_NAMES.TRANSACTIONS}!A:P`
    )}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        values: [transactionToRow(transaction)],
      }),
    }
  );
}

export async function updateTransactionInSheet(
  spreadsheetId: string,
  updatedTx: Transaction,
  expectedRemoteUpdatedAt: string | null,
  accessToken: string,
  forceOverwrite = false
): Promise<void> {
  const indexed = await fetchTransactionRowsWithIndex(
    spreadsheetId,
    accessToken
  );
  const match = indexed.find((item) => item.tx.id === updatedTx.id);
  if (!match) {
    throw new Error(
      'This transaction could not be found in Google Sheets. It may have been deleted on another device.'
    );
  }

  if (
    !forceOverwrite &&
    expectedRemoteUpdatedAt &&
    match.tx.updatedAt &&
    match.tx.updatedAt !== expectedRemoteUpdatedAt
  ) {
    throw new SyncConflictError(updatedTx, match.tx);
  }

  const range = `${SHEET_NAMES.TRANSACTIONS}!A${match.rowNumber}:P${match.rowNumber}`;
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(range)}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [transactionToRow(updatedTx)],
      }),
    }
  );
}

export async function deleteTransactionFromSheet(
  spreadsheetId: string,
  transactionId: string,
  accessToken: string
): Promise<void> {
  const [meta, indexed] = await Promise.all([
    googleFetch<SpreadsheetMetaResponse>(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
        spreadsheetId
      )}?fields=sheets.properties`,
      accessToken
    ),
    fetchTransactionRowsWithIndex(spreadsheetId, accessToken),
  ]);

  const sheet = meta.sheets.find(
    (s) => s.properties.title === SHEET_NAMES.TRANSACTIONS
  );
  if (!sheet) throw new Error('Transactions worksheet not found.');

  const match = indexed.find((item) => item.tx.id === transactionId);
  if (!match) return; // Already removed

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        requests: [
          {
            deleteDimension: {
              range: {
                sheetId: sheet.properties.sheetId,
                dimension: 'ROWS',
                startIndex: match.rowNumber - 1,
                endIndex: match.rowNumber,
              },
            },
          },
        ],
      }),
    }
  );
}

// ---------- Sheet Replacement Writers (Categories, Accounts, Settings, Budgets) ----------

async function overwriteSheetData(
  spreadsheetId: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean)[][],
  lastCol: string,
  accessToken: string
): Promise<void> {
  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(`${sheetName}!A:${lastCol}`)}:clear`,
    accessToken,
    { method: 'POST', body: JSON.stringify({}) }
  );

  await googleFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(
      `${sheetName}!A1:${lastCol}${rows.length + 1}`
    )}?valueInputOption=RAW`,
    accessToken,
    {
      method: 'PUT',
      body: JSON.stringify({
        values: [headers, ...rows],
      }),
    }
  );
}

export async function saveCategoriesToSheet(
  spreadsheetId: string,
  categories: Category[],
  settings: AppSettings,
  accessToken: string
): Promise<void> {
  const iconMap: Record<string, string> = { ...settings.categoryIcons };
  for (const c of categories) {
    iconMap[c.id] = c.icon;
  }
  const updatedSettings: AppSettings = {
    ...settings,
    categoryIcons: iconMap,
  };

  await overwriteSheetData(
    spreadsheetId,
    SHEET_NAMES.CATEGORIES,
    HEADERS.CATEGORIES,
    categories.map(categoryToRow),
    'F',
    accessToken
  );

  await saveSettingsToSheet(spreadsheetId, updatedSettings, accessToken);
}

export async function saveAccountsToSheet(
  spreadsheetId: string,
  accounts: Account[],
  accessToken: string
): Promise<void> {
  await overwriteSheetData(
    spreadsheetId,
    SHEET_NAMES.ACCOUNTS,
    HEADERS.ACCOUNTS,
    accounts.map(accountToRow),
    'E',
    accessToken
  );
}

export async function saveSettingsToSheet(
  spreadsheetId: string,
  settings: AppSettings,
  accessToken: string
): Promise<void> {
  const nowIso = new Date().toISOString();
  await overwriteSheetData(
    spreadsheetId,
    SHEET_NAMES.SETTINGS,
    HEADERS.SETTINGS,
    settingsToRows(settings, nowIso),
    'C',
    accessToken
  );
}

export async function saveBudgetsToSheet(
  spreadsheetId: string,
  budgets: Budget[],
  accessToken: string
): Promise<void> {
  await overwriteSheetData(
    spreadsheetId,
    SHEET_NAMES.BUDGETS,
    HEADERS.BUDGETS,
    budgets.map(budgetToRow),
    'G',
    accessToken
  );
}

export async function saveReceivablesToSheet(
  spreadsheetId: string,
  receivables: Receivable[],
  accessToken: string
): Promise<void> {
  await overwriteSheetData(
    spreadsheetId,
    SHEET_NAMES.RECEIVABLES,
    HEADERS.RECEIVABLES,
    receivables.map(receivableToRow),
    'M',
    accessToken
  );
}
