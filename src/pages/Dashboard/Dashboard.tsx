import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  CreditCard, Bell, ArrowUpRight, ArrowDownRight, Wallet, Plus, X,
  TrendingUp, Sparkles, ShieldCheck, Activity,
} from 'lucide-react';
import styles from './Dashboard.module.css';
import { useFinance } from '../../context/FinanceContext';
import { useAuth } from '../../context/AuthContext';
import { formatCurrency, getCurrencySymbol } from '../../utils/formatters';
import { computeMonthPace } from '../../utils/calculations';
import TransactionModal from '../../components/TransactionModal/TransactionModal';
import AIQuickAdd from '../../components/AIQuickAdd/AIQuickAdd';

const HOVER_TRANSITION = { type: 'tween' as const, duration: 0.15, ease: 'easeOut' as const };

const CATEGORY_ICON_BG: Record<string, string> = {
  Food: 'var(--accent-green)', Transport: 'var(--accent-blue)',
  Entertainment: 'var(--accent-pink)', Shopping: 'var(--accent-orange)',
  Groceries: 'var(--accent-green)', Health: 'var(--accent-pink)',
  Bills: 'var(--accent-blue)', Rent: 'var(--accent-purple)',
  Salary: 'var(--accent-green)', Freelancing: 'var(--accent-blue)',
  Other: 'var(--accent-purple)',
};
const CATEGORY_ICON_FG: Record<string, string> = {
  Food: 'var(--accent-green-strong)', Transport: 'var(--accent-blue-strong)',
  Entertainment: 'var(--accent-pink-strong)', Shopping: 'var(--text-secondary)',
  Groceries: 'var(--accent-green-strong)', Health: 'var(--accent-pink-strong)',
  Bills: 'var(--accent-blue-strong)', Rent: 'var(--accent-purple-strong)',
  Salary: 'var(--accent-green-strong)', Freelancing: 'var(--accent-blue-strong)',
  Other: 'var(--accent-purple-strong)',
};
const categoryBg = (cat: string) => CATEGORY_ICON_BG[cat] ?? 'var(--accent-purple)';
const categoryFg = (cat: string) => CATEGORY_ICON_FG[cat] ?? 'var(--accent-purple-strong)';

const isSameLocalDay = (a: Date, b: Date) =>
  a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const CircularProgress: React.FC<{ value: number; total: number; color: string; size?: number }> = ({ value, total, color, size = 120 }) => {
  const radius = (size - 20) / 2;
  const circumference = radius * 2 * Math.PI;
  const safeTotal = total <= 0 ? 1 : total;
  const percentage = Math.min(Math.max(value / safeTotal, 0), 1);
  const strokeDashoffset = circumference - percentage * circumference;

  return (
    <div className={styles.progressRingWrapper} style={{ width: size, height: size }}>
      <svg width={size} height={size} className={styles.progressRing}>
        <circle stroke="var(--border-color)" strokeWidth="10" fill="transparent" r={radius} cx={size / 2} cy={size / 2} />
        <circle
          stroke={color} strokeWidth="10" fill="transparent" r={radius} cx={size / 2} cy={size / 2}
          strokeDasharray={circumference} strokeDashoffset={strokeDashoffset}
          strokeLinecap="round" style={{ transition: 'stroke-dashoffset 1s ease-in-out' }}
        />
      </svg>
    </div>
  );
};

