import React, { useState } from 'react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from 'recharts';
import { useFinance } from '../../context/FinanceContext';
import { filterByDateRange } from '../../utils/calculations';
import { computeWeeklyData, computeCategoryStats } from '../../utils/calculations';
import { formatCurrency, formatCompactCurrency } from '../../utils/formatters';
import styles from './Analytics.module.css';

type DateFilter = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all';

const FILTERS: { label: string; value: DateFilter }[] = [
  { label: 'Today', value: 'today' },
  { label: 'Week', value: 'week' },
  { label: 'Month', value: 'month' },
  { label: 'Quarter', value: 'quarter' },
  { label: 'Year', value: 'year' },
  { label: 'All Time', value: 'all' },
];

const PIE_COLORS = ['#6366f1', '#ec4899', '#f59e0b', '#10b981', '#3b82f6', '#a855f7', '#ef4444', '#06b6d4', '#f97316', '#14b8a6'];

const CustomTooltip = ({ active, payload, label, currency }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; currency: string }) => {
  if (!active || !payload?.length) return null;
  return (
    <div className={styles.tooltip}>
      {label && <p className={styles.tooltipLabel}>{label}</p>}
      {payload.map((p, i) => (
        <p key={i} style={{ color: p.color }}>{p.name}: {formatCurrency(p.value, currency)}</p>
      ))}
    </div>
  );
};

const Analytics: React.FC = () => {
  const { state, monthlyData } = useFinance();
  const [filter, setFilter] = useState<DateFilter>('month');
  const currency = state.settings.currency;

  const filtered = filterByDateRange(state.transactions, filter);
  const categoryStats = computeCategoryStats(filtered);
  const weeklyData = computeWeeklyData(filtered);

  const totalExpense = filtered.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const totalIncome = filtered.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <h1 className={styles.title}>Analytics</h1>
        <div className={styles.filterTabs}>
          {FILTERS.map((f) => (
            <button
              key={f.value}
              className={`${styles.tab} ${filter === f.value ? styles.tabActive : ''}`}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Row */}
      <div className={styles.summaryRow}>
        <div className={`${styles.statCard} ${styles.glassCard}`}>
          <span className={styles.statLabel}>Total Income</span>
          <span className={`${styles.statValue} ${styles.income}`}>{formatCurrency(totalIncome, currency)}</span>
        </div>
        <div className={`${styles.statCard} ${styles.glassCard}`}>
          <span className={styles.statLabel}>Total Expense</span>
          <span className={`${styles.statValue} ${styles.expense}`}>{formatCurrency(totalExpense, currency)}</span>
        </div>
        <div className={`${styles.statCard} ${styles.glassCard}`}>
          <span className={styles.statLabel}>Net Savings</span>
          <span className={`${styles.statValue} ${totalIncome - totalExpense >= 0 ? styles.income : styles.expense}`}>
            {formatCurrency(totalIncome - totalExpense, currency)}
          </span>
        </div>
      </div>

      {/* Charts Grid */}
      <div className={styles.chartsGrid}>
        {/* Income vs Expense */}
        <div className={`${styles.chartCard} ${styles.glassCard} ${styles.wide}`}>
          <h3>Income vs Expense (6 Months)</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={monthlyData} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} />
              <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), currency)} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <Tooltip content={<CustomTooltip currency={currency} />} />
              <Legend />
              <Bar dataKey="income" name="Income" fill="var(--accent-green-strong)" radius={[4, 4, 0, 0]} />
              <Bar dataKey="expense" name="Expense" fill="var(--accent-pink-strong)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Savings Trend */}
        <div className={`${styles.chartCard} ${styles.glassCard} ${styles.wide}`}>
          <h3>Savings Trend</h3>
          <ResponsiveContainer width="100%" height={260}>
            <AreaChart data={monthlyData}>
              <defs>
                <linearGradient id="savingsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--accent-blue-strong)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--accent-blue-strong)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
              <XAxis dataKey="month" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} />
              <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), currency)} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <Tooltip content={<CustomTooltip currency={currency} />} />
              <Area type="monotone" dataKey="savings" name="Savings" stroke="var(--accent-blue-strong)" fill="url(#savingsGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Category Distribution */}
        <div className={`${styles.chartCard} ${styles.glassCard}`}>
          <h3>Category Distribution</h3>
          {categoryStats.length === 0 ? (
            <div className={styles.noData}>No expense data for this period</div>
          ) : (
            <ResponsiveContainer width="100%" height={260}>
              <PieChart>
                <Pie data={categoryStats} dataKey="amount" nameKey="category" cx="50%" cy="50%" innerRadius={60} outerRadius={100} paddingAngle={3}>
                  {categoryStats.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v) => typeof v === 'number' ? formatCurrency(v, currency) : String(v ?? '')} />
                <Legend formatter={(v) => <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{v}</span>} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Weekly Spending */}
        <div className={`${styles.chartCard} ${styles.glassCard}`}>
          <h3>Weekly Spending</h3>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={weeklyData}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-color)" />
              <XAxis dataKey="day" tick={{ fontSize: 12, fill: 'var(--text-secondary)' }} />
              <YAxis tickFormatter={(v) => formatCompactCurrency(Number(v), currency)} tick={{ fontSize: 11, fill: 'var(--text-secondary)' }} />
              <Tooltip content={<CustomTooltip currency={currency} />} />
              <Bar dataKey="expense" name="Expense" fill="var(--accent-purple-strong)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category Ranking */}
      {categoryStats.length > 0 && (
        <div className={`${styles.chartCard} ${styles.glassCard}`}>
          <h3>Top Spending Categories</h3>
          <div className={styles.categoryRanking}>
            {categoryStats.slice(0, 7).map((stat, i) => (
              <div key={stat.category} className={styles.rankRow}>
                <span className={styles.rankNum}>#{i + 1}</span>
                <span className={styles.rankCat}>{stat.category}</span>
                <div className={styles.rankBar}>
                  <div className={styles.rankFill} style={{ width: `${stat.percentage}%`, backgroundColor: PIE_COLORS[i % PIE_COLORS.length] }} />
                </div>
                <span className={styles.rankAmt}>{formatCurrency(stat.amount, currency)}</span>
                <span className={styles.rankPct}>{stat.percentage}%</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default Analytics;
