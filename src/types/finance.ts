export type TransactionType = 'Expense' | 'Income' | 'Transfer';
export type PurchaseType = 'Need' | 'Want' | '';
export type CategoryType = 'Expense' | 'Income';
export type ThemePreference = 'light' | 'dark';
export type DateFormatPreference =
  | 'DD/MM/YYYY'
  | 'DD MMM YYYY'
  | 'MM/DD/YYYY'
  | 'YYYY-MM-DD';

export type DatePeriodPreset =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all_time'
  | 'custom';

export interface DateRangeFilter {
  preset: DatePeriodPreset;
  startDate: string; // YYYY-MM-DD in local timezone
  endDate: string; // YYYY-MM-DD in local timezone
}

export interface CategorySplitItem {
  id: string;
  category: string;
  amount: number;
  description?: string;
}

export interface AmountSplitParticipant {
  id: string;
  name: string;
  amount: number;
  isSelf?: boolean;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD (local date)
  time: string; // HH:mm (24h local time)
  type: TransactionType;
  amount: number;
  description: string;
  category: string;
  paymentMethod: string;
  purchaseType: PurchaseType;
  notes: string;
  fromAccount: string;
  toAccount: string;
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
  categorySplits?: CategorySplitItem[];
  amountSplits?: AmountSplitParticipant[];
  isOfflineDraft?: boolean;
}

export type ReceivableSource = 'Split' | 'Manual';
export type ReceivableStatus = 'Pending' | 'Received';

export interface Receivable {
  id: string;
  source: ReceivableSource;
  transactionId: string; // Empty string for manual receivables
  transactionLabel: string; // Description or summary of parent tx
  participantId?: string; // Matches AmountSplitParticipant.id when source === 'Split'
  personName: string;
  amount: number;
  date: string; // YYYY-MM-DD
  status: ReceivableStatus;
  note: string;
  receivedAt: string; // ISO 8601 when marked received, else ''
  createdAt: string; // ISO 8601
  updatedAt: string; // ISO 8601
}

export interface Category {
  id: string;
  name: string;
  type: CategoryType;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  icon: string;
  isPrimary?: boolean;
}

export interface Account {
  id: string;
  name: string;
  type: 'Cash' | 'Bank' | 'Wallet' | 'Credit' | 'Investment' | 'Other';
  openingBalance: number;
  isActive: boolean;
}

export interface Budget {
  id: string;
  category: string; // 'OVERALL' or category name
  amount: number;
  period: 'Monthly' | 'Yearly';
  startDate: string;
  endDate: string;
  createdAt: string;
}

export interface BudgetAlertThresholds {
  warning: number; // default 75
  critical: number; // default 90
  exceeded: number; // default 100
  enabled: boolean;
}

export interface AppSettings {
  currency: string;
  timezone: string;
  dateFormat: DateFormatPreference;
  preferredPaymentMethod: string;
  paymentMethods: string[];
  categoryIcons: Record<string, string>;
  primaryExpenseCategoryIds: string[];
  monthlyBudget: number;
  theme: ThemePreference;
  budgetAlerts: BudgetAlertThresholds;
  paymentQrFileId?: string;
  paymentQrMimeType?: string;
  paymentQrFileName?: string;
}

export interface WorkbookData {
  spreadsheetId: string;
  spreadsheetUrl: string;
  transactions: Transaction[];
  categories: Category[];
  accounts: Account[];
  settings: AppSettings;
  budgets: Budget[];
  receivables: Receivable[];
  lastSyncedAt: string | null;
}

export type SyncStatus =
  | 'idle'
  | 'initializing'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error'
  | 'auth_expired';

export interface SyncConflict {
  transactionId: string;
  localTransaction: Transaction;
  remoteTransaction: Transaction;
}

export interface ConfirmationRequest {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'default' | 'danger';
  details?: string[];
  onConfirm: () => Promise<void> | void;
}