// ─── Empty State for New Users ─────────────────────────────────────────────────
const EmptyDashboard: React.FC<{ onAdd: () => void; name: string; currency: string }> = ({ onAdd, name, currency }) => {
  const sym = getCurrencySymbol(currency);
  return (
    <div className={styles.emptyState}>
      <motion.div
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
        className={styles.emptyCard}
      >
        <div className={styles.emptyGlow} />
        <div className={styles.emptyIcon}>
          <Sparkles size={48} color="var(--accent-purple-strong)" />
        </div>
        <h2 className={styles.emptyTitle}>Welcome, {name}! 👋</h2>
        <p className={styles.emptySubtitle}>
          Your financial dashboard is ready. Add your first transaction manually or with AI Quick Add above.
        </p>
        <div className={styles.emptyStats}>
          <div className={styles.emptyStat}>
            <span className={styles.emptyStatValue}>{sym}0</span>
            <span className={styles.emptyStatLabel}>Balance</span>
          </div>
          <div className={styles.emptyStat}>
            <span className={styles.emptyStatValue}>{sym}0</span>
            <span className={styles.emptyStatLabel}>Income</span>
          </div>
          <div className={styles.emptyStat}>
            <span className={styles.emptyStatValue}>{sym}0</span>
            <span className={styles.emptyStatLabel}>Expense</span>
          </div>
        </div>
        <motion.button
          className={styles.emptyBtn}
          onClick={onAdd}
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
        >
          <Plus size={20} /> Add Your First Transaction
        </motion.button>
        <p className={styles.emptyHint}>
          Or head to <strong>Transactions</strong>, <strong>Budgets</strong>, or <strong>Goals &amp; Bills</strong> to explore the app.
        </p>
      </motion.div>
    </div>
  );
};

