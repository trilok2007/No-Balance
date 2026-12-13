import { WorkbookData } from '../types/finance';
import { HEADERS } from './sheetsDb';

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportTransactionsToCsv(data: WorkbookData): void {
  const rows = [
    HEADERS.TRANSACTIONS,
    ...data.transactions.map((t) => [
      t.id,
      t.date,
      t.time,
      t.type,
      t.amount,
      t.description,
      t.category,
      t.paymentMethod,
      t.purchaseType,
      t.notes,
      t.fromAccount,
      t.toAccount,
      t.createdAt,
      t.updatedAt,
      t.categorySplits ? JSON.stringify(t.categorySplits) : '',
      t.amountSplits ? JSON.stringify(t.amountSplits) : '',
    ]),
  ];

  const csv = rows
    .map((r) => r.map((cell) => escapeCsvCell(cell)).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const stamp = new Date().toISOString().slice(0, 10);
  triggerDownload(blob, `no-balance-transactions-${stamp}.csv`);
}

export async function exportWorkbookToExcel(data: WorkbookData): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const txSheet = XLSX.utils.aoa_to_sheet([
    HEADERS.TRANSACTIONS,
    ...data.transactions.map((t) => [
      t.id,
      t.date,
      t.time,
      t.type,
      t.amount,
      t.description,
      t.category,
      t.paymentMethod,
      t.purchaseType,
      t.notes,
      t.fromAccount,
      t.toAccount,
      t.createdAt,
      t.updatedAt,
      t.categorySplits ? JSON.stringify(t.categorySplits) : '',
      t.amountSplits ? JSON.stringify(t.amountSplits) : '',
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, txSheet, 'Transactions');

  const catSheet = XLSX.utils.aoa_to_sheet([
    HEADERS.CATEGORIES,
    ...data.categories.map((c) => [
      c.id,
      c.name,
      c.type,
      c.displayOrder,
      c.isActive ? 'TRUE' : 'FALSE',
      c.createdAt,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, catSheet, 'Categories');

  const accSheet = XLSX.utils.aoa_to_sheet([
    HEADERS.ACCOUNTS,
    ...data.accounts.map((a) => [
      a.id,
      a.name,
      a.type,
      a.openingBalance,
      a.isActive ? 'TRUE' : 'FALSE',
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, accSheet, 'Accounts');

  const budSheet = XLSX.utils.aoa_to_sheet([
    HEADERS.BUDGETS,
    ...data.budgets.map((b) => [
      b.id,
      b.category,
      b.amount,
      b.period,
      b.startDate,
      b.endDate,
      b.createdAt,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, budSheet, 'Budgets');

  const recSheet = XLSX.utils.aoa_to_sheet([
    HEADERS.RECEIVABLES,
    ...(data.receivables || []).map((r) => [
      r.id,
      r.source,
      r.transactionId,
      r.transactionLabel,
      r.participantId || '',
      r.personName,
      r.amount,
      r.date,
      r.status,
      r.note,
      r.receivedAt,
      r.createdAt,
      r.updatedAt,
    ]),
  ]);
  XLSX.utils.book_append_sheet(wb, recSheet, 'Receivables');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `No-Balance-Financial-Data-${stamp}.xlsx`);
}
