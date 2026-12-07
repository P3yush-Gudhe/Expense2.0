import {
  startOfDay,
  startOfWeek,
  startOfMonth,
  startOfYear,
  subMonths,
  format,
  isWithinInterval,
  endOfDay,
  endOfWeek,
  endOfMonth,
} from 'date-fns';
import type {
  Transaction,
  Budget,
  DashboardStats,
  CategoryStat,
  MonthlyDataPoint,
  WeeklyDataPoint,
  Category,
} from '../types';

// ─── Date Ranges ──────────────────────────────────────────────────────────────
export const getDateRange = (filter: 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all') => {
  const now = new Date();
  switch (filter) {
    case 'today':
      return { start: startOfDay(now), end: endOfDay(now) };
    case 'week':
      return { start: startOfWeek(now, { weekStartsOn: 1 }), end: endOfWeek(now, { weekStartsOn: 1 }) };
    case 'month':
      return { start: startOfMonth(now), end: endOfMonth(now) };
    case 'quarter': {
      const q = subMonths(startOfMonth(now), 2);
      return { start: q, end: endOfMonth(now) };
    }
    case 'year':
      return { start: startOfYear(now), end: endOfDay(now) };
    default:
      return null;
  }
};

export const filterByDateRange = (
  transactions: Transaction[],
  filter: 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all'
): Transaction[] => {
  const range = getDateRange(filter);
  if (!range) return transactions;
  return transactions.filter((t) =>
    isWithinInterval(new Date(t.date), { start: range.start, end: range.end })
  );
};

// ─── Dashboard Stats ──────────────────────────────────────────────────────────
export const computeDashboardStats = (transactions: Transaction[]): DashboardStats => {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  let totalIncome = 0;
  let totalExpense = 0;
  let todayExpense = 0;
  let weekExpense = 0;
  let monthExpense = 0;
  let monthIncome = 0;
  let largestExpense: Transaction | null = null;

  const categoryTotals: Partial<Record<Category, number>> = {};

  for (const t of transactions) {
    const d = new Date(t.date);
    if (t.type === 'income') {
      totalIncome += t.amount;
      if (isWithinInterval(d, { start: monthStart, end: monthEnd })) monthIncome += t.amount;
    } else {
      totalExpense += t.amount;
      if (isWithinInterval(d, { start: todayStart, end: todayEnd })) todayExpense += t.amount;
      if (d >= weekStart) weekExpense += t.amount;
      if (isWithinInterval(d, { start: monthStart, end: monthEnd })) monthExpense += t.amount;
      if (!largestExpense || t.amount > largestExpense.amount) largestExpense = t;
      categoryTotals[t.category] = (categoryTotals[t.category] ?? 0) + t.amount;
    }
  }

  let topCategory: Category | null = null;
  let maxCategoryAmount = 0;
  for (const [cat, amount] of Object.entries(categoryTotals)) {
    if ((amount ?? 0) > maxCategoryAmount) {
      maxCategoryAmount = amount ?? 0;
      topCategory = cat as Category;
    }
  }

  return {
    totalIncome,
    totalExpense,
    balance: totalIncome - totalExpense,
    todayExpense,
    weekExpense,
    monthExpense,
    monthIncome,
    savings: totalIncome - totalExpense,
    largestExpense,
    topCategory,
  };
};

// ─── Category Stats ───────────────────────────────────────────────────────────
export const computeCategoryStats = (transactions: Transaction[]): CategoryStat[] => {
  const expenses = transactions.filter((t) => t.type === 'expense');
  const total = expenses.reduce((sum, t) => sum + t.amount, 0);
  const map: Partial<Record<Category, { amount: number; count: number }>> = {};

  for (const t of expenses) {
    const existing = map[t.category];
    if (existing) {
      existing.amount += t.amount;
      existing.count += 1;
    } else {
      map[t.category] = { amount: t.amount, count: 1 };
    }
  }

  return Object.entries(map)
    .map(([cat, data]) => ({
      category: cat as Category,
      amount: data?.amount ?? 0,
      count: data?.count ?? 0,
      percentage: total > 0 ? Math.round(((data?.amount ?? 0) / total) * 100) : 0,
    }))
    .sort((a, b) => b.amount - a.amount);
};

// ─── Monthly Data (last N months) ────────────────────────────────────────────
export const computeMonthlyData = (
  transactions: Transaction[],
  months = 6
): MonthlyDataPoint[] => {
  const now = new Date();
  const result: MonthlyDataPoint[] = [];

  for (let i = months - 1; i >= 0; i--) {
    const d = subMonths(now, i);
    const monthStart = startOfMonth(d);
    const monthEnd = endOfMonth(d);

    let income = 0;
    let expense = 0;
    for (const t of transactions) {
      const td = new Date(t.date);
      if (isWithinInterval(td, { start: monthStart, end: monthEnd })) {
        if (t.type === 'income') income += t.amount;
        else expense += t.amount;
      }
    }

    result.push({
      month: format(d, 'MMM yy'),
      income,
      expense,
      savings: income - expense,
    });
  }

  return result;
};

// ─── Weekly Data ──────────────────────────────────────────────────────────────
export const computeWeeklyData = (transactions: Transaction[]): WeeklyDataPoint[] => {
  const now = new Date();
  const weekStart = startOfWeek(now, { weekStartsOn: 1 });
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  return days.map((day, i) => {
    const dayStart = startOfDay(new Date(weekStart.getTime() + i * 86400000));
    const dayEnd = endOfDay(dayStart);
    const expense = transactions
      .filter((t) => t.type === 'expense' && isWithinInterval(new Date(t.date), { start: dayStart, end: dayEnd }))
      .reduce((sum, t) => sum + t.amount, 0);
    return { day, expense };
  });
};

