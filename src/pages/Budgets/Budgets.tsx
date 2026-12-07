import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, X, Pencil, Trash2, Activity, ShieldCheck } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../../components/Toast/Toast';
import ConfirmDialog from '../../components/ConfirmDialog/ConfirmDialog';
import { formatCurrency, getCurrencySymbol } from '../../utils/formatters';
import { computeMonthPace, computeBudgetPace } from '../../utils/calculations';
import type { Category, Budget } from '../../types';
import styles from './Budgets.module.css';

const BUDGET_CATEGORIES: Category[] = [
  'Food', 'Groceries', 'Transport', 'Shopping', 'Entertainment',
  'Health', 'Education', 'Bills', 'Rent', 'Travel', 'Personal', 'Miscellaneous', 'Other',
];

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#f59e0b', Groceries: '#10b981', Transport: '#3b82f6', Shopping: '#ec4899',
  Entertainment: '#8b5cf6', Health: '#ef4444', Education: '#06b6d4', Bills: '#f97316',
  Rent: '#6366f1', Travel: '#14b8a6', Personal: '#a855f7', Miscellaneous: '#64748b', Other: '#94a3b8',
};

interface BudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  editBudget?: Budget;
  currency: string;
}

const BudgetModal: React.FC<BudgetModalProps> = ({ isOpen, onClose, editBudget, currency }) => {
  const { saveBudget } = useFinance();
  const { showToast } = useToast();
  const [category, setCategory] = useState<Category>(editBudget?.category ?? 'Food');
  const [limit, setLimit] = useState(editBudget ? String(editBudget.limit) : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setCategory(editBudget?.category ?? 'Food');
      setLimit(editBudget ? String(editBudget.limit) : '');
      setError('');
    }
  }, [editBudget, isOpen]);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!limit || isNaN(Number(limit)) || Number(limit) <= 0) {
      setError('Please enter a valid positive limit.'); return;
    }
    setSaving(true);
    await new Promise((r) => setTimeout(r, 150));
    const now = new Date().toISOString();
    const budget: Budget = {
      id: editBudget?.id ?? uuidv4(),
      category,
      limit: Number(limit),
      month: editBudget?.month ?? new Date().getMonth(),
      year: editBudget?.year ?? new Date().getFullYear(),
      createdAt: editBudget?.createdAt ?? now,
    };
    try {
      await saveBudget(budget);
      showToast(editBudget ? 'Budget updated' : 'Budget created', 'success');
      onClose();
    } catch (err) {
      showToast((err as Error).message || 'Failed to save budget', 'error');
    } finally {
      setSaving(false);
    }
  }, [category, limit, editBudget, saveBudget, showToast, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className={styles.overlay} onClick={onClose}>
          <motion.div
            initial={{ opacity: 0, scale: 0.93 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.93 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3>{editBudget ? 'Edit Budget' : 'Create Budget'}</h3>
              <button onClick={onClose} className={styles.closeBtn} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.inputGroup}>
                <label>Category</label>
                <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                  {BUDGET_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className={styles.inputGroup}>
                <label>Monthly Limit ({getCurrencySymbol(currency)})</label>
                <input
                  type="number" min="1" step="100"
                  value={limit} onChange={(e) => { setLimit(e.target.value); setError(''); }}
                  placeholder="e.g. 10000"
                  autoFocus
                />
                {error && <span className={styles.error}>{error}</span>}
              </div>
              <button type="submit" className={styles.submitBtn} disabled={saving}>
                {saving ? 'Saving...' : editBudget ? 'Update Budget' : 'Create Budget'}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

const Budgets: React.FC = () => {
  const { state, budgetUtilization, deleteBudget } = useFinance();
  const { showToast } = useToast();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editBudget, setEditBudget] = useState<Budget | undefined>();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const currency = state.settings.currency;

  const totalBudget = useMemo(() => budgetUtilization.reduce((s, b) => s + b.budget.limit, 0), [budgetUtilization]);
  const totalSpent = useMemo(() => budgetUtilization.reduce((s, b) => s + b.spent, 0), [budgetUtilization]);
  const overBudget = useMemo(() => budgetUtilization.filter((b) => b.spent > b.budget.limit), [budgetUtilization]);
  const monthPace = useMemo(() => computeMonthPace(state.budgets, state.transactions), [state.budgets, state.transactions]);

  const handleDelete = useCallback(async () => {
    if (!deleteId) return;
    try {
      await deleteBudget(deleteId);
      showToast('Budget deleted', 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to delete budget', 'error');
    } finally {
      setDeleteId(null);
    }
  }, [deleteId, deleteBudget, showToast]);

  const getBarColor = (pct: number) => {
    if (pct >= 100) return '#ef4444';
    if (pct >= 80) return '#f59e0b';
    return 'var(--accent-green-strong)';
  };

  return (
    <div className={styles.page}>
      <BudgetModal
        isOpen={isModalOpen}
        onClose={() => { setIsModalOpen(false); setEditBudget(undefined); }}
        editBudget={editBudget}
        currency={currency}
      />
      <ConfirmDialog
        isOpen={Boolean(deleteId)}
        title="Delete Budget"
        message="Are you sure you want to remove this budget category? Your transactions won't be affected."
        confirmLabel="Delete"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
        isDangerous
      />

      {/* Header */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Budgets</h1>
          <p className={styles.subtitle}>Track monthly spending limits &amp; burn-rate pace</p>
        </div>
        <button className={styles.primaryBtn} onClick={() => { setEditBudget(undefined); setIsModalOpen(true); }}>
          <Plus size={18} /> Add Budget
        </button>
      </div>

      {/* Summary Cards */}
      <div className={styles.summaryGrid}>
        <motion.div whileHover={{ scale: 1.02 }} className={`${styles.summaryCard} ${styles.glassCard}`}>
          <span className={styles.summaryLabel}>Total Budget</span>
          <span className={styles.summaryValue}>{formatCurrency(totalBudget, currency)}</span>
        </motion.div>
        <motion.div whileHover={{ scale: 1.02 }} className={`${styles.summaryCard} ${styles.glassCard}`}>
          <span className={styles.summaryLabel}>Total Spent</span>
          <span className={`${styles.summaryValue} ${totalSpent > totalBudget ? styles.danger : ''}`}>{formatCurrency(totalSpent, currency)}</span>
        </motion.div>
        <motion.div whileHover={{ scale: 1.02 }} className={`${styles.summaryCard} ${styles.glassCard}`}>
          <span className={styles.summaryLabel}>Safe-to-Spend Today</span>
          <span className={`${styles.summaryValue} ${monthPace.safeToSpendDaily > 0 ? styles.safe : styles.danger}`}>
            {formatCurrency(monthPace.safeToSpendDaily, currency)}
          </span>
        </motion.div>
        <motion.div whileHover={{ scale: 1.02 }} className={`${styles.summaryCard} ${styles.glassCard}`}>
          <span className={styles.summaryLabel}>Over Budget</span>
          <span className={`${styles.summaryValue} ${overBudget.length > 0 ? styles.danger : styles.safe}`}>{overBudget.length} categories</span>
        </motion.div>
      </div>

      {/* Predictive Month-End Pace Banner */}
      {monthPace.hasBudgets && (
        <div className={`${styles.glassCard} ${styles.paceBanner}`}>
          <div className={styles.paceBannerLeft}>
            {monthPace.paceStatus === 'On Track' ? (
              <ShieldCheck size={18} color="var(--accent-green-strong)" />
            ) : (
              <Activity size={18} color={monthPace.paceStatus === 'Projected Overrun' ? '#ef4444' : '#f59e0b'} />
            )}
            <div>
              <strong>Month-End Pace Forecast:</strong>{' '}
              Projected total spend is <strong>{formatCurrency(monthPace.projectedMonthSpend, currency)}</strong>{' '}
              ({monthPace.remainingDaysInMonth} day{monthPace.remainingDaysInMonth !== 1 ? 's' : ''} left in month).
              {monthPace.projectedOverrun > 0 && (
                <span className={styles.danger}> Projected budget overrun: {formatCurrency(monthPace.projectedOverrun, currency)}.</span>
              )}
            </div>
          </div>
          <span className={
            monthPace.paceStatus === 'Projected Overrun'
              ? styles.alertBadge
              : monthPace.paceStatus === 'Watch Pace'
                ? styles.warnBadge
                : styles.okBadge
          }>
            {monthPace.paceStatus}
          </span>
        </div>
      )}

      {/* Budget List */}
      {budgetUtilization.length === 0 ? (
        <div className={`${styles.glassCard} ${styles.emptyState}`}>
          <div className={styles.emptyIcon}>📊</div>
          <h3>No budgets set</h3>
          <p>Start tracking your spending by creating a budget for a category.</p>
          <button className={styles.primaryBtn} onClick={() => setIsModalOpen(true)}>
            <Plus size={16} /> Create First Budget
          </button>
        </div>
      ) : (
        <div className={styles.budgetList}>
          {budgetUtilization.map(({ budget, spent, percentage, rawPercentage }) => {
            const bPace = computeBudgetPace(budget, spent);
            return (
              <motion.div
                key={budget.id}
                whileHover={{ scale: 1.01 }}
                className={`${styles.budgetCard} ${styles.glassCard}`}
              >
                <div className={styles.budgetTop}>
                  <div className={styles.budgetInfo}>
                    <span
                      className={styles.catDot}
                      style={{ backgroundColor: CATEGORY_COLORS[budget.category] ?? '#64748b' }}
                    />
                    <h3 className={styles.catName}>{budget.category}</h3>
                    {rawPercentage >= 100 && <span className={styles.alertBadge}>Over Budget</span>}
                    {rawPercentage >= 80 && rawPercentage < 100 && <span className={styles.warnBadge}>Near Limit</span>}
                    <span className={
                      bPace.paceStatus === 'Projected Overrun'
                        ? styles.alertBadge
                        : bPace.paceStatus === 'Watch Pace'
                          ? styles.warnBadge
                          : styles.okBadge
                    }>
                      {bPace.paceStatus}
                    </span>
                  </div>
                  <div className={styles.budgetActions}>
                    <button className={styles.iconBtn} onClick={() => { setEditBudget(budget); setIsModalOpen(true); }} aria-label="Edit budget">
                      <Pencil size={15} />
                    </button>
                    <button className={`${styles.iconBtn} ${styles.deleteBtn}`} onClick={() => setDeleteId(budget.id)} aria-label="Delete budget">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>

                <div className={styles.progressRow}>
                  <div className={styles.progressTrack}>
                    <motion.div
                      className={styles.progressFill}
                      initial={{ width: 0 }}
                      animate={{ width: `${Math.min(percentage, 100)}%` }}
                      transition={{ duration: 0.8, ease: 'easeOut' }}
                      style={{ backgroundColor: getBarColor(rawPercentage) }}
                    />
                  </div>
                  <span className={styles.pct} style={{ color: getBarColor(rawPercentage) }}>{rawPercentage}%</span>
                </div>

                <div className={styles.budgetAmounts}>
                  <span className={styles.spent}>
                    {formatCurrency(spent, currency)} spent ·{' '}
                    <span className={styles.limit}>
                      {formatCurrency(bPace.dailyAllowance, currency)}/day safe · Est. {formatCurrency(bPace.projectedSpend, currency)}
                    </span>
                  </span>
                  <span className={styles.limit}>of {formatCurrency(budget.limit, currency)}</span>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default Budgets;