export const CURRENCY_OPTIONS = [
  { code: 'INR', symbol: '₹', label: 'Indian Rupee (₹)' },
  { code: 'USD', symbol: '$', label: 'US Dollar ($)' },
  { code: 'EUR', symbol: '€', label: 'Euro (€)' },
  { code: 'GBP', symbol: '£', label: 'British Pound (£)' },
  { code: 'JPY', symbol: '¥', label: 'Japanese Yen (¥)' },
  { code: 'AUD', symbol: 'A$', label: 'Australian Dollar (A$)' },
  { code: 'CAD', symbol: 'C$', label: 'Canadian Dollar (C$)' },
  { code: 'SGD', symbol: 'S$', label: 'Singapore Dollar (S$)' },
  { code: 'AED', symbol: 'د.إ', label: 'UAE Dirham (AED)' },
] as const;

export const DEFAULT_PAYMENT_METHODS = ['UPI', 'Bank Transfer', 'Card', 'Cash'];

export const DEFAULT_EXPENSE_CATEGORIES: Array<{
  id: string;
  name: string;
  icon: string;
}> = [
  { id: 'cat_exp_groceries', name: 'Groceries', icon: 'ShoppingBasket' },
  { id: 'cat_exp_outdoor_food', name: 'Outdoor Food', icon: 'Utensils' },
  { id: 'cat_exp_household', name: 'Household Items', icon: 'Home' },
  { id: 'cat_exp_social', name: 'Social Life', icon: 'Users' },
  { id: 'cat_exp_transport', name: 'Transportation', icon: 'Car' },
  { id: 'cat_exp_clothes', name: 'Clothes', icon: 'Shirt' },
  { id: 'cat_exp_health', name: 'Health', icon: 'HeartPulse' },
  { id: 'cat_exp_education', name: 'Education', icon: 'GraduationCap' },
  { id: 'cat_exp_gift', name: 'Gift', icon: 'Gift' },
];

export const DEFAULT_INCOME_CATEGORIES: Array<{
  id: string;
  name: string;
  icon: string;
}> = [
  { id: 'cat_inc_salary', name: 'Salary', icon: 'Briefcase' },
  { id: 'cat_inc_business', name: 'Business', icon: 'Building2' },
  { id: 'cat_inc_freelancing', name: 'Freelancing', icon: 'Laptop' },
  { id: 'cat_inc_investment', name: 'Investment', icon: 'TrendingUp' },
  { id: 'cat_inc_gift', name: 'Gift', icon: 'Gift' },
  { id: 'cat_inc_other', name: 'Other', icon: 'CircleDollarSign' },
];

export function createDefaultCategories(nowIso: string): Category[] {
  const expense = DEFAULT_EXPENSE_CATEGORIES.map((c, idx) => ({
    id: c.id,
    name: c.name,
    type: 'Expense' as const,
    displayOrder: idx + 1,
    isActive: true,
    createdAt: nowIso,
    icon: c.icon,
    isPrimary: idx < 9,
  }));
  const income = DEFAULT_INCOME_CATEGORIES.map((c, idx) => ({
    id: c.id,
    name: c.name,
    type: 'Income' as const,
    displayOrder: idx + 1,
    isActive: true,
    createdAt: nowIso,
    icon: c.icon,
    isPrimary: true,
  }));
  return [...expense, ...income];
}

export function createDefaultAccounts(): Account[] {
  return [
    {
      id: 'acc_cash',
      name: 'Cash',
      type: 'Cash',
      openingBalance: 0,
      isActive: true,
    },
    {
      id: 'acc_bank',
      name: 'Bank',
      type: 'Bank',
      openingBalance: 0,
      isActive: true,
    },
  ];
}

export function createDefaultSettings(): AppSettings {
  const localTz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
      : 'UTC';
  const defaultIcons: Record<string, string> = {};
  for (const c of [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES]) {
    defaultIcons[c.id] = c.icon;
  }
  return {
    currency: 'INR',
    timezone: localTz,
    dateFormat: 'DD/MM/YYYY',
    preferredPaymentMethod: 'UPI',
    paymentMethods: [...DEFAULT_PAYMENT_METHODS],
    categoryIcons: defaultIcons,
    primaryExpenseCategoryIds: DEFAULT_EXPENSE_CATEGORIES.map((c) => c.id),
    monthlyBudget: 0,
    theme: 'light',
    budgetAlerts: {
      warning: 75,
      critical: 90,
      exceeded: 100,
      enabled: true,
    },
  };
}
