// ─── Local-Storage API (no backend required) ─────────────────────────────────
import { buildDemoDataset } from '../utils/demoData';

// ─── Helpers ──────────────────────────────────────────────────────────────────
function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function now(): string {
  return new Date().toISOString();
}

function getLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function setLS<T>(key: string, value: T): void {
  localStorage.setItem(key, JSON.stringify(value));
}

// ─── Session ──────────────────────────────────────────────────────────────────
const SESSION_KEY = 'finpilot_session_userId';
export const DEMO_EMAIL = 'demo@finpilot.app';

export const getToken = (): string | null => localStorage.getItem(SESSION_KEY);
export const setToken = (userId: string) => localStorage.setItem(SESSION_KEY, userId);
export const clearToken = () => localStorage.removeItem(SESSION_KEY);

// ─── User store ───────────────────────────────────────────────────────────────
export interface AuthUser {
  id: string;
  name: string;
  email: string;
  password: string;
  avatarColor: string;
  createdAt: string;
  onboardingComplete: boolean;
  currency: string;
  settings?: {
    theme: 'light' | 'dark';
    notificationsEnabled: boolean;
    geminiApiKey: string;
  };
}

const COLORS = ['#6366F1', '#8B5CF6', '#EC4899', '#F59E0B', '#10B981', '#3B82F6', '#EF4444', '#14B8A6'];

function getUsersStore(): AuthUser[] {
  return getLS<AuthUser[]>('finpilot_users', []);
}
function saveUsersStore(users: AuthUser[]): void {
  setLS('finpilot_users', users);
}

function userDataKey(userId: string, collection: string): string {
  return `finpilot_${userId}_${collection}`;
}

// ─── Auth ─────────────────────────────────────────────────────────────────────
interface AuthResponse {
  token: string;
  user: AuthUser;
}

export const apiSignup = async (name: string, email: string, password: string): Promise<AuthResponse> => {
  const users = getUsersStore();
  if (users.find(u => u.email.toLowerCase() === email.toLowerCase())) {
    throw new Error('An account with this email already exists.');
  }
  const user: AuthUser = {
    id: uid(),
    name,
    email,
    password,
    avatarColor: COLORS[Math.floor(Math.random() * COLORS.length)],
    createdAt: now(),
    onboardingComplete: false,
    currency: 'INR',
    settings: { theme: 'light', notificationsEnabled: true, geminiApiKey: '' },
  };
  users.push(user);
  saveUsersStore(users);
  return { token: user.id, user };
};

export const apiLogin = async (email: string, password: string): Promise<AuthResponse> => {
  const users = getUsersStore();
  const user = users.find(u => u.email.toLowerCase() === email.toLowerCase());
  if (!user) throw new Error('No account found with this email.');
  if (user.password !== password) throw new Error('Incorrect password.');
  return { token: user.id, user };
};

export const apiLoginDemo = async (): Promise<AuthResponse> => {
  const users = getUsersStore();
  let demoUser = users.find(u => u.email.toLowerCase() === DEMO_EMAIL);
  if (!demoUser) {
    demoUser = {
      id: 'demo_finpilot_user',
      name: 'Aarav Mehta',
      email: DEMO_EMAIL,
      password: 'demo-user-pass',
      avatarColor: '#6366F1',
      createdAt: now(),
      onboardingComplete: true,
      currency: 'INR',
      settings: { theme: 'light', notificationsEnabled: true, geminiApiKey: '' },
    };
    users.push(demoUser);
    saveUsersStore(users);
  } else if (!demoUser.onboardingComplete) {
    demoUser.onboardingComplete = true;
    saveUsersStore(users);
  }

  // Seed only if demo account has no transactions yet
  const existingTx = getCollection(demoUser.id, 'transactions');
  if (existingTx.length === 0) {
    const dataset = buildDemoDataset();
    saveCollection(demoUser.id, 'transactions', dataset.transactions);
    saveCollection(demoUser.id, 'budgets', dataset.budgets);
    saveCollection(demoUser.id, 'recurring', dataset.recurringTransactions);
    saveCollection(demoUser.id, 'goals', dataset.savingsGoals);
  }

  return { token: demoUser.id, user: demoUser };
};

export const apiResetDemoData = async (): Promise<void> => {
  const userId = getCurrentUserId();
  const dataset = buildDemoDataset();
  saveCollection(userId, 'transactions', dataset.transactions);
  saveCollection(userId, 'budgets', dataset.budgets);
  saveCollection(userId, 'recurring', dataset.recurringTransactions);
  saveCollection(userId, 'goals', dataset.savingsGoals);
};

export const apiClearUserData = async (): Promise<void> => {
  const userId = getCurrentUserId();
  saveCollection(userId, 'transactions', []);
  saveCollection(userId, 'budgets', []);
  saveCollection(userId, 'recurring', []);
  saveCollection(userId, 'goals', []);
};

export const apiGetMe = async (): Promise<{ user: AuthUser }> => {
  const userId = getToken();
  if (!userId) throw new Error('Not authenticated.');
  const users = getUsersStore();
  const user = users.find(u => u.id === userId);
  if (!user) throw new Error('User not found.');
  return { user };
};

export const apiUpdateMe = async (
  updates: Partial<Omit<AuthUser, 'settings'>> & { settings?: Partial<NonNullable<AuthUser['settings']>> }
): Promise<{ user: AuthUser }> => {
  const userId = getToken();
  if (!userId) throw new Error('Not authenticated.');
  const users = getUsersStore();
  const idx = users.findIndex(u => u.id === userId);
  if (idx === -1) throw new Error('User not found.');

  const current = users[idx];
  const mergedSettings = updates.settings
    ? {
        theme: current.settings?.theme ?? 'light',
        notificationsEnabled: current.settings?.notificationsEnabled ?? true,
        geminiApiKey: current.settings?.geminiApiKey ?? '',
        ...updates.settings,
      }
    : current.settings;

  users[idx] = {
    ...current,
    ...updates,
    settings: mergedSettings,
  };
  saveUsersStore(users);
  return { user: users[idx] };
};

