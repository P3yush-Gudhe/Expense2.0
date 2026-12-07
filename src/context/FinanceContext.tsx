import React, { createContext, useReducer, useEffect, useContext, useCallback, useMemo } from 'react';
import type {
  FinanceState,
  FinanceAction,
  Transaction,
  Budget,
  DashboardStats,
  CategoryStat,
  MonthlyDataPoint,
  WeeklyDataPoint,
} from '../types';
import {
  computeDashboardStats,
  computeCategoryStats,
  computeMonthlyData,
  computeWeeklyData,
  computeBudgetUtilization,
} from '../utils/calculations';
import {
  apiGetTransactions,
  apiCreateTransaction,
  apiUpdateTransaction,
  apiDeleteTransaction,
  apiDeleteTransactionsBulk,
  apiGetBudgets,
  apiSaveBudget,
  apiDeleteBudget,
  apiGetRecurring,
  apiCreateRecurring,
  apiUpdateRecurring,
  apiDeleteRecurring,
  apiGetGoals,
  apiCreateGoal,
  apiUpdateGoal,
  apiDeleteGoal,
  apiGetMe,
  apiUpdateMe,
  apiClearUserData,
  apiResetDemoData,
} from '../services/api';

// ─── Initial State ────────────────────────────────────────────────────────────
const initialState: FinanceState = {
  transactions: [],
  budgets: [],
  recurringTransactions: [],
  savingsGoals: [],
  userProfile: { name: '', email: '', avatarColor: '#6366F1' },
  settings: { currency: 'INR', theme: 'light', notificationsEnabled: true, geminiApiKey: '' },
  notifications: [],
};

// ─── Reducer ──────────────────────────────────────────────────────────────────
const financeReducer = (state: FinanceState, action: FinanceAction): FinanceState => {
  switch (action.type) {
    case 'LOAD_DATA':
      return action.payload;
    case 'ADD_TRANSACTION':
      return { ...state, transactions: [action.payload, ...state.transactions] };
    case 'EDIT_TRANSACTION':
      return { ...state, transactions: state.transactions.map(t => t.id === action.payload.id ? action.payload : t) };
    case 'DELETE_TRANSACTION':
      return { ...state, transactions: state.transactions.filter(t => t.id !== action.payload) };
    case 'DELETE_TRANSACTIONS_BULK':
      return { ...state, transactions: state.transactions.filter(t => !action.payload.includes(t.id)) };
    case 'SET_BUDGET': {
      const exists = state.budgets.find(b => b.id === action.payload.id);
      if (exists) return { ...state, budgets: state.budgets.map(b => b.id === action.payload.id ? action.payload : b) };
      return { ...state, budgets: [...state.budgets, action.payload] };
    }
    case 'DELETE_BUDGET':
      return { ...state, budgets: state.budgets.filter(b => b.id !== action.payload) };
    case 'ADD_RECURRING':
      return { ...state, recurringTransactions: [...state.recurringTransactions, action.payload] };
    case 'UPDATE_RECURRING':
      return { ...state, recurringTransactions: state.recurringTransactions.map(r => r.id === action.payload.id ? action.payload : r) };
    case 'DELETE_RECURRING':
      return { ...state, recurringTransactions: state.recurringTransactions.filter(r => r.id !== action.payload) };
    case 'ADD_GOAL':
      return { ...state, savingsGoals: [...state.savingsGoals, action.payload] };
    case 'UPDATE_GOAL':
      return { ...state, savingsGoals: state.savingsGoals.map(g => g.id === action.payload.id ? action.payload : g) };
    case 'DELETE_GOAL':
      return { ...state, savingsGoals: state.savingsGoals.filter(g => g.id !== action.payload) };
    case 'UPDATE_PROFILE':
      return { ...state, userProfile: { ...state.userProfile, ...action.payload } };
    case 'UPDATE_SETTINGS':
      return { ...state, settings: { ...state.settings, ...action.payload } };
    case 'ADD_NOTIFICATION':
      return { ...state, notifications: [action.payload, ...state.notifications].slice(0, 50) };
    case 'MARK_NOTIFICATION_READ':
      return { ...state, notifications: state.notifications.map(n => n.id === action.payload ? { ...n, read: true } : n) };
    case 'CLEAR_NOTIFICATIONS':
      return { ...state, notifications: [] };
    default:
      return state;
  }
};

