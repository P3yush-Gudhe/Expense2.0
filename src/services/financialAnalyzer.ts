/**
 * financialAnalyzer.ts
 *
 * Computes a compact, token-efficient financial context summary from raw
 * transaction + budget data.  This summary is what we send to Gemini — never
 * raw transaction arrays.
 */

import { startOfMonth, endOfMonth, startOfYear, subMonths, isWithinInterval, format } from 'date-fns';
import type { Transaction, Budget } from '../types';

// ─── Summary shapes ────────────────────────────────────────────────────────────
export interface CategoryBreakdown {
  category: string;
  spent: number;
  percentage: number;
  count: number;
}

export interface MonthSummary {
  label: string;      // e.g. "Jul 25"
  income: number;
  expenses: number;
  savings: number;
}

export interface BudgetStatus {
  category: string;
  limit: number;
  spent: number;
  remaining: number;
  usagePercent: number;
  isOverBudget: boolean;
}

export interface UnusualTransaction {
  category: string;
  amount: number;
  date: string;
  note?: string;
  reason: string;
}

export interface FinancialContext {
  // Totals
  currency: string;
  totalIncome: number;
  totalExpenses: number;
  netBalance: number;
  savingsRate: number;           // percentage

  // Current month
  currentMonthLabel: string;
  currentMonthIncome: number;
  currentMonthExpenses: number;
  currentMonthSavings: number;

  // Previous month
  prevMonthLabel: string;
  prevMonthIncome: number;
  prevMonthExpenses: number;
  prevMonthSavings: number;

  // Year to date
  ytdIncome: number;
  ytdExpenses: number;
  ytdSavings: number;

  // Last 6 months trend
  monthlyTrend: MonthSummary[];

  // Category breakdown (expenses only, top 10)
  categoryBreakdown: CategoryBreakdown[];

  // Top spending category
  topCategory: string | null;
  topCategoryAmount: number;

  // Budget statuses (current month)
  budgetStatuses: BudgetStatus[];
  totalBudgetLimit: number;
  totalBudgetSpent: number;
  budgetUsagePercent: number;

  // Unusual transactions (top 5 potential anomalies)
  unusualTransactions: UnusualTransaction[];

  // Payment method distribution
  paymentMethodBreakdown: Record<string, number>;

  // Day-of-week spending pattern
  dayOfWeekSpending: Record<string, number>;

  // Transaction counts
  totalTransactionCount: number;
  expenseTransactionCount: number;
  incomeTransactionCount: number;

  // Largest expense this month
  largestExpenseThisMonth: { amount: number; category: string; note?: string } | null;

  // Metadata
  analyzedAt: string;
  dataRangeStart: string | null;
  dataRangeEnd: string | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n: number) => Math.round(n * 100) / 100;

function monthRange(d: Date) {
  return { start: startOfMonth(d), end: endOfMonth(d) };
}

function withinRange(date: Date, range: { start: Date; end: Date }) {
  return isWithinInterval(date, range);
}