const Dashboard: React.FC = () => {
  const { state } = useFinance();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const transactions = useMemo(() => state.transactions ?? [], [state.transactions]);
  const budgets = useMemo(() => state.budgets ?? [], [state.budgets]);
  const currency = state.settings.currency;
  const hasData = transactions.length > 0;

  useEffect(() => {
    if (!isNotifOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) setIsNotifOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setIsNotifOpen(false); };
    document.addEventListener('mousedown', handleClick);
    document.addEventListener('keydown', handleKey);
    return () => { document.removeEventListener('mousedown', handleClick); document.removeEventListener('keydown', handleKey); };
  }, [isNotifOpen]);

  const stats = useMemo(() => {
    let totalIncome = 0, totalExpense = 0, todayExpense = 0, monthExpense = 0;
    const today = new Date();
    const currentMonth = today.getMonth();
    const currentYear = today.getFullYear();
    transactions.forEach(t => {
      if (t.type === 'income') { totalIncome += t.amount; return; }
      totalExpense += t.amount;
      const tDate = new Date(t.date);
      if (isSameLocalDay(tDate, today)) todayExpense += t.amount;
      if (tDate.getMonth() === currentMonth && tDate.getFullYear() === currentYear) monthExpense += t.amount;
    });
    return { totalIncome, totalExpense, todayExpense, monthExpense };
  }, [transactions]);

  const pace = useMemo(() => computeMonthPace(budgets, transactions), [budgets, transactions]);

  const leftOver = stats.totalIncome - stats.totalExpense;
  const totalBudget = pace.totalMonthlyBudget;
  const dailyBudget = pace.hasBudgets ? pace.safeToSpendDaily : 2000;

  const recentExpenses = useMemo(() =>
    transactions.filter(t => t.type === 'expense').slice().sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [transactions]
  );
  const recentExpense = recentExpenses[0];

  const notifications = useMemo(() => {
    const items: { id: string; text: string }[] = [];
    if (totalBudget > 0 && stats.monthExpense / totalBudget >= 0.8) {
      const pct = Math.round((stats.monthExpense / totalBudget) * 100);
      items.push({ id: 'budget-warning', text: `You've used ${pct}% of your monthly budget.` });
    }
    if (pace.hasBudgets && pace.projectedOverrun > 0) {
      items.push({
        id: 'pace-warning',
        text: `At your current pace, budgeted spending may exceed limits by ${formatCurrency(pace.projectedOverrun, currency)}.`,
      });
    }
    if (recentExpense) {
      items.push({ id: `recent-${recentExpense.id}`, text: `You spent ${formatCurrency(recentExpense.amount, currency)} on ${recentExpense.category}.` });
    }
    if (transactions.length === 0) {
      items.push({ id: 'empty', text: 'No transactions yet — add your first one to get started.' });
    }
    return items;
  }, [totalBudget, stats.monthExpense, pace.hasBudgets, pace.projectedOverrun, recentExpense, transactions.length, currency]);

  const openModal = useCallback(() => setIsModalOpen(true), []);
  const closeModal = useCallback(() => setIsModalOpen(false), []);
  const goToTrends = useCallback(() => navigate('/analytics'), [navigate]);
  const goToTransactions = useCallback(() => navigate('/transactions'), [navigate]);
  const goToBudgets = useCallback(() => navigate('/budgets'), [navigate]);
  const toggleNotifications = useCallback(() => setIsNotifOpen(open => !open), []);

  const firstName = (user?.name ?? 'there').split(' ')[0];

  const paceBadgeClass =
    pace.paceStatus === 'Projected Overrun'
      ? styles.paceDanger
      : pace.paceStatus === 'Watch Pace'
        ? styles.paceWarn
        : styles.paceGood;

  return (
    <div className={styles.dashboard}>
      <TransactionModal isOpen={isModalOpen} onClose={closeModal} />

      {/* Header Section */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={HOVER_TRANSITION}
        className={styles.welcomeSection}
      >
        <h1 className={styles.title}>Hi, {firstName} 👋</h1>
        <div style={{ display: 'flex', gap: '16px' }}>
          <button className={styles.primaryBtn} onClick={openModal}>
            <Plus size={20} /> Add Transaction
          </button>

          <div className={styles.notifWrapper} ref={notifRef}>
            <button
              className={styles.notificationBtn}
              onClick={toggleNotifications}
              aria-haspopup="true"
              aria-expanded={isNotifOpen}
              aria-label={`Notifications${notifications.length ? `, ${notifications.length} new` : ''}`}
            >
              <Bell size={24} />
              {notifications.length > 0 && <span className={styles.dot} />}
            </button>

            {isNotifOpen && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={HOVER_TRANSITION}
                className={styles.notifDropdown}
                role="menu"
              >
                <div className={styles.notifHeader}>
                  <h4>Notifications</h4>
                  <button className={styles.notifClose} onClick={() => setIsNotifOpen(false)} aria-label="Close notifications">
                    <X size={16} />
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <div className={styles.notifEmpty}>You're all caught up.</div>
                ) : (
                  notifications.map(n => (
                    <div className={styles.notifItem} key={n.id}>
                      <div className={styles.iconCircle}>
                        <ArrowUpRight size={14} color="var(--accent-pink-strong)" />
                      </div>
                      <span>{n.text}</span>
                    </div>
                  ))
                )}
              </motion.div>
            )}
          </div>
        </div>
      </motion.div>

      {/* AI Quick Add Bar */}
      <AIQuickAdd />

      {/* Empty state for new users */}
      {!hasData ? (
        <EmptyDashboard onAdd={openModal} name={firstName} currency={currency} />
      ) : (
        <div className={styles.grid}>
          {/* Left Column */}
          <div className={styles.leftCol}>
            <motion.div
              whileHover={{ scale: 1.01 }}
              transition={HOVER_TRANSITION}
              className={`${styles.card} ${styles.glassCard} ${styles.mainProgressCard}`}
            >
              <div className={styles.progressHeader}>
                <span className={styles.badge}>Payments</span>
                <span className={styles.badgeActive}>Spent</span>
              </div>

              <div className={styles.progressCenter}>
                <CircularProgress
                  value={stats.monthExpense}
                  total={totalBudget || stats.totalIncome || 50000}
                  color="var(--accent-purple-strong)"
                  size={180}
                />
                <div className={styles.progressInfo}>
                  <span className={styles.progressLabel}>Spent This Month</span>
                  <span className={styles.progressAmount}>{formatCurrency(stats.monthExpense, currency)}</span>
                  <span className={styles.progressTotal}>
                    of {formatCurrency(totalBudget || stats.totalIncome || 50000, currency)}
                  </span>
                </div>
              </div>

              {recentExpense && (
                <div className={styles.alertPill}>
                  <div className={styles.iconCircle}>
                    <ArrowUpRight size={16} color="var(--accent-pink-strong)" />
                  </div>
                  <p>You spent {formatCurrency(recentExpense.amount, currency)} on {recentExpense.category}</p>
                </div>
              )}

              <button className={styles.actionBtn} onClick={goToTrends}>
                <TrendingUp size={16} style={{ marginRight: 6, verticalAlign: -3 }} />
                Go to trends
              </button>
            </motion.div>

            <div className={styles.sectionHeader}>
              <h2>Recent Expenses</h2>
              {recentExpenses.length > 0 && (
                <button className={styles.textBtn} onClick={goToTransactions}>See all</button>
              )}
            </div>
            <div className={`${styles.card} ${styles.glassCard} ${styles.dueList}`}>
              {recentExpenses.slice(0, 3).map(exp => (
                <div
                  className={styles.dueItem} key={exp.id}
                  onClick={goToTransactions} role="button" tabIndex={0}
                  onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') goToTransactions(); }}
                >
                  <div className={styles.dueIcon} style={{ backgroundColor: categoryBg(exp.category) }}>
                    <Wallet size={20} color={categoryFg(exp.category)} />
                  </div>
                  <div className={styles.dueDetails}>
                    <h4>{exp.category}</h4>
                    <p>{new Date(exp.date).toLocaleDateString('en-IN')}</p>
                  </div>
                  <div className={styles.dueAmount}>{formatCurrency(exp.amount, currency)}</div>
                </div>
              ))}
              {recentExpenses.length === 0 && (
                <p style={{ color: 'var(--text-secondary)', fontSize: 13, textAlign: 'center' }}>No expenses yet</p>
              )}
            </div>
          </div>

          {/* Center Column */}
          <div className={styles.centerCol}>
            {/* Safe-to-Spend & Burn Rate Forecast Card */}
            <motion.div
              whileHover={{ scale: 1.01 }}
              transition={HOVER_TRANSITION}
              className={`${styles.card} ${styles.glassCard} ${styles.paceCard}`}
            >
              <div className={styles.paceTop}>
                <div className={styles.paceTitleRow}>
                  <ShieldCheck size={17} color="var(--accent-purple-strong)" />
                  <span>Safe-to-Spend Today</span>
                </div>
                <span className={`${styles.paceBadge} ${paceBadgeClass}`}>{pace.paceStatus}</span>
              </div>

              {pace.hasBudgets ? (
                <>
                  <div className={styles.paceAmount}>
                    {formatCurrency(pace.safeToSpendDaily, currency)}
                    <span className={styles.paceUnit}> / day</span>
                  </div>
                  <p className={styles.paceMeta}>
                    {formatCurrency(Math.max(0, pace.remainingMonthlyBudget), currency)} left across {pace.remainingDaysInMonth} remaining day{pace.remainingDaysInMonth !== 1 ? 's' : ''}
                  </p>
                  <div className={styles.forecastBox}>
                    <Activity size={15} color="var(--accent-blue-strong)" />
                    <span>
                      Month-End Pace Forecast: <strong>{formatCurrency(pace.projectedMonthSpend, currency)}</strong>
                      {pace.projectedOverrun > 0 && (
                        <> ({formatCurrency(pace.projectedOverrun, currency)} projected overrun)</>
                      )}
                    </span>
                  </div>
                </>
              ) : (
                <div className={styles.noBudgetPace}>
                  <p>Set monthly category budgets to unlock daily safe-to-spend &amp; month-end pace alerts.</p>
                  <button className={styles.inlineLinkBtn} onClick={goToBudgets}>Create Budget →</button>
                </div>
              )}
            </motion.div>

            <motion.div
              whileHover={{ scale: 1.01 }}
              transition={HOVER_TRANSITION}
              className={`${styles.card} ${styles.glassCard} ${styles.recurringPill}`}
              style={{ backgroundColor: 'var(--accent-purple)' }}
            >
              <p>You have {transactions.length} transaction{transactions.length !== 1 ? 's' : ''} recorded.</p>
              <div className={styles.pillIcon}><CreditCard size={18} /></div>
            </motion.div>

            <div className={styles.miniStatsRow}>
              <motion.div whileHover={{ scale: 1.03 }} transition={HOVER_TRANSITION} className={`${styles.card} ${styles.glassCard} ${styles.miniStat}`}>
                <CircularProgress value={stats.todayExpense} total={dailyBudget} color="var(--accent-green-strong)" size={60} />
                <div className={styles.statInfo}>
                  <span className={styles.statLabel}>Today</span>
                  <span className={styles.statAmount}>{formatCurrency(stats.todayExpense, currency)}</span>
                </div>
              </motion.div>
              <motion.div whileHover={{ scale: 1.03 }} transition={HOVER_TRANSITION} className={`${styles.card} ${styles.glassCard} ${styles.miniStat}`}>
                <CircularProgress value={stats.monthExpense} total={totalBudget || stats.totalIncome || 50000} color="var(--accent-blue-strong)" size={60} />
                <div className={styles.statInfo}>
                  <span className={styles.statLabel}>Month</span>
                  <span className={styles.statAmount}>{formatCurrency(stats.monthExpense, currency)}</span>
                </div>
              </motion.div>
            </div>

            <div className={styles.sectionHeader}><h2>Quick Summary</h2></div>
            <div className={styles.cardsRow}>
              <motion.div
                whileHover={{ scale: 1.02 }}
                transition={HOVER_TRANSITION}
                className={`${styles.card} ${styles.creditCard}`}
                style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
              >
                <div className={styles.ccTop}>
                  <h3 style={{ color: '#fff' }}>Balance</h3>
                  <TrendingUp size={20} color="rgba(255,255,255,0.7)" />
                </div>
                <div style={{ fontSize: 26, fontWeight: 800, color: '#fff', margin: '12px 0' }}>
                  {formatCurrency(leftOver, currency)}
                </div>
                <div className={styles.ccBottom}>
                  <div>
                    <span style={{ color: 'rgba(255,255,255,0.65)', fontSize: 11 }}>Income</span>
                    <p style={{ color: '#fff', fontWeight: 700 }}>{formatCurrency(stats.totalIncome, currency)}</p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <span style={{ color: 'rgba(255,255,255,0.65)', fontSize: 11 }}>Expense</span>
                    <p style={{ color: '#fff', fontWeight: 700 }}>{formatCurrency(stats.totalExpense, currency)}</p>
                  </div>
                </div>
              </motion.div>
            </div>
          </div>

          {/* Right Column */}
          <div className={styles.rightCol}>
            <motion.div
              whileHover={{ scale: 1.01 }}
              transition={HOVER_TRANSITION}
              className={`${styles.card} ${styles.glassCard} ${styles.budgetingCard}`}
              style={{ background: 'linear-gradient(145deg, var(--accent-green), var(--accent-blue))' }}
            >
              <div className={styles.budgetHero}>
                <div className={styles.moneyBagIcon}>💰</div>
                <h2>Budgeting is as Simple as What's Left Over.</h2>
              </div>

              <div className={styles.budgetList}>
                <div className={styles.budgetItem}>
                  <div className={styles.bIcon}><ArrowDownRight size={18} /></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span>Your Income</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(stats.totalIncome, currency)}</span>
                  </div>
                </div>
                <div className={styles.budgetItem}>
                  <div className={styles.bIcon}><ArrowUpRight size={18} /></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span>Your Expense</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(stats.totalExpense, currency)}</span>
                  </div>
                </div>
                <div className={styles.divider} />
                <div className={styles.budgetItem}>
                  <div className={styles.bIcon}><Wallet size={18} /></div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%' }}>
                    <span>Left for savings</span>
                    <span style={{ fontWeight: 700, color: leftOver < 0 ? 'var(--accent-pink-strong)' : 'inherit' }}>
                      {formatCurrency(leftOver, currency)}
                    </span>
                  </div>
                </div>
              </div>

              <button className={styles.darkActionBtn} onClick={openModal}>Add New Record</button>
            </motion.div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;