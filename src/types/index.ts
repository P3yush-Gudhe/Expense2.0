// ─── Transaction Types ───────────────────────────────────────────────────────
export type TransactionType = 'income' | 'expense';

export type Category =
  | 'Food'
  | 'Transport'
  | 'Shopping'
  | 'Entertainment'
  | 'Health'
  | 'Education'
  | 'Bills'
  | 'Rent'
  | 'Travel'
  | 'Groceries'
  | 'Personal'
  | 'Miscellaneous'
  | 'Salary'
  | 'Freelancing'
  | 'Investments'
  | 'Other';

export type PaymentMethod =
  | 'Cash'
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'Net Banking'
  | 'Wallet'
  | 'Other';

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: Category;
  date: string; // ISO format
  note?: string;
  paymentMethod: PaymentMethod;
  tags?: string[];
  isRecurring?: boolean;
  recurringId?: string;
  createdAt: string;
  updatedAt: string;
}

// ─── Budget Types ─────────────────────────────────────────────────────────────
export interface Budget {
  id: string;
  category: Category;
  limit: number;
  month: number; // 0-indexed
  year: number;
  createdAt: string;
}

// ─── Recurring Types ──────────────────────────────────────────────────────────
export interface RecurringTransaction {
  id: string;
  type: TransactionType;
  amount: number;
  category: Category;
  paymentMethod: PaymentMethod;
  note?: string;
  frequency: RecurringFrequency;
  startDate: string;
  nextDueDate: string;
  isActive: boolean;
}

// ─── Savings Goals ────────────────────────────────────────────────────────────
export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  createdAt: string;
}

// ─── User / Settings ──────────────────────────────────────────────────────────
export interface UserProfile {
  name: string;
  email: string;
  avatarColor: string;
}

export interface AppSettings {
  currency: string;
  theme: 'light' | 'dark';
  notificationsEnabled: boolean;
  geminiApiKey: string;
}

// ─── Notifications ────────────────────────────────────────────────────────────
export type NotificationType = 'budget_alert' | 'recurring_due' | 'monthly_summary' | 'info';

export interface AppNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

// ─── Global State ─────────────────────────────────────────────────────────────
export interface FinanceState {
  transactions: Transaction[];
  budgets: Budget[];
  recurringTransactions: RecurringTransaction[];
  savingsGoals: SavingsGoal[];
  userProfile: UserProfile;
  settings: AppSettings;
  notifications: AppNotification[];
}

// ─── Actions ─────────────────────────────────────────────────────────────────
export type FinanceAction =
  // Transactions
  | { type: 'ADD_TRANSACTION'; payload: Transaction }
  | { type: 'EDIT_TRANSACTION'; payload: Transaction }
  | { type: 'DELETE_TRANSACTION'; payload: string }
  | { type: 'DELETE_TRANSACTIONS_BULK'; payload: string[] }
  // Budgets
  | { type: 'SET_BUDGET'; payload: Budget }
  | { type: 'DELETE_BUDGET'; payload: string }
  // Recurring
  | { type: 'ADD_RECURRING'; payload: RecurringTransaction }
  | { type: 'UPDATE_RECURRING'; payload: RecurringTransaction }
  | { type: 'DELETE_RECURRING'; payload: string }
  // Savings Goals
  | { type: 'ADD_GOAL'; payload: SavingsGoal }
  | { type: 'UPDATE_GOAL'; payload: SavingsGoal }
  | { type: 'DELETE_GOAL'; payload: string }
  // Settings & Profile
  | { type: 'UPDATE_PROFILE'; payload: Partial<UserProfile> }
  | { type: 'UPDATE_SETTINGS'; payload: Partial<AppSettings> }
  // Notifications
  | { type: 'ADD_NOTIFICATION'; payload: AppNotification }
  | { type: 'MARK_NOTIFICATION_READ'; payload: string }
  | { type: 'CLEAR_NOTIFICATIONS' }
  // Load
  | { type: 'LOAD_DATA'; payload: FinanceState };

// ─── Computed / Derived Types ─────────────────────────────────────────────────
export interface DashboardStats {
  totalIncome: number;
  totalExpense: number;
  balance: number;
  todayExpense: number;
  weekExpense: number;
  monthExpense: number;
  monthIncome: number;
  savings: number;
  largestExpense: Transaction | null;
  topCategory: Category | null;
}

export interface CategoryStat {
  category: Category;
  amount: number;
  count: number;
  percentage: number;
}

export interface MonthlyDataPoint {
  month: string;
  income: number;
  expense: number;
  savings: number;
}

export interface WeeklyDataPoint {
  day: string;
  expense: number;
}
