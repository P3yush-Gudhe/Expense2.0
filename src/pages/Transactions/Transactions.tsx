import React, { useState, useMemo, useCallback } from 'react';
import { motion } from 'framer-motion';
import {
  Search, Filter, Plus, Pencil, Trash2, Copy,
  ArrowUpDown, ArrowUp, ArrowDown, Download, CheckSquare, Square,
} from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../../components/Toast/Toast';
import TransactionModal from '../../components/TransactionModal/TransactionModal';
import ConfirmDialog from '../../components/ConfirmDialog/ConfirmDialog';
import { formatCurrency, formatDate, getCurrencySymbol } from '../../utils/formatters';
import { exportTransactionsCSV } from '../../utils/export';
import type { Transaction, Category, TransactionType, PaymentMethod } from '../../types';
import styles from './Transactions.module.css';

type SortField = 'date' | 'amount' | 'category';
type SortDir = 'asc' | 'desc';

const PAGE_SIZE = 10;

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#f59e0b', Groceries: '#10b981', Transport: '#3b82f6', Shopping: '#ec4899',
  Entertainment: '#8b5cf6', Health: '#ef4444', Education: '#06b6d4', Bills: '#f97316',
  Rent: '#6366f1', Travel: '#14b8a6', Personal: '#a855f7', Miscellaneous: '#64748b',
  Salary: '#22c55e', Freelancing: '#0ea5e9', Investments: '#84cc16', Other: '#94a3b8',
};

