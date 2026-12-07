import React, { useMemo, useState } from 'react';
import { useFinance } from '../../context/FinanceContext';
import { formatCurrency } from '../../utils/formatters';
import type { Transaction } from '../../types';

// ─── Types ────────────────────────────────────────────────────────────────────
const RANGE_OPTIONS = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: 'ytd', label: 'Year to date' },
] as const;
type RangeKey = typeof RANGE_OPTIONS[number]['key'];

const TABS = ['Overview', 'Categories', 'Transactions'] as const;
type Tab = typeof TABS[number];

function rangeToDays(key: RangeKey): number {
  switch (key) {
    case '7d': return 7;
    case '30d': return 30;
    case '90d': return 90;
    case 'ytd': return Math.floor((Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()) / 86400000) + 1;
  }
}

function toCSV(rows: Transaction[]): string {
  const header = ['Date', 'Type', 'Category', 'Note', 'Payment Method', 'Amount'];
  const lines = rows.map(r => [
    new Date(r.date).toLocaleDateString('en-IN'),
    r.type,
    r.category,
    `"${(r.note ?? '').replace(/"/g, '""')}"`,
    r.paymentMethod,
    r.type === 'income' ? r.amount.toFixed(2) : `-${r.amount.toFixed(2)}`,
  ].join(','));
  return [header.join(','), ...lines].join('\n');
}

function downloadCSV(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#f59e0b', Groceries: '#10b981', Transport: '#3b82f6', Shopping: '#ec4899',
  Entertainment: '#8b5cf6', Health: '#ef4444', Education: '#06b6d4', Bills: '#f97316',
  Rent: '#6366f1', Travel: '#14b8a6', Personal: '#a855f7', Miscellaneous: '#64748b',
  Salary: '#22c55e', Freelancing: '#0ea5e9', Investments: '#84cc16', Other: '#94a3b8',
};

// ─── Sub-components ───────────────────────────────────────────────────────────
const SummaryCard: React.FC<{ label: string; value: string; accentBg: string; accentStrong: string }> = ({
  label, value, accentBg, accentStrong,
}) => (
  <div className="glass" style={{ padding: 'var(--spacing-3)' }}>
    <div style={{ width: 36, height: 36, borderRadius: 'var(--radius-md)', background: accentBg, marginBottom: 12 }} />
    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 22, fontWeight: 700, color: accentStrong }}>{value}</div>
  </div>
);

const EmptyState: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--text-muted)', fontSize: 14 }}>{text}</div>
);

