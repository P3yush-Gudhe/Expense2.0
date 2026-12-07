import type { Transaction, FinanceState } from '../types';

export const exportTransactionsCSV = (
  transactions: Transaction[],
  filename = 'transactions.csv',
  currency = 'INR'
) => {
  const headers = ['Date', 'Type', 'Category', `Amount (${currency})`, 'Payment Method', 'Note', 'Tags'];
  const rows = transactions.map((t) => [
    new Date(t.date).toLocaleDateString('en-IN'),
    t.type,
    t.category,
    t.amount.toFixed(2),
    t.paymentMethod,
    t.note ?? '',
    (t.tags ?? []).join('; '),
  ]);

  const csv = [headers, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  downloadFile(csv, filename, 'text/csv;charset=utf-8;');
};

export const exportFullData = (state: FinanceState) => {
  const json = JSON.stringify(state, null, 2);
  downloadFile(json, 'finpilot_backup.json', 'application/json');
};

const downloadFile = (content: string, filename: string, mimeType: string) => {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
};