// ─── Budget Utilization ───────────────────────────────────────────────────────
export const computeBudgetUtilization = (
  budgets: Budget[],
  transactions: Transaction[]
) => {
  const now = new Date();
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);

  return budgets
    .filter((b) => b.month === now.getMonth() && b.year === now.getFullYear())
    .map((budget) => {
      const spent = transactions
        .filter(
          (t) =>
            t.type === 'expense' &&
            t.category === budget.category &&
            isWithinInterval(new Date(t.date), { start: monthStart, end: monthEnd })
        )
        .reduce((sum, t) => sum + t.amount, 0);
      const percentage = budget.limit > 0 ? Math.min(Math.round((spent / budget.limit) * 100), 100) : 0;
      const rawPercentage = budget.limit > 0 ? Math.round((spent / budget.limit) * 100) : 0;
      return { budget, spent, percentage, rawPercentage };
    });
};

// ─── Predictive Pace & Safe-to-Spend ──────────────────────────────────────────
export interface MonthPaceForecast {
  hasBudgets: boolean;
  totalMonthlyBudget: number;
  budgetedMonthSpent: number;
  monthExpense: number;
  remainingMonthlyBudget: number;
  safeToSpendDaily: number;
  projectedMonthSpend: number;
  projectedOverrun: number;
  elapsedDaysInMonth: number;
  remainingDaysInMonth: number;
  totalDaysInMonth: number;
  paceStatus: 'On Track' | 'Watch Pace' | 'Projected Overrun' | 'No Budgets';
}

export const computeMonthPace = (
  budgets: Budget[],
  transactions: Transaction[],
  now: Date = new Date()
): MonthPaceForecast => {
  const monthStart = startOfMonth(now);
  const monthEnd = endOfMonth(now);
  const totalDaysInMonth = Math.max(1, monthEnd.getDate());
  const elapsedDaysInMonth = Math.max(1, now.getDate());
  const remainingDaysInMonth = Math.max(1, totalDaysInMonth - now.getDate() + 1);

  const currentBudgets = budgets.filter(
    (b) => b.month === now.getMonth() && b.year === now.getFullYear()
  );
  const totalMonthlyBudget = currentBudgets.reduce((s, b) => s + Math.max(0, b.limit), 0);

  const monthExpenses = transactions.filter(
    (t) =>
      t.type === 'expense' &&
      isWithinInterval(new Date(t.date), { start: monthStart, end: monthEnd })
  );

  const monthExpense = monthExpenses.reduce((s, t) => s + t.amount, 0);
  const budgetedCategories = new Set(currentBudgets.map((b) => b.category));
  const budgetedMonthSpent = monthExpenses
    .filter((t) => budgetedCategories.has(t.category))
    .reduce((s, t) => s + t.amount, 0);

  const hasBudgets = totalMonthlyBudget > 0;
  const remainingMonthlyBudget = hasBudgets ? totalMonthlyBudget - budgetedMonthSpent : 0;
  const safeToSpendDaily = hasBudgets
    ? Math.max(0, remainingMonthlyBudget) / remainingDaysInMonth
    : 0;

  const projectedMonthSpend = (monthExpense / elapsedDaysInMonth) * totalDaysInMonth;
  const projectedBudgetedSpend = (budgetedMonthSpent / elapsedDaysInMonth) * totalDaysInMonth;
  const projectedOverrun = hasBudgets ? Math.max(0, projectedBudgetedSpend - totalMonthlyBudget) : 0;

  let paceStatus: MonthPaceForecast['paceStatus'] = 'No Budgets';
  if (hasBudgets) {
    if (budgetedMonthSpent > totalMonthlyBudget || projectedBudgetedSpend > totalMonthlyBudget * 1.02) {
      paceStatus = 'Projected Overrun';
    } else if (projectedBudgetedSpend > totalMonthlyBudget * 0.85) {
      paceStatus = 'Watch Pace';
    } else {
      paceStatus = 'On Track';
    }
  }

  return {
    hasBudgets,
    totalMonthlyBudget,
    budgetedMonthSpent,
    monthExpense,
    remainingMonthlyBudget,
    safeToSpendDaily,
    projectedMonthSpend,
    projectedOverrun,
    elapsedDaysInMonth,
    remainingDaysInMonth,
    totalDaysInMonth,
    paceStatus,
  };
};

export interface BudgetPace {
  projectedSpend: number;
  projectedDelta: number;
  dailyAllowance: number;
  paceStatus: 'On Track' | 'Watch Pace' | 'Projected Overrun';
}

export const computeBudgetPace = (
  budget: Budget,
  spent: number,
  now: Date = new Date()
): BudgetPace => {
  const monthEnd = endOfMonth(now);
  const totalDays = Math.max(1, monthEnd.getDate());
  const elapsed = Math.max(1, now.getDate());
  const remainingDays = Math.max(1, totalDays - now.getDate() + 1);

  const projectedSpend = (spent / elapsed) * totalDays;
  const projectedDelta = projectedSpend - budget.limit;
  const dailyAllowance = Math.max(0, budget.limit - spent) / remainingDays;

  let paceStatus: BudgetPace['paceStatus'] = 'On Track';
  if (spent > budget.limit || projectedSpend > budget.limit * 1.02) {
    paceStatus = 'Projected Overrun';
  } else if (projectedSpend > budget.limit * 0.85) {
    paceStatus = 'Watch Pace';
  }

  return {
    projectedSpend,
    projectedDelta,
    dailyAllowance,
    paceStatus,
  };
};