const MiniBarChart: React.FC<{ rows: Transaction[]; currency: string }> = ({ rows, currency }) => {
  const byDay = useMemo(() => {
    const map = new Map<string, { income: number; expense: number }>();
    rows.forEach(t => {
      const day = t.date.split('T')[0];
      const entry = map.get(day) ?? { income: 0, expense: 0 };
      if (t.type === 'income') entry.income += t.amount;
      else entry.expense += t.amount;
      map.set(day, entry);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  if (byDay.length === 0) return <EmptyState text="No activity in this range." />;

  const max = Math.max(...byDay.map(([, v]) => Math.max(v.income, v.expense)), 1);

  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8, height: 160 }}>
      {byDay.map(([date, val]) => (
        <div key={date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}
          title={`${date}\nIncome: ${formatCurrency(val.income, currency)}\nExpense: ${formatCurrency(val.expense, currency)}`}>
          <div style={{ width: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', height: 130, gap: 2 }}>
            {val.income > 0 && (
              <div style={{ width: '100%', height: `${(val.income / max) * 120}px`, borderRadius: '4px 4px 0 0', background: 'var(--accent-green-strong)', transition: 'height 0.4s ease' }} />
            )}
            {val.expense > 0 && (
              <div style={{ width: '100%', height: `${(val.expense / max) * 120}px`, borderRadius: '4px 4px 0 0', background: 'var(--accent-pink-strong)', transition: 'height 0.4s ease' }} />
            )}
          </div>
          <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>
            {new Date(date + 'T00:00:00').toLocaleDateString(undefined, { day: 'numeric' })}
          </span>
        </div>
      ))}
    </div>
  );
};

// ─── Reports Page ─────────────────────────────────────────────────────────────
const Reports: React.FC = () => {
  const { state } = useFinance();
  const currency = state.settings.currency;
  const [tab, setTab] = useState<Tab>('Overview');
  const [range, setRange] = useState<RangeKey>('30d');
  const [exportState, setExportState] = useState<'idle' | 'done'>('idle');

  const filtered = useMemo(() => {
    const days = rangeToDays(range);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    cutoff.setHours(0, 0, 0, 0);
    return state.transactions.filter(t => new Date(t.date) >= cutoff);
  }, [state.transactions, range]);

  const income = filtered.filter(t => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expenses = filtered.filter(t => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const net = income - expenses;

  const byCategory = useMemo(() => {
    const map = new Map<string, number>();
    filtered.forEach(t => {
      if (t.type !== 'expense') return;
      map.set(t.category, (map.get(t.category) ?? 0) + t.amount);
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [filtered]);

  const maxCategory = byCategory.length ? byCategory[0][1] : 1;

  const handleExport = () => {
    downloadCSV(`finpilot-report-${range}-${Date.now()}.csv`, toCSV(filtered));
    setExportState('done');
    setTimeout(() => setExportState('idle'), 1800);
  };

  // Empty state when no transactions at all
  if (state.transactions.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Reports</h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: 14 }}>
            See where your money went, and export it whenever you need to.
          </p>
        </div>
        <div className="glass" style={{ padding: 64, textAlign: 'center' }}>
          <div style={{ fontSize: 56, marginBottom: 16 }}>📊</div>
          <h3 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>No reports available</h3>
          <p style={{ color: 'var(--text-secondary)', fontSize: 14, maxWidth: 320, margin: '0 auto' }}>
            Start adding transactions and your reports will appear here automatically.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--spacing-3)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 'var(--spacing-2)' }}>
        <div>
          <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Reports</h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: 6, fontSize: 14 }}>
            See where your money went, and export it whenever you need to.
          </p>
        </div>
        <button
          onClick={handleExport}
          className="glass"
          style={{
            padding: '10px 18px', fontWeight: 600, fontSize: 14,
            color: exportState === 'done' ? 'var(--accent-green-strong)' : 'var(--accent-purple-strong)',
            display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
          }}
        >
          {exportState === 'done' ? '✓ Exported' : '⬇ Export CSV'}
        </button>
      </div>

      {/* Range selector */}
      <div className="glass" style={{ display: 'inline-flex', padding: 4, gap: 4, width: 'fit-content' }}>
        {RANGE_OPTIONS.map(opt => (
          <button
            key={opt.key}
            onClick={() => setRange(opt.key)}
            style={{
              padding: '8px 14px', borderRadius: 'var(--radius-md)', fontSize: 13, fontWeight: 600,
              color: range === opt.key ? '#fff' : 'var(--text-secondary)',
              background: range === opt.key ? 'var(--accent-purple-strong)' : 'transparent',
              transition: 'all var(--transition-fast)', cursor: 'pointer', border: 'none',
            }}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 'var(--spacing-2)', borderBottom: '1px solid var(--border-color)' }}>
        {TABS.map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            style={{
              padding: '10px 4px', fontSize: 14, fontWeight: 600, cursor: 'pointer',
              color: tab === t ? 'var(--text-primary)' : 'var(--text-muted)',
              borderBottom: tab === t ? '2px solid var(--accent-purple-strong)' : '2px solid transparent',
              borderRadius: 0, background: 'none', border: 'none',
              borderBottomColor: tab === t ? 'var(--accent-purple-strong)' : 'transparent',
              borderBottomStyle: 'solid', borderBottomWidth: '2px',
            }}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Summary cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 'var(--spacing-2)' }}>
        <SummaryCard label="Income" value={formatCurrency(income, currency)} accentBg="var(--accent-green)" accentStrong="var(--accent-green-strong)" />
        <SummaryCard label="Expenses" value={formatCurrency(expenses, currency)} accentBg="var(--accent-pink)" accentStrong="var(--accent-pink-strong)" />
        <SummaryCard
          label="Net"
          value={formatCurrency(net, currency)}
          accentBg="var(--accent-blue)"
          accentStrong={net >= 0 ? 'var(--accent-blue-strong)' : 'var(--accent-pink-strong)'}
        />
      </div>

      {/* Tab content */}
      {tab === 'Overview' && (
        <div className="glass" style={{ padding: 'var(--spacing-3)' }}>
          <h3 style={{ fontSize: 15, marginBottom: 'var(--spacing-2)' }}>Cash flow by day</h3>
          <MiniBarChart rows={filtered} currency={currency} />
          <div style={{ display: 'flex', gap: 16, marginTop: 12 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent-green-strong)', display: 'inline-block' }} /> Income
            </span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              <span style={{ width: 10, height: 10, borderRadius: 3, background: 'var(--accent-pink-strong)', display: 'inline-block' }} /> Expense
            </span>
          </div>
        </div>
      )}

      {tab === 'Categories' && (
        <div className="glass" style={{ padding: 'var(--spacing-3)' }}>
          <h3 style={{ fontSize: 15, marginBottom: 'var(--spacing-2)' }}>Spending by category</h3>
          {byCategory.length === 0 ? (
            <EmptyState text="No expenses in this range." />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {byCategory.map(([cat, amt]) => (
                <div key={cat}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                    <span style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 8, height: 8, borderRadius: '50%', background: CATEGORY_COLORS[cat] ?? '#94a3b8', display: 'inline-block', flexShrink: 0 }} />
                      {cat}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>{formatCurrency(amt, currency)}</span>
                  </div>
                  <div style={{ height: 8, borderRadius: 'var(--radius-full)', background: 'var(--surface-color)' }}>
                    <div
                      style={{
                        height: '100%', width: `${(amt / maxCategory) * 100}%`,
                        borderRadius: 'var(--radius-full)',
                        background: CATEGORY_COLORS[cat] ?? '#94a3b8',
                        transition: 'width var(--transition-normal)',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'Transactions' && (
        <div className="glass" style={{ padding: 'var(--spacing-3)', overflowX: 'auto' }}>
          <h3 style={{ fontSize: 15, marginBottom: 'var(--spacing-2)' }}>
            Transactions ({filtered.length})
          </h3>
          {filtered.length === 0 ? (
            <EmptyState text="No transactions in this range." />
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: 'var(--text-muted)', fontSize: 12, textTransform: 'uppercase' }}>
                  <th style={{ padding: '8px 12px 8px 0' }}>Date</th>
                  <th style={{ padding: '8px 12px' }}>Note</th>
                  <th style={{ padding: '8px 12px' }}>Category</th>
                  <th style={{ padding: '8px 12px' }}>Method</th>
                  <th style={{ padding: '8px 0 8px 12px', textAlign: 'right' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {filtered
                  .slice()
                  .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                  .map(t => (
                    <tr key={t.id} style={{ borderTop: '1px solid var(--border-color)' }}>
                      <td style={{ padding: '10px 12px 10px 0', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                        {new Date(t.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                      </td>
                      <td style={{ padding: '10px 12px', color: 'var(--text-secondary)', maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {t.note || t.category}
                      </td>
                      <td style={{ padding: '10px 12px' }}>
                        <span style={{
                          fontSize: 12, fontWeight: 600, padding: '3px 10px',
                          borderRadius: 'var(--radius-full)',
                          background: `${CATEGORY_COLORS[t.category] ?? '#94a3b8'}22`,
                          color: CATEGORY_COLORS[t.category] ?? '#94a3b8',
                        }}>
                          {t.category}
                        </span>
                      </td>
                      <td style={{ padding: '10px 12px', color: 'var(--text-muted)', fontSize: 13 }}>
                        {t.paymentMethod}
                      </td>
                      <td style={{
                        padding: '10px 0 10px 12px', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap',
                        color: t.type === 'income' ? 'var(--accent-green-strong)' : 'var(--accent-pink-strong)',
                      }}>
                        {t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount, currency)}
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
};

export default Reports;
