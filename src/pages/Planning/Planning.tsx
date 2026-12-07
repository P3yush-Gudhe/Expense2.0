import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Plus, Repeat, Target, CheckCircle2, Pause, Play, Pencil, Trash2,
  X, Sliders, CalendarClock, ArrowRight, Sparkles,
} from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../../components/Toast/Toast';
import ConfirmDialog from '../../components/ConfirmDialog/ConfirmDialog';
import { formatCurrency, formatShortDate, getCurrencySymbol } from '../../utils/formatters';
import type {
  Category,
  PaymentMethod,
  RecurringFrequency,
  RecurringTransaction,
  SavingsGoal,
  TransactionType,
} from '../../types';
import styles from './Planning.module.css';

const RECURRING_CATEGORIES: Category[] = [
  'Rent', 'Bills', 'Entertainment', 'Health', 'Education', 'Food',
  'Groceries', 'Transport', 'Shopping', 'Personal', 'Salary', 'Freelancing', 'Investments', 'Other',
];
const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'Net Banking', 'Credit Card', 'Debit Card', 'Cash', 'Wallet', 'Other'];
const FREQUENCIES: { value: RecurringFrequency; label: string }[] = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
];

function advanceDueDate(iso: string, frequency: RecurringFrequency): string {
  const base = new Date(iso);
  const next = Number.isNaN(base.getTime()) ? new Date() : new Date(base);
  const now = new Date();
  // Ensure next due date advances into the future if it was overdue
  const target = next < now ? now : next;
  const d = new Date(target);
  switch (frequency) {
    case 'daily':
      d.setDate(d.getDate() + 1);
      break;
    case 'weekly':
      d.setDate(d.getDate() + 7);
      break;
    case 'monthly':
      d.setMonth(d.getMonth() + 1);
      break;
    case 'yearly':
      d.setFullYear(d.getFullYear() + 1);
      break;
  }
  return d.toISOString();
}

function monthlyEquivalent(amount: number, frequency: RecurringFrequency): number {
  switch (frequency) {
    case 'daily': return amount * 30;
    case 'weekly': return amount * 4.33;
    case 'monthly': return amount;
    case 'yearly': return amount / 12;
  }
}

const GoalRing: React.FC<{ percent: number; size?: number }> = ({ percent, size = 68 }) => {
  const radius = (size - 10) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percent));
  const offset = circumference - (clamped / 100) * circumference;

  return (
    <div className={styles.ringWrap} style={{ width: size, height: size }}>
      <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
        <circle stroke="var(--border-color)" strokeWidth="6" fill="transparent" r={radius} cx={size / 2} cy={size / 2} />
        <circle
          stroke={clamped >= 100 ? 'var(--accent-green-strong)' : 'var(--accent-purple-strong)'}
          strokeWidth="6"
          fill="transparent"
          r={radius}
          cx={size / 2}
          cy={size / 2}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: 'stroke-dashoffset 0.6s ease' }}
        />
      </svg>
      <span className={styles.ringLabel}>{Math.round(clamped)}%</span>
    </div>
  );
};

// ─── Recurring Modal ──────────────────────────────────────────────────────────
interface RecurringModalProps {
  isOpen: boolean;
  onClose: () => void;
  editing?: RecurringTransaction;
  currencySymbol: string;
}