const Transactions: React.FC = () => {
  const { state, deleteTransaction, deleteTransactionsBulk, addTransaction } = useFinance();
  const { showToast } = useToast();
  const currency = state.settings.currency;
  const currencySymbol = getCurrencySymbol(currency);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | undefined>();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  // Filter state
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<TransactionType | 'all'>('all');
  const [filterCategory, setFilterCategory] = useState<Category | 'all'>('all');
  const [filterMethod, setFilterMethod] = useState<PaymentMethod | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [amountMin, setAmountMin] = useState('');
  const [amountMax, setAmountMax] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // Sort state
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  // Pagination
  const [page, setPage] = useState(1);

  // Bulk selection
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);

  // ─── Filtered + Sorted ────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    let list = [...state.transactions];

    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (t) =>
          t.category.toLowerCase().includes(q) ||
          (t.note ?? '').toLowerCase().includes(q) ||
          String(t.amount).includes(q)
      );
    }
    if (filterType !== 'all') list = list.filter((t) => t.type === filterType);
    if (filterCategory !== 'all') list = list.filter((t) => t.category === filterCategory);
    if (filterMethod !== 'all') list = list.filter((t) => t.paymentMethod === filterMethod);
    if (dateFrom) list = list.filter((t) => new Date(t.date) >= new Date(dateFrom));
    if (dateTo) list = list.filter((t) => new Date(t.date) <= new Date(dateTo + 'T23:59:59'));
    if (amountMin) list = list.filter((t) => t.amount >= Number(amountMin));
    if (amountMax) list = list.filter((t) => t.amount <= Number(amountMax));

    list.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') cmp = new Date(a.date).getTime() - new Date(b.date).getTime();
      else if (sortField === 'amount') cmp = a.amount - b.amount;
      else cmp = a.category.localeCompare(b.category);
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return list;
  }, [state.transactions, search, filterType, filterCategory, filterMethod, dateFrom, dateTo, amountMin, amountMax, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  // Reset to page 1 when filters change
  const resetPage = useCallback(() => setPage(1), []);

  // ─── Handlers ─────────────────────────────────────────────────────────────
  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortField(field); setSortDir('desc'); }
    resetPage();
  };

  const handleEdit = (t: Transaction) => { setEditingTransaction(t); setIsModalOpen(true); };

  const handleDelete = (id: string) => setDeleteTarget(id);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await deleteTransaction(deleteTarget);
      showToast('Transaction deleted', 'success');
      setSelected(prev => { const next = new Set(prev); next.delete(deleteTarget!); return next; });
    } catch (err) {
      showToast((err as Error).message || 'Delete failed', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleDuplicate = async (t: Transaction) => {
    const now = new Date().toISOString();
    const { v4: uuidv4 } = await import('uuid');
    const dup = { ...t, id: uuidv4(), createdAt: now, updatedAt: now };
    try {
      await addTransaction(dup);
      showToast('Transaction duplicated', 'info');
    } catch (err) {
      showToast((err as Error).message || 'Duplicate failed', 'error');
    }
  };

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === paginated.length) setSelected(new Set());
    else setSelected(new Set(paginated.map((t) => t.id)));
  };

  const handleBulkDelete = async () => {
    try {
      await deleteTransactionsBulk(Array.from(selected));
      showToast(`${selected.size} transactions deleted`, 'success');
      setSelected(new Set());
    } catch (err) {
      showToast((err as Error).message || 'Bulk delete failed', 'error');
    } finally {
      setBulkDeleteOpen(false);
    }
  };

  const handleExportCSV = () => {
    const toExport = selected.size > 0 ? filtered.filter((t) => selected.has(t.id)) : filtered;
    exportTransactionsCSV(toExport, `transactions_${new Date().toISOString().split('T')[0]}.csv`, currency);
    showToast(`Exported ${toExport.length} transactions`, 'success');
  };

  const clearFilters = () => {
    setSearch(''); setFilterType('all'); setFilterCategory('all');
    setFilterMethod('all'); setDateFrom(''); setDateTo('');
    setAmountMin(''); setAmountMax('');
    resetPage();
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <ArrowUpDown size={14} opacity={0.4} />;
    return sortDir === 'asc' ? <ArrowUp size={14} /> : <ArrowDown size={14} />;
  };

  const allCategories = Array.from(new Set(state.transactions.map((t) => t.category)));
  const allMethods = Array.from(new Set(state.transactions.map((t) => t.paymentMethod)));

  return (
    <div className={styles.page}>
      <TransactionModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditingTransaction(undefined); }}
        editTransaction={editingTransaction}
      />
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Transaction"
        message="Are you sure you want to delete this transaction? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
        isDangerous
      />
      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        title={`Delete ${selected.size} Transactions`}
        message="This will permanently remove the selected transactions. This cannot be undone."
        confirmLabel="Delete All"
        onConfirm={handleBulkDelete}
        onCancel={() => setBulkDeleteOpen(false)}
        isDangerous
      />

      {/* Header */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Transactions</h1>
          <p className={styles.subtitle}>{filtered.length} transactions found</p>
        </div>
        <div className={styles.headerActions}>
          {selected.size > 0 && (
            <>
              <button className={styles.dangerOutlineBtn} onClick={() => setBulkDeleteOpen(true)}>
                <Trash2 size={16} /> Delete ({selected.size})
              </button>
            </>
          )}
          <button className={styles.outlineBtn} onClick={handleExportCSV}>
            <Download size={16} /> Export CSV
          </button>
          <button className={styles.primaryBtn} onClick={() => { setEditingTransaction(undefined); setIsModalOpen(true); }}>
            <Plus size={18} /> Add Transaction
          </button>
        </div>
      </div>

      {/* Search & Filter Bar */}
      <div className={styles.filterBar}>
        <div className={styles.searchWrapper}>
          <Search size={16} className={styles.searchIcon} />
          <input
            type="text"
            placeholder="Search by category, note or amount..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); resetPage(); }}
            className={styles.searchInput}
          />
          {search && (
            <button className={styles.clearSearch} onClick={() => { setSearch(''); resetPage(); }}>×</button>
          )}
        </div>

        <div className={styles.quickFilters}>
          {(['all', 'income', 'expense'] as const).map((t) => (
            <button
              key={t}
              className={`${styles.pill} ${filterType === t ? styles.pillActive : ''}`}
              onClick={() => { setFilterType(t); resetPage(); }}
            >
              {t === 'all' ? 'All' : t === 'income' ? 'Income' : 'Expense'}
            </button>
          ))}
        </div>

        <button
          className={`${styles.outlineBtn} ${showFilters ? styles.outlineBtnActive : ''}`}
          onClick={() => setShowFilters((v) => !v)}
        >
          <Filter size={16} /> Filters
        </button>
      </div>

      {/* Advanced Filters */}
      {showFilters && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className={styles.advancedFilters}
        >
          <div className={styles.filterGrid}>
            <div className={styles.filterGroup}>
              <label>Category</label>
              <select value={filterCategory} onChange={(e) => { setFilterCategory(e.target.value as Category | 'all'); resetPage(); }}>
                <option value="all">All Categories</option>
                {allCategories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div className={styles.filterGroup}>
              <label>Payment Method</label>
              <select value={filterMethod} onChange={(e) => { setFilterMethod(e.target.value as PaymentMethod | 'all'); resetPage(); }}>
                <option value="all">All Methods</option>
                {allMethods.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div className={styles.filterGroup}>
              <label>From Date</label>
              <input type="date" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); resetPage(); }} />
            </div>
            <div className={styles.filterGroup}>
              <label>To Date</label>
              <input type="date" value={dateTo} onChange={(e) => { setDateTo(e.target.value); resetPage(); }} />
            </div>
            <div className={styles.filterGroup}>
              <label>Min Amount ({currencySymbol})</label>
              <input type="number" placeholder="0" value={amountMin} onChange={(e) => { setAmountMin(e.target.value); resetPage(); }} />
            </div>
            <div className={styles.filterGroup}>
              <label>Max Amount ({currencySymbol})</label>
              <input type="number" placeholder="∞" value={amountMax} onChange={(e) => { setAmountMax(e.target.value); resetPage(); }} />
            </div>
          </div>
          <button className={styles.clearBtn} onClick={clearFilters}>Clear All Filters</button>
        </motion.div>
      )}

      {/* Table */}
      <div className={`${styles.tableCard} ${styles.glassCard}`}>
        {paginated.length === 0 ? (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}>📭</div>
            <h3>No transactions found</h3>
            <p>Try adjusting your filters or add a new transaction.</p>
            <button className={styles.primaryBtn} onClick={() => setIsModalOpen(true)}>
              <Plus size={16} /> Add Transaction
            </button>
          </div>
        ) : (
          <>
            <div className={styles.tableWrapper}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>
                      <button onClick={toggleSelectAll} className={styles.checkBtn} aria-label="Select all">
                        {selected.size === paginated.length && paginated.length > 0 ? (
                          <CheckSquare size={16} color="var(--accent-blue-strong)" />
                        ) : (
                          <Square size={16} />
                        )}
                      </button>
                    </th>
                    <th>
                      <button className={styles.sortBtn} onClick={() => handleSort('date')}>
                        Date <SortIcon field="date" />
                      </button>
                    </th>
                    <th>
                      <button className={styles.sortBtn} onClick={() => handleSort('category')}>
                        Category <SortIcon field="category" />
                      </button>
                    </th>
                    <th>Note</th>
                    <th>Method</th>
                    <th>
                      <button className={styles.sortBtn} onClick={() => handleSort('amount')}>
                        Amount <SortIcon field="amount" />
                      </button>
                    </th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.map((t) => (
                    <motion.tr
                      key={t.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className={`${styles.row} ${selected.has(t.id) ? styles.selectedRow : ''}`}
                    >
                      <td>
                        <button onClick={() => toggleSelect(t.id)} className={styles.checkBtn} aria-label="Select">
                          {selected.has(t.id) ? (
                            <CheckSquare size={16} color="var(--accent-blue-strong)" />
                          ) : (
                            <Square size={16} />
                          )}
                        </button>
                      </td>
                      <td className={styles.dateCell}>{formatDate(t.date)}</td>
                      <td>
                        <span
                          className={styles.categoryBadge}
                          style={{ backgroundColor: `${CATEGORY_COLORS[t.category] ?? '#64748b'}22`, color: CATEGORY_COLORS[t.category] ?? '#64748b' }}
                        >
                          {t.category}
                        </span>
                      </td>
                      <td className={styles.noteCell}>{t.note ?? '—'}</td>
                      <td className={styles.methodCell}>{t.paymentMethod}</td>
                      <td className={`${styles.amountCell} ${t.type === 'income' ? styles.income : styles.expense}`}>
                        {t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount, currency)}
                      </td>
                      <td>
                        <div className={styles.actionBtns}>
                          <button
                            className={styles.iconBtn}
                            onClick={() => handleEdit(t)}
                            title="Edit"
                            aria-label="Edit transaction"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            className={styles.iconBtn}
                            onClick={() => handleDuplicate(t)}
                            title="Duplicate"
                            aria-label="Duplicate transaction"
                          >
                            <Copy size={15} />
                          </button>
                          <button
                            className={`${styles.iconBtn} ${styles.deleteBtn}`}
                            onClick={() => handleDelete(t.id)}
                            title="Delete"
                            aria-label="Delete transaction"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </motion.tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className={styles.pagination}>
              <span className={styles.pageInfo}>
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}
              </span>
              <div className={styles.pageControls}>
                <button
                  className={styles.pageBtn}
                  disabled={page === 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  ← Prev
                </button>
                {Array.from({ length: totalPages }, (_, i) => i + 1)
                  .filter((p) => p === 1 || p === totalPages || Math.abs(p - page) <= 1)
                  .reduce<(number | '...')[]>((acc, p, i, arr) => {
                    if (i > 0 && (arr[i - 1] as number) < p - 1) acc.push('...');
                    acc.push(p);
                    return acc;
                  }, [])
                  .map((p, i) =>
                    p === '...' ? (
                      <span key={`ellipsis-${i}`} className={styles.ellipsis}>…</span>
                    ) : (
                      <button
                        key={p}
                        className={`${styles.pageBtn} ${page === p ? styles.pageBtnActive : ''}`}
                        onClick={() => setPage(p as number)}
                      >
                        {p}
                      </button>
                    )
                  )}
                <button
                  className={styles.pageBtn}
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next →
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default Transactions;