// ─── Context Type ─────────────────────────────────────────────────────────────
interface FinanceContextType {
  state: FinanceState;
  dispatch: React.Dispatch<FinanceAction>;
  isDataLoading: boolean;
  stats: DashboardStats;
  categoryStats: CategoryStat[];
  monthlyData: MonthlyDataPoint[];
  weeklyData: WeeklyDataPoint[];
  budgetUtilization: ReturnType<typeof computeBudgetUtilization>;
  getTransactionById: (id: string) => Transaction | undefined;
  getBudgetByCategory: (category: string) => Budget | undefined;
  unreadNotificationsCount: number;
  // API-backed actions
  addTransaction: (tx: Transaction) => Promise<void>;
  editTransaction: (tx: Transaction) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  deleteTransactionsBulk: (ids: string[]) => Promise<void>;
  saveBudget: (budget: Budget) => Promise<void>;
  deleteBudget: (id: string) => Promise<void>;
  addRecurring: (r: FinanceState['recurringTransactions'][0]) => Promise<void>;
  updateRecurring: (r: FinanceState['recurringTransactions'][0]) => Promise<void>;
  deleteRecurring: (id: string) => Promise<void>;
  addGoal: (g: FinanceState['savingsGoals'][0]) => Promise<void>;
  updateGoal: (g: FinanceState['savingsGoals'][0]) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  updateSettings: (s: Partial<FinanceState['settings']>) => Promise<void>;
  clearAllData: () => Promise<void>;
  resetDemoData: () => Promise<void>;
}

// ─── Context ──────────────────────────────────────────────────────────────────
const FinanceContext = createContext<FinanceContextType>({
  state: initialState,
  dispatch: () => undefined,
  isDataLoading: true,
  stats: { totalIncome: 0, totalExpense: 0, balance: 0, todayExpense: 0, weekExpense: 0, monthExpense: 0, monthIncome: 0, savings: 0, largestExpense: null, topCategory: null },
  categoryStats: [],
  monthlyData: [],
  weeklyData: [],
  budgetUtilization: [],
  getTransactionById: () => undefined,
  getBudgetByCategory: () => undefined,
  unreadNotificationsCount: 0,
  addTransaction: async () => {},
  editTransaction: async () => {},
  deleteTransaction: async () => {},
  deleteTransactionsBulk: async () => {},
  saveBudget: async () => {},
  deleteBudget: async () => {},
  addRecurring: async () => {},
  updateRecurring: async () => {},
  deleteRecurring: async () => {},
  addGoal: async () => {},
  updateGoal: async () => {},
  deleteGoal: async () => {},
  updateSettings: async () => {},
  clearAllData: async () => {},
  resetDemoData: async () => {},
});