const RecurringModal: React.FC<RecurringModalProps> = ({ isOpen, onClose, editing, currencySymbol }) => {
  const { addRecurring, updateRecurring } = useFinance();
  const { showToast } = useToast();

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>('Bills');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      setType(editing.type);
      setAmount(String(editing.amount));
      setCategory(editing.category);
      setPaymentMethod(editing.paymentMethod);
      setFrequency(editing.frequency);
      setNextDueDate(editing.nextDueDate.slice(0, 10));
      setNote(editing.note ?? '');
    } else {
      setType('expense');
      setAmount('');
      setCategory('Bills');
      setPaymentMethod('UPI');
      setFrequency('monthly');
      setNextDueDate(new Date().toISOString().slice(0, 10));
      setNote('');
    }
    setError('');
  }, [editing, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      setError('Enter a valid positive amount.');
      return;
    }
    if (!nextDueDate) {
      setError('Select a due date.');
      return;
    }

    const item: RecurringTransaction = {
      id: editing?.id ?? uuidv4(),
      type,
      amount: num,
      category,
      paymentMethod,
      frequency,
      startDate: editing?.startDate ?? new Date(nextDueDate).toISOString(),
      nextDueDate: new Date(nextDueDate).toISOString(),
      note: note.trim() || undefined,
      isActive: editing?.isActive ?? true,
    };

    try {
      if (editing) {
        await updateRecurring(item);
        showToast('Recurring bill updated', 'success');
      } else {
        await addRecurring(item);
        showToast('Recurring bill added', 'success');
      }
      onClose();
    } catch (err) {
      showToast((err as Error).message || 'Failed to save recurring bill', 'error');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className={styles.overlay} onClick={onClose}>
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3>{editing ? 'Edit Recurring Bill' : 'Add Recurring Bill'}</h3>
              <button className={styles.closeBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.row2}>
                <div className={styles.inputGroup}>
                  <label>Type</label>
                  <select value={type} onChange={(e) => setType(e.target.value as TransactionType)}>
                    <option value="expense">Expense / Bill</option>
                    <option value="income">Recurring Income</option>
                  </select>
                </div>
                <div className={styles.inputGroup}>
                  <label>Amount ({currencySymbol})</label>
                  <input type="number" min="1" step="0.01" value={amount} onChange={(e) => { setAmount(e.target.value); setError(''); }} placeholder="1200" autoFocus />
                </div>
              </div>

              <div className={styles.row2}>
                <div className={styles.inputGroup}>
                  <label>Category</label>
                  <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
                    {RECURRING_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div className={styles.inputGroup}>
                  <label>Frequency</label>
                  <select value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}>
                    {FREQUENCIES.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
                  </select>
                </div>
              </div>

              <div className={styles.row2}>
                <div className={styles.inputGroup}>
                  <label>Method</label>
                  <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}>
                    {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                </div>
                <div className={styles.inputGroup}>
                  <label>Next Due Date</label>
                  <input type="date" value={nextDueDate} onChange={(e) => setNextDueDate(e.target.value)} />
                </div>
              </div>

              <div className={styles.inputGroup}>
                <label>Name / Note</label>
                <input type="text" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Netflix, Fiber Internet, Rent" />
              </div>

              {error && <span className={styles.error}>{error}</span>}

              <button type="submit" className={styles.submitBtn}>
                {editing ? 'Update Recurring Item' : 'Save Recurring Item'}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

// ─── Goal Modal ───────────────────────────────────────────────────────────────
interface GoalModalProps {
  isOpen: boolean;
  onClose: () => void;
  editing?: SavingsGoal;
  currencySymbol: string;
}

const GoalModal: React.FC<GoalModalProps> = ({ isOpen, onClose, editing, currencySymbol }) => {
  const { addGoal, updateGoal } = useFinance();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [currentAmount, setCurrentAmount] = useState('');
  const [targetDate, setTargetDate] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editing) {
      setName(editing.name);
      setTargetAmount(String(editing.targetAmount));
      setCurrentAmount(String(editing.currentAmount));
      setTargetDate(editing.targetDate.slice(0, 10));
    } else {
      const sixMonths = new Date();
      sixMonths.setMonth(sixMonths.getMonth() + 6);
      setName('');
      setTargetAmount('');
      setCurrentAmount('0');
      setTargetDate(sixMonths.toISOString().slice(0, 10));
    }
    setError('');
  }, [editing, isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(targetAmount);
    const current = Number(currentAmount || 0);
    if (!name.trim()) { setError('Goal name is required.'); return; }
    if (!Number.isFinite(target) || target <= 0) { setError('Target amount must be positive.'); return; }
    if (!Number.isFinite(current) || current < 0) { setError('Saved amount cannot be negative.'); return; }
    if (!targetDate) { setError('Select a target date.'); return; }

    const goal: SavingsGoal = {
      id: editing?.id ?? uuidv4(),
      name: name.trim(),
      targetAmount: target,
      currentAmount: current,
      targetDate: new Date(targetDate).toISOString(),
      createdAt: editing?.createdAt ?? new Date().toISOString(),
    };

    try {
      if (editing) {
        await updateGoal(goal);
        showToast('Savings goal updated', 'success');
      } else {
        await addGoal(goal);
        showToast('Savings goal created', 'success');
      }
      onClose();
    } catch (err) {
      showToast((err as Error).message || 'Failed to save goal', 'error');
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className={styles.overlay} onClick={onClose}>
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.modalHeader}>
              <h3>{editing ? 'Edit Savings Goal' : 'New Savings Goal'}</h3>
              <button className={styles.closeBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
            </div>
            <form onSubmit={handleSubmit} className={styles.form}>
              <div className={styles.inputGroup}>
                <label>Goal Name</label>
                <input type="text" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="e.g. Emergency Fund, MacBook, Vacation" autoFocus />
              </div>
              <div className={styles.row2}>
                <div className={styles.inputGroup}>
                  <label>Target ({currencySymbol})</label>
                  <input type="number" min="1" step="100" value={targetAmount} onChange={(e) => setTargetAmount(e.target.value)} placeholder="100000" />
                </div>
                <div className={styles.inputGroup}>
                  <label>Saved So Far ({currencySymbol})</label>
                  <input type="number" min="0" step="100" value={currentAmount} onChange={(e) => setCurrentAmount(e.target.value)} placeholder="0" />
                </div>
              </div>
              <div className={styles.inputGroup}>
                <label>Target Date</label>
                <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
              </div>

              {error && <span className={styles.error}>{error}</span>}

              <button type="submit" className={styles.submitBtn}>
                {editing ? 'Update Goal' : 'Create Goal'}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

// ─── Main Page ────────────────────────────────────────────────────────────────
const Planning: React.FC = () => {
  const {
    state,
    monthlyData,
    addTransaction,
    updateRecurring,
    deleteRecurring,
    updateGoal,
    deleteGoal,
  } = useFinance();
  const { showToast } = useToast();

  const currency = state.settings.currency;
  const currencySymbol = getCurrencySymbol(currency);

  const [recurringModalOpen, setRecurringModalOpen] = useState(false);
  const [editingRecurring, setEditingRecurring] = useState<RecurringTransaction | undefined>();
  const [deleteRecurringId, setDeleteRecurringId] = useState<string | null>(null);

  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal | undefined>();
  const [deleteGoalId, setDeleteGoalId] = useState<string | null>(null);
  const [contributeGoalId, setContributeGoalId] = useState<string | null>(null);
  const [contributeAmount, setContributeAmount] = useState('1000');

  // What-If Simulator state (0% to 40%)
  const [discretionaryCutPct, setDiscretionaryCutPct] = useState(15);

  const recurringList = state.recurringTransactions;
  const goalsList = state.savingsGoals;

  // Recurring summary stats
  const recurringStats = useMemo(() => {
    const activeExpenses = recurringList.filter((r) => r.isActive && r.type === 'expense');
    const monthlyCommitment = activeExpenses.reduce(
      (sum, r) => sum + monthlyEquivalent(r.amount, r.frequency),
      0
    );
    const soonCutoff = new Date();
    soonCutoff.setDate(soonCutoff.getDate() + 3);
    const dueSoonCount = recurringList.filter(
      (r) => r.isActive && new Date(r.nextDueDate) <= soonCutoff
    ).length;
    return {
      monthlyCommitment,
      activeCount: recurringList.filter((r) => r.isActive).length,
      dueSoonCount,
    };
  }, [recurringList]);

  // Baseline monthly savings & discretionary spend for What-If Simulator
  const simulatorStats = useMemo(() => {
    const activeMonths = monthlyData.filter((m) => m.income > 0 || m.expense > 0);
    const divisor = Math.max(1, activeMonths.length);
    const avgIncome = activeMonths.reduce((s, m) => s + m.income, 0) / divisor;
    const avgExpense = activeMonths.reduce((s, m) => s + m.expense, 0) / divisor;
    const baselineMonthlySavings = Math.max(0, avgIncome - avgExpense);

    // Discretionary expenses = non-Rent, non-Bills expenses across active period
    const discretionaryTotal = state.transactions
      .filter((t) => t.type === 'expense' && t.category !== 'Rent' && t.category !== 'Bills')
      .reduce((s, t) => s + t.amount, 0);
    const monthlyDiscretionary = discretionaryTotal / Math.max(1, Math.min(6, divisor));

    const extraMonthlySavings = monthlyDiscretionary * (discretionaryCutPct / 100);
    const simulatedMonthlySavings = baselineMonthlySavings + extraMonthlySavings;

    return {
      baselineMonthlySavings,
      monthlyDiscretionary,
      extraMonthlySavings,
      simulatedMonthlySavings,
    };
  }, [monthlyData, state.transactions, discretionaryCutPct]);

  const handleLogRecurringNow = async (item: RecurringTransaction) => {
    const now = new Date().toISOString();
    try {
      await addTransaction({
        id: uuidv4(),
        type: item.type,
        amount: item.amount,
        category: item.category,
        date: now,
        paymentMethod: item.paymentMethod,
        note: item.note ? `${item.note} (Recurring)` : `${item.category} (Recurring)`,
        isRecurring: true,
        recurringId: item.id,
        createdAt: now,
        updatedAt: now,
      });
      await updateRecurring({
        ...item,
        nextDueDate: advanceDueDate(item.nextDueDate, item.frequency),
      });
      showToast(`Logged ${formatCurrency(item.amount, currency)} & advanced next due date`, 'success');
    } catch (err) {
      showToast((err as Error).message || 'Failed to log recurring payment', 'error');
    }
  };

  const handleToggleRecurringActive = async (item: RecurringTransaction) => {
    await updateRecurring({ ...item, isActive: !item.isActive });
    showToast(item.isActive ? 'Subscription paused' : 'Subscription resumed', 'info');
  };

  const handleContribute = async (goal: SavingsGoal) => {
    const amt = Number(contributeAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Enter a valid positive contribution amount', 'error');
      return;
    }
    const updated: SavingsGoal = {
      ...goal,
      currentAmount: goal.currentAmount + amt,
    };
    await updateGoal(updated);
    setContributeGoalId(null);
    showToast(`Added ${formatCurrency(amt, currency)} to ${goal.name}`, 'success');
  };

  return (
    <div className={styles.page}>
      <RecurringModal
        isOpen={recurringModalOpen}
        onClose={() => { setRecurringModalOpen(false); setEditingRecurring(undefined); }}
        editing={editingRecurring}
        currencySymbol={currencySymbol}
      />
      <GoalModal
        isOpen={goalModalOpen}
        onClose={() => { setGoalModalOpen(false); setEditingGoal(undefined); }}
        editing={editingGoal}
        currencySymbol={currencySymbol}
      />
      <ConfirmDialog
        isOpen={Boolean(deleteRecurringId)}
        title="Delete Recurring Item"
        message="Remove this recurring bill or subscription? Past logged transactions will remain untouched."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleteRecurringId) {
            await deleteRecurring(deleteRecurringId);
            showToast('Recurring item removed', 'success');
          }
          setDeleteRecurringId(null);
        }}
        onCancel={() => setDeleteRecurringId(null)}
        isDangerous
      />
      <ConfirmDialog
        isOpen={Boolean(deleteGoalId)}
        title="Delete Savings Goal"
        message="Remove this savings goal? Your transactions will remain untouched."
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleteGoalId) {
            await deleteGoal(deleteGoalId);
            showToast('Savings goal deleted', 'success');
          }
          setDeleteGoalId(null);
        }}
        onCancel={() => setDeleteGoalId(null)}
        isDangerous
      />

      {/* Header */}
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>Goals &amp; Bills</h1>
          <p className={styles.subtitle}>Track recurring subscriptions, log due bills in 1 click, and simulate savings goals</p>
        </div>
        <div className={styles.headerActions}>
          <button className={styles.secondaryBtn} onClick={() => { setEditingRecurring(undefined); setRecurringModalOpen(true); }}>
            <Repeat size={16} /> Add Bill
          </button>
          <button className={styles.primaryBtn} onClick={() => { setEditingGoal(undefined); setGoalModalOpen(true); }}>
            <Plus size={16} /> Add Goal
          </button>
        </div>
      </div>

      {/* Summary Strip */}
      <div className={styles.summaryGrid}>
        <div className={`${styles.glassCard} ${styles.summaryCard}`}>
          <span className={styles.summaryLabel}>Monthly Recurring Drain</span>
          <span className={styles.summaryValue}>{formatCurrency(recurringStats.monthlyCommitment, currency)}</span>
        </div>
        <div className={`${styles.glassCard} ${styles.summaryCard}`}>
          <span className={styles.summaryLabel}>Active Subscriptions</span>
          <span className={styles.summaryValue}>{recurringStats.activeCount}</span>
        </div>
        <div className={`${styles.glassCard} ${styles.summaryCard}`}>
          <span className={styles.summaryLabel}>Due Within 3 Days</span>
          <span className={`${styles.summaryValue} ${recurringStats.dueSoonCount > 0 ? styles.warnText : styles.okText}`}>
            {recurringStats.dueSoonCount}
          </span>
        </div>
        <div className={`${styles.glassCard} ${styles.summaryCard}`}>
          <span className={styles.summaryLabel}>Total Goal Progress</span>
          <span className={styles.summaryValue}>
            {formatCurrency(goalsList.reduce((s, g) => s + g.currentAmount, 0), currency)}
          </span>
        </div>
      </div>

      <div className={styles.twoCol}>
        {/* ─── Recurring Radar ───────────────────────────────────────────── */}
        <section className={`${styles.glassCard} ${styles.panel}`}>
          <div className={styles.panelHeader}>
            <div className={styles.panelTitle}>
              <CalendarClock size={18} color="var(--accent-purple-strong)" />
              <h2>Recurring Radar</h2>
            </div>
            <button className={styles.textLink} onClick={() => { setEditingRecurring(undefined); setRecurringModalOpen(true); }}>
              + New
            </button>
          </div>

          {recurringList.length === 0 ? (
            <div className={styles.emptyBox}>
              <p>No recurring bills or subscriptions tracked yet.</p>
              <button className={styles.secondaryBtn} onClick={() => setRecurringModalOpen(true)}>
                <Plus size={15} /> Add First Bill
              </button>
            </div>
          ) : (
            <div className={styles.list}>
              {recurringList.map((item) => {
                const dueDate = new Date(item.nextDueDate);
                const now = new Date();
                const diffDays = Math.ceil((dueDate.getTime() - now.getTime()) / 86400000);
                const isDueSoon = item.isActive && diffDays <= 3;

                return (
                  <div key={item.id} className={`${styles.itemCard} ${!item.isActive ? styles.paused : ''}`}>
                    <div className={styles.itemTop}>
                      <div>
                        <div className={styles.itemTitleRow}>
                          <h4>{item.note || item.category}</h4>
                          <span className={styles.freqPill}>{item.frequency}</span>
                          {!item.isActive && <span className={styles.pausedPill}>Paused</span>}
                          {isDueSoon && (
                            <span className={styles.duePill}>
                              {diffDays <= 0 ? 'Due now' : `Due in ${diffDays}d`}
                            </span>
                          )}
                        </div>
                        <p className={styles.itemMeta}>
                          {item.category} · {item.paymentMethod} · Next: {formatShortDate(item.nextDueDate)}
                        </p>
                      </div>
                      <div className={styles.itemRight}>
                        <span className={item.type === 'income' ? styles.okText : styles.amountText}>
                          {item.type === 'income' ? '+' : '-'}{formatCurrency(item.amount, currency)}
                        </span>
                      </div>
                    </div>

                    <div className={styles.itemActions}>
                      <button
                        className={styles.logNowBtn}
                        onClick={() => handleLogRecurringNow(item)}
                        disabled={!item.isActive}
                      >
                        <CheckCircle2 size={14} /> Log Payment Now
                      </button>
                      <div className={styles.iconGroup}>
                        <button
                          className={styles.iconBtn}
                          onClick={() => handleToggleRecurringActive(item)}
                          title={item.isActive ? 'Pause' : 'Resume'}
                          aria-label={item.isActive ? 'Pause' : 'Resume'}
                        >
                          {item.isActive ? <Pause size={14} /> : <Play size={14} />}
                        </button>
                        <button
                          className={styles.iconBtn}
                          onClick={() => { setEditingRecurring(item); setRecurringModalOpen(true); }}
                          aria-label="Edit recurring item"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          className={`${styles.iconBtn} ${styles.deleteIconBtn}`}
                          onClick={() => setDeleteRecurringId(item.id)}
                          aria-label="Delete recurring item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ─── Savings Goals & What-If Simulator ───────────────────────────── */}
        <section className={`${styles.glassCard} ${styles.panel}`}>
          <div className={styles.panelHeader}>
            <div className={styles.panelTitle}>
              <Target size={18} color="var(--accent-green-strong)" />
              <h2>Savings Goals &amp; What-If Simulator</h2>
            </div>
            <button className={styles.textLink} onClick={() => { setEditingGoal(undefined); setGoalModalOpen(true); }}>
              + New
            </button>
          </div>

          {/* Interactive What-If Simulator */}
          <div className={styles.simulatorCard}>
            <div className={styles.simHeader}>
              <div className={styles.simTitle}>
                <Sliders size={15} color="var(--accent-purple-strong)" />
                <span>What-If Discretionary Cut: <strong>{discretionaryCutPct}%</strong></span>
              </div>
              <span className={styles.simBoost}>
                +{formatCurrency(simulatorStats.extraMonthlySavings, currency)} / mo boost
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={5}
              value={discretionaryCutPct}
              onChange={(e) => setDiscretionaryCutPct(Number(e.target.value))}
              className={styles.slider}
              aria-label="Reduce monthly discretionary spending percentage"
            />
            <div className={styles.simFoot}>
              <span>Baseline savings: {formatCurrency(simulatorStats.baselineMonthlySavings, currency)}/mo</span>
              <span>Simulated: <strong>{formatCurrency(simulatorStats.simulatedMonthlySavings, currency)}/mo</strong></span>
            </div>
          </div>

          {goalsList.length === 0 ? (
            <div className={styles.emptyBox}>
              <p>Create a savings goal to simulate how spending changes accelerate your timeline.</p>
              <button className={styles.primaryBtn} onClick={() => setGoalModalOpen(true)}>
                <Plus size={15} /> Create First Goal
              </button>
            </div>
          ) : (
            <div className={styles.list}>
              {goalsList.map((goal) => {
                const pct = goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0;
                const remaining = Math.max(0, goal.targetAmount - goal.currentAmount);

                const baseMonths =
                  remaining === 0
                    ? 0
                    : simulatorStats.baselineMonthlySavings > 0
                      ? Math.ceil(remaining / simulatorStats.baselineMonthlySavings)
                      : null;
                const simMonths =
                  remaining === 0
                    ? 0
                    : simulatorStats.simulatedMonthlySavings > 0
                      ? Math.ceil(remaining / simulatorStats.simulatedMonthlySavings)
                      : null;
                const monthsSaved =
                  baseMonths !== null && simMonths !== null ? Math.max(0, baseMonths - simMonths) : 0;

                return (
                  <div key={goal.id} className={styles.goalCard}>
                    <div className={styles.goalTop}>
                      <GoalRing percent={pct} />
                      <div className={styles.goalInfo}>
                        <div className={styles.goalHeaderRow}>
                          <h4>{goal.name}</h4>
                          <div className={styles.iconGroup}>
                            <button className={styles.iconBtn} onClick={() => { setEditingGoal(goal); setGoalModalOpen(true); }} aria-label="Edit goal">
                              <Pencil size={14} />
                            </button>
                            <button className={`${styles.iconBtn} ${styles.deleteIconBtn}`} onClick={() => setDeleteGoalId(goal.id)} aria-label="Delete goal">
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>
                        <p className={styles.goalAmounts}>
                          <strong>{formatCurrency(goal.currentAmount, currency)}</strong> of {formatCurrency(goal.targetAmount, currency)}
                        </p>
                        <p className={styles.goalDate}>
                          Target: {formatShortDate(goal.targetDate)} · {remaining > 0 ? `${formatCurrency(remaining, currency)} to go` : 'Goal reached!'}
                        </p>
                      </div>
                    </div>

                    {/* Timeline Forecast */}
                    {remaining > 0 && (
                      <div className={styles.timelineRow}>
                        <Sparkles size={13} color="var(--accent-purple-strong)" />
                        <span>
                          {simMonths === null ? (
                            'Add income or increase the What-If slider to forecast completion time.'
                          ) : baseMonths === null ? (
                            <>With What-If savings: reachable in <strong>~{simMonths} mo</strong></>
                          ) : (
                            <>
                              Baseline: {baseMonths} mo <ArrowRight size={12} style={{ verticalAlign: -2 }} /> Simulated:{' '}
                              <strong>{simMonths} mo</strong>
                              {monthsSaved > 0 && <span className={styles.savedTag}> ({monthsSaved} mo faster)</span>}
                            </>
                          )}
                        </span>
                      </div>
                    )}

                    {/* Quick Contribute */}
                    {contributeGoalId === goal.id ? (
                      <div className={styles.contributeRow}>
                        <input
                          type="number"
                          min="1"
                          value={contributeAmount}
                          onChange={(e) => setContributeAmount(e.target.value)}
                          className={styles.contributeInput}
                        />
                        <button className={styles.logNowBtn} onClick={() => handleContribute(goal)}>Add</button>
                        <button className={styles.cancelTextBtn} onClick={() => setContributeGoalId(null)}>Cancel</button>
                      </div>
                    ) : (
                      <div className={styles.contributeQuickRow}>
                        <button
                          className={styles.quickAddBtn}
                          onClick={async () => {
                            await updateGoal({ ...goal, currentAmount: goal.currentAmount + 1000 });
                            showToast(`Added ${formatCurrency(1000, currency)} to ${goal.name}`, 'success');
                          }}
                        >
                          + {formatCurrency(1000, currency)}
                        </button>
                        <button
                          className={styles.customContribBtn}
                          onClick={() => { setContributeGoalId(goal.id); setContributeAmount('2500'); }}
                        >
                          Custom Contribution
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default Planning;