// ─── Main Analyzer ────────────────────────────────────────────────────────────
export function buildFinancialContext(
  transactions: Transaction[],
  budgets: Budget[],
  currency = 'INR'
): FinancialContext {
  const now = new Date();
  const currentMonthRange = monthRange(now);
  const prevMonthRange = monthRange(subMonths(now, 1));
  const yearStart = startOfYear(now);

  // ─── Partition transactions ──────────────────────────────────────────────────
  const expenses = transactions.filter(t => t.type === 'expense');
  const incomes = transactions.filter(t => t.type === 'income');

  const currentMonthExpTx = expenses.filter(t => withinRange(new Date(t.date), currentMonthRange));
  const currentMonthIncTx = incomes.filter(t => withinRange(new Date(t.date), currentMonthRange));
  const prevMonthExpTx = expenses.filter(t => withinRange(new Date(t.date), prevMonthRange));
  const prevMonthIncTx = incomes.filter(t => withinRange(new Date(t.date), prevMonthRange));
  const ytdExpTx = expenses.filter(t => new Date(t.date) >= yearStart);
  const ytdIncTx = incomes.filter(t => new Date(t.date) >= yearStart);

  // ─── Totals ─────────────────────────────────────────────────────────────────
  const totalIncome = fmt(incomes.reduce((s, t) => s + t.amount, 0));
  const totalExpenses = fmt(expenses.reduce((s, t) => s + t.amount, 0));
  const netBalance = fmt(totalIncome - totalExpenses);
  const savingsRate = totalIncome > 0 ? fmt(((totalIncome - totalExpenses) / totalIncome) * 100) : 0;

  // ─── Current month ───────────────────────────────────────────────────────────
  const currentMonthIncome = fmt(currentMonthIncTx.reduce((s, t) => s + t.amount, 0));
  const currentMonthExpenses = fmt(currentMonthExpTx.reduce((s, t) => s + t.amount, 0));
  const currentMonthSavings = fmt(currentMonthIncome - currentMonthExpenses);

  // ─── Previous month ──────────────────────────────────────────────────────────
  const prevMonthIncome = fmt(prevMonthIncTx.reduce((s, t) => s + t.amount, 0));
  const prevMonthExpenses = fmt(prevMonthExpTx.reduce((s, t) => s + t.amount, 0));
  const prevMonthSavings = fmt(prevMonthIncome - prevMonthExpenses);

  // ─── YTD ────────────────────────────────────────────────────────────────────
  const ytdIncome = fmt(ytdIncTx.reduce((s, t) => s + t.amount, 0));
  const ytdExpenses = fmt(ytdExpTx.reduce((s, t) => s + t.amount, 0));
  const ytdSavings = fmt(ytdIncome - ytdExpenses);

  // ─── Monthly trend (last 6 months) ──────────────────────────────────────────
  const monthlyTrend: MonthSummary[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = subMonths(now, i);
    const range = monthRange(d);
    const inc = fmt(incomes.filter(t => withinRange(new Date(t.date), range)).reduce((s, t) => s + t.amount, 0));
    const exp = fmt(expenses.filter(t => withinRange(new Date(t.date), range)).reduce((s, t) => s + t.amount, 0));
    monthlyTrend.push({ label: format(d, 'MMM yy'), income: inc, expenses: exp, savings: fmt(inc - exp) });
  }

  // ─── Category breakdown ──────────────────────────────────────────────────────
  const catMap: Record<string, { amount: number; count: number }> = {};
  for (const t of expenses) {
    if (!catMap[t.category]) catMap[t.category] = { amount: 0, count: 0 };
    catMap[t.category].amount += t.amount;
    catMap[t.category].count++;
  }
  const categoryBreakdown: CategoryBreakdown[] = Object.entries(catMap)
    .map(([category, data]) => ({
      category,
      spent: fmt(data.amount),
      percentage: totalExpenses > 0 ? fmt((data.amount / totalExpenses) * 100) : 0,
      count: data.count,
    }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 10);

  const topCategoryEntry = categoryBreakdown[0] ?? null;

  // ─── Budget statuses ─────────────────────────────────────────────────────────
  const currentBudgets = budgets.filter(
    b => b.month === now.getMonth() && b.year === now.getFullYear()
  );
  const budgetStatuses: BudgetStatus[] = currentBudgets.map(budget => {
    const spent = fmt(
      currentMonthExpTx
        .filter(t => t.category === budget.category)
        .reduce((s, t) => s + t.amount, 0)
    );
    const remaining = fmt(budget.limit - spent);
    const usagePercent = budget.limit > 0 ? fmt((spent / budget.limit) * 100) : 0;
    return {
      category: budget.category,
      limit: fmt(budget.limit),
      spent,
      remaining,
      usagePercent,
      isOverBudget: spent > budget.limit,
    };
  });

  const totalBudgetLimit = fmt(budgetStatuses.reduce((s, b) => s + b.limit, 0));
  const totalBudgetSpent = fmt(budgetStatuses.reduce((s, b) => s + b.spent, 0));
  const budgetUsagePercent = totalBudgetLimit > 0 ? fmt((totalBudgetSpent / totalBudgetLimit) * 100) : 0;

  // ─── Unusual transaction detection ──────────────────────────────────────────
  // Find transactions that are > 2x the category average
  const catAvg: Record<string, number> = {};
  for (const [cat, data] of Object.entries(catMap)) {
    catAvg[cat] = data.amount / data.count;
  }
  const unusualTransactions: UnusualTransaction[] = expenses
    .filter(t => {
      const avg = catAvg[t.category] ?? 0;
      return avg > 0 && t.amount > avg * 2.5 && t.amount > 1000;
    })
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 5)
    .map(t => ({
      category: t.category,
      amount: t.amount,
      date: format(new Date(t.date), 'dd MMM yyyy'),
      note: t.note,
      reason: `${Math.round(t.amount / catAvg[t.category])}x above your usual ${t.category} spending`,
    }));

  // ─── Payment method breakdown ────────────────────────────────────────────────
  const paymentMethodBreakdown: Record<string, number> = {};
  for (const t of expenses) {
    paymentMethodBreakdown[t.paymentMethod] = fmt((paymentMethodBreakdown[t.paymentMethod] ?? 0) + t.amount);
  }

  // ─── Day-of-week spending ────────────────────────────────────────────────────
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayOfWeekSpending: Record<string, number> = {};
  for (const t of expenses) {
    const day = days[new Date(t.date).getDay()];
    dayOfWeekSpending[day] = fmt((dayOfWeekSpending[day] ?? 0) + t.amount);
  }

  // ─── Largest expense this month ──────────────────────────────────────────────
  const largestThisMonth = currentMonthExpTx.sort((a, b) => b.amount - a.amount)[0] ?? null;

  // ─── Data range ──────────────────────────────────────────────────────────────
  const sortedDates = transactions.map(t => t.date).sort();
  const dataRangeStart = sortedDates[0]
    ? format(new Date(sortedDates[0]), 'dd MMM yyyy')
    : null;
  const dataRangeEnd = sortedDates[sortedDates.length - 1]
    ? format(new Date(sortedDates[sortedDates.length - 1]), 'dd MMM yyyy')
    : null;

  return {
    currency,
    totalIncome,
    totalExpenses,
    netBalance,
    savingsRate,
    currentMonthLabel: format(now, 'MMMM yyyy'),
    currentMonthIncome,
    currentMonthExpenses,
    currentMonthSavings,
    prevMonthLabel: format(subMonths(now, 1), 'MMMM yyyy'),
    prevMonthIncome,
    prevMonthExpenses,
    prevMonthSavings,
    ytdIncome,
    ytdExpenses,
    ytdSavings,
    monthlyTrend,
    categoryBreakdown,
    topCategory: topCategoryEntry?.category ?? null,
    topCategoryAmount: topCategoryEntry?.spent ?? 0,
    budgetStatuses,
    totalBudgetLimit,
    totalBudgetSpent,
    budgetUsagePercent,
    unusualTransactions,
    paymentMethodBreakdown,
    dayOfWeekSpending,
    totalTransactionCount: transactions.length,
    expenseTransactionCount: expenses.length,
    incomeTransactionCount: incomes.length,
    largestExpenseThisMonth: largestThisMonth
      ? { amount: largestThisMonth.amount, category: largestThisMonth.category, note: largestThisMonth.note }
      : null,
    analyzedAt: now.toISOString(),
    dataRangeStart,
    dataRangeEnd,
  };
}