// ─── Provider ─────────────────────────────────────────────────────────────────
export const FinanceProvider: React.FC<{ children: React.ReactNode; userId: string }> = ({ children, userId }) => {
  const [state, dispatch] = useReducer(financeReducer, initialState);
  const [isDataLoading, setIsDataLoading] = React.useState(true);

  const loadAll = useCallback(async () => {
    if (!userId) return;
    setIsDataLoading(true);
    try {
      const [meRes, txRes, budgetRes, recurringRes, goalRes] = await Promise.all([
        apiGetMe(),
        apiGetTransactions(),
        apiGetBudgets(),
        apiGetRecurring(),
        apiGetGoals(),
      ]);

      const u = meRes.user;
      const savedTheme = u.settings?.theme ?? (localStorage.getItem('theme') === 'dark' ? 'dark' : 'light');
      const savedCurrency = u.currency || 'INR';

      dispatch({
        type: 'LOAD_DATA',
        payload: {
          ...initialState,
          transactions: (txRes.transactions as Transaction[]) ?? [],
          budgets: (budgetRes.budgets as Budget[]) ?? [],
          recurringTransactions: (recurringRes.recurring as FinanceState['recurringTransactions']) ?? [],
          savingsGoals: (goalRes.goals as FinanceState['savingsGoals']) ?? [],
          userProfile: {
            name: u.name,
            email: u.email,
            avatarColor: u.avatarColor,
          },
          settings: {
            currency: savedCurrency,
            theme: savedTheme,
            notificationsEnabled: u.settings?.notificationsEnabled ?? true,
            geminiApiKey: u.settings?.geminiApiKey || localStorage.getItem('gemini_api_key') || '',
          },
        },
      });
    } catch (err) {
      console.error('Failed to load finance data:', err);
      dispatch({ type: 'LOAD_DATA', payload: { ...initialState } });
    } finally {
      setIsDataLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // ── Apply theme from settings and keep localStorage synced ────────────────
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    localStorage.setItem('theme', state.settings.theme);
  }, [state.settings.theme]);

  // ─── Computed values ──────────────────────────────────────────────────────
  const stats = useMemo(() => computeDashboardStats(state.transactions), [state.transactions]);
  const categoryStats = useMemo(() => computeCategoryStats(state.transactions), [state.transactions]);
  const monthlyData = useMemo(() => computeMonthlyData(state.transactions, 6), [state.transactions]);
  const weeklyData = useMemo(() => computeWeeklyData(state.transactions), [state.transactions]);
  const budgetUtilization = useMemo(() => computeBudgetUtilization(state.budgets, state.transactions), [state.budgets, state.transactions]);
  const unreadNotificationsCount = useMemo(() => state.notifications.filter(n => !n.read).length, [state.notifications]);

  const getTransactionById = useCallback((id: string) => state.transactions.find(t => t.id === id), [state.transactions]);
  const getBudgetByCategory = useCallback((category: string) => state.budgets.find(b => b.category === category), [state.budgets]);

  // ─── API-backed mutation helpers ──────────────────────────────────────────
  const addTransaction = useCallback(async (tx: Transaction) => {
    await apiCreateTransaction(tx);
    dispatch({ type: 'ADD_TRANSACTION', payload: tx });
  }, []);

  const editTransaction = useCallback(async (tx: Transaction) => {
    await apiUpdateTransaction(tx.id, tx);
    dispatch({ type: 'EDIT_TRANSACTION', payload: tx });
  }, []);

  const deleteTransaction = useCallback(async (id: string) => {
    await apiDeleteTransaction(id);
    dispatch({ type: 'DELETE_TRANSACTION', payload: id });
  }, []);

  const deleteTransactionsBulk = useCallback(async (ids: string[]) => {
    await apiDeleteTransactionsBulk(ids);
    dispatch({ type: 'DELETE_TRANSACTIONS_BULK', payload: ids });
  }, []);

  const saveBudget = useCallback(async (budget: Budget) => {
    await apiSaveBudget(budget);
    dispatch({ type: 'SET_BUDGET', payload: budget });
  }, []);

  const deleteBudget = useCallback(async (id: string) => {
    await apiDeleteBudget(id);
    dispatch({ type: 'DELETE_BUDGET', payload: id });
  }, []);

  const addRecurring = useCallback(async (r: FinanceState['recurringTransactions'][0]) => {
    await apiCreateRecurring(r);
    dispatch({ type: 'ADD_RECURRING', payload: r });
  }, []);

  const updateRecurring = useCallback(async (r: FinanceState['recurringTransactions'][0]) => {
    await apiUpdateRecurring(r.id, r);
    dispatch({ type: 'UPDATE_RECURRING', payload: r });
  }, []);

  const deleteRecurring = useCallback(async (id: string) => {
    await apiDeleteRecurring(id);
    dispatch({ type: 'DELETE_RECURRING', payload: id });
  }, []);

  const addGoal = useCallback(async (g: FinanceState['savingsGoals'][0]) => {
    await apiCreateGoal(g);
    dispatch({ type: 'ADD_GOAL', payload: g });
  }, []);

  const updateGoal = useCallback(async (g: FinanceState['savingsGoals'][0]) => {
    await apiUpdateGoal(g.id, g);
    dispatch({ type: 'UPDATE_GOAL', payload: g });
  }, []);

  const deleteGoal = useCallback(async (id: string) => {
    await apiDeleteGoal(id);
    dispatch({ type: 'DELETE_GOAL', payload: id });
  }, []);

  const updateSettings = useCallback(async (s: Partial<FinanceState['settings']>) => {
    dispatch({ type: 'UPDATE_SETTINGS', payload: s });
    const nextSettings = { ...state.settings, ...s };
    try {
      await apiUpdateMe({
        ...(s.currency ? { currency: s.currency } : {}),
        settings: {
          theme: nextSettings.theme,
          notificationsEnabled: nextSettings.notificationsEnabled,
          geminiApiKey: nextSettings.geminiApiKey,
        },
      });
    } catch (err) {
      console.warn('Failed to persist settings:', err);
    }
  }, [state.settings]);

  const clearAllData = useCallback(async () => {
    await apiClearUserData();
    dispatch({
      type: 'LOAD_DATA',
      payload: {
        ...state,
        transactions: [],
        budgets: [],
        recurringTransactions: [],
        savingsGoals: [],
        notifications: [],
      },
    });
  }, [state]);

  const resetDemoData = useCallback(async () => {
    await apiResetDemoData();
    await loadAll();
  }, [loadAll]);

  const value: FinanceContextType = {
    state, dispatch, isDataLoading,
    stats, categoryStats, monthlyData, weeklyData, budgetUtilization,
    getTransactionById, getBudgetByCategory, unreadNotificationsCount,
    addTransaction, editTransaction, deleteTransaction, deleteTransactionsBulk,
    saveBudget, deleteBudget,
    addRecurring, updateRecurring, deleteRecurring,
    addGoal, updateGoal, deleteGoal,
    updateSettings, clearAllData, resetDemoData,
  };

  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>;
};

export const useFinance = () => useContext(FinanceContext);