// ─── Generic CRUD helpers for per-user collections ────────────────────────────
function getCollection<T extends { id: string }>(userId: string, collection: string): T[] {
  return getLS<T[]>(userDataKey(userId, collection), []);
}

function saveCollection<T>(userId: string, collection: string, items: T[]): void {
  setLS(userDataKey(userId, collection), items);
}

function getCurrentUserId(): string {
  const id = getToken();
  if (!id) throw new Error('Not authenticated.');
  return id;
}

// ─── Transactions ─────────────────────────────────────────────────────────────
export const apiGetTransactions = async (): Promise<{ transactions: unknown[] }> => {
  const userId = getCurrentUserId();
  return { transactions: getCollection(userId, 'transactions') };
};

export const apiCreateTransaction = async (tx: unknown): Promise<{ transaction: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string; createdAt?: string; updatedAt?: string }>(userId, 'transactions');
  const item = { ...(tx as object), createdAt: now(), updatedAt: now() } as { id: string; createdAt: string; updatedAt: string };
  if (!item.id) (item as Record<string, unknown>).id = uid();
  items.unshift(item as { id: string; createdAt: string; updatedAt: string });
  saveCollection(userId, 'transactions', items);
  return { transaction: item };
};

export const apiUpdateTransaction = async (id: string, tx: unknown): Promise<{ transaction: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string; updatedAt?: string }>(userId, 'transactions');
  const idx = items.findIndex(i => i.id === id);
  if (idx !== -1) {
    items[idx] = { ...(tx as object), id, updatedAt: now() } as { id: string; updatedAt: string };
    saveCollection(userId, 'transactions', items);
    return { transaction: items[idx] };
  }
  throw new Error('Transaction not found.');
};

export const apiDeleteTransaction = async (id: string): Promise<{ success: boolean }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'transactions').filter(i => i.id !== id);
  saveCollection(userId, 'transactions', items);
  return { success: true };
};

export const apiDeleteTransactionsBulk = async (ids: string[]): Promise<{ success: boolean }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'transactions').filter(i => !ids.includes(i.id));
  saveCollection(userId, 'transactions', items);
  return { success: true };
};

// ─── Budgets ──────────────────────────────────────────────────────────────────
export const apiGetBudgets = async (): Promise<{ budgets: unknown[] }> => {
  const userId = getCurrentUserId();
  return { budgets: getCollection(userId, 'budgets') };
};

export const apiSaveBudget = async (budget: unknown): Promise<{ budget: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'budgets');
  const b = budget as { id: string };
  if (!b.id) (b as Record<string, unknown>).id = uid();
  const idx = items.findIndex(i => i.id === b.id);
  if (idx !== -1) items[idx] = b;
  else items.push(b);
  saveCollection(userId, 'budgets', items);
  return { budget: b };
};

export const apiDeleteBudget = async (id: string): Promise<{ success: boolean }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'budgets').filter(i => i.id !== id);
  saveCollection(userId, 'budgets', items);
  return { success: true };
};

// ─── Recurring ────────────────────────────────────────────────────────────────
export const apiGetRecurring = async (): Promise<{ recurring: unknown[] }> => {
  const userId = getCurrentUserId();
  return { recurring: getCollection(userId, 'recurring') };
};

export const apiCreateRecurring = async (r: unknown): Promise<{ recurring: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'recurring');
  const item = r as { id: string };
  if (!item.id) (item as Record<string, unknown>).id = uid();
  items.push(item);
  saveCollection(userId, 'recurring', items);
  return { recurring: item };
};

export const apiUpdateRecurring = async (id: string, r: unknown): Promise<{ recurring: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'recurring');
  const idx = items.findIndex(i => i.id === id);
  if (idx !== -1) {
    items[idx] = { ...(r as object), id } as { id: string };
    saveCollection(userId, 'recurring', items);
    return { recurring: items[idx] };
  }
  throw new Error('Recurring not found.');
};

export const apiDeleteRecurring = async (id: string): Promise<{ success: boolean }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'recurring').filter(i => i.id !== id);
  saveCollection(userId, 'recurring', items);
  return { success: true };
};

// ─── Savings Goals ────────────────────────────────────────────────────────────
export const apiGetGoals = async (): Promise<{ goals: unknown[] }> => {
  const userId = getCurrentUserId();
  return { goals: getCollection(userId, 'goals') };
};

export const apiCreateGoal = async (goal: unknown): Promise<{ goal: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'goals');
  const g = goal as { id: string };
  if (!g.id) (g as Record<string, unknown>).id = uid();
  items.push(g);
  saveCollection(userId, 'goals', items);
  return { goal: g };
};

export const apiUpdateGoal = async (id: string, goal: unknown): Promise<{ goal: unknown }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'goals');
  const idx = items.findIndex(i => i.id === id);
  if (idx !== -1) {
    items[idx] = { ...(goal as object), id } as { id: string };
    saveCollection(userId, 'goals', items);
    return { goal: items[idx] };
  }
  throw new Error('Goal not found.');
};

export const apiDeleteGoal = async (id: string): Promise<{ success: boolean }> => {
  const userId = getCurrentUserId();
  const items = getCollection<{ id: string }>(userId, 'goals').filter(i => i.id !== id);
  saveCollection(userId, 'goals', items);
  return { success: true };
};
