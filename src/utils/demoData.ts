import type {
  Transaction,
  Budget,
  RecurringTransaction,
  SavingsGoal,
  Category,
  PaymentMethod,
} from '../types';

export interface DemoDataset {
  transactions: Transaction[];
  budgets: Budget[];
  recurringTransactions: RecurringTransaction[];
  savingsGoals: SavingsGoal[];
}

function isoDaysAgo(daysAgo: number, hour = 12): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

function isoDaysFromNow(daysFromNow: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(10, 0, 0, 0);
  return d.toISOString();
}

function tx(
  id: string,
  type: 'income' | 'expense',
  amount: number,
  category: Category,
  daysAgo: number,
  paymentMethod: PaymentMethod,
  note: string,
  tags?: string[],
  isRecurring?: boolean
): Transaction {
  const date = isoDaysAgo(daysAgo);
  return {
    id,
    type,
    amount,
    category,
    date,
    paymentMethod,
    note,
    tags,
    isRecurring,
    createdAt: date,
    updatedAt: date,
  };
}

export function buildDemoDataset(): DemoDataset {
  const now = new Date();
  const month = now.getMonth();
  const year = now.getFullYear();
  const dayOfMonth = now.getDate();

  // Current month day offsets (clamp so current-month entries always stay in the current month)
  const clampInCurrentMonth = (desiredDaysAgo: number) => Math.min(desiredDaysAgo, Math.max(0, dayOfMonth - 1));

  const transactions: Transaction[] = [
    // Current month income
    tx('demo-tx-inc-1', 'income', 92000, 'Salary', clampInCurrentMonth(Math.max(0, dayOfMonth - 1)), 'Net Banking', 'Monthly salary credit', ['salary']),
    tx('demo-tx-inc-2', 'income', 18500, 'Freelancing', clampInCurrentMonth(4), 'Net Banking', 'UI sprint consulting', ['freelance']),

    // Previous month & 2-month history
    tx('demo-tx-prev-1', 'income', 92000, 'Salary', 32, 'Net Banking', 'Previous month salary', ['salary']),
    tx('demo-tx-prev-2', 'income', 14000, 'Freelancing', 41, 'Net Banking', 'Design review retainer', ['freelance']),
    tx('demo-tx-prev-3', 'income', 88000, 'Salary', 62, 'Net Banking', 'Salary credit', ['salary']),

    // Current month expenses (calibrated for ~88% Food, ~112% Shopping, healthy Groceries/Transport/Bills)
    tx('demo-tx-cm-1', 'expense', 18000, 'Rent', clampInCurrentMonth(Math.max(0, dayOfMonth - 2)), 'Net Banking', 'Monthly apartment rent', ['housing'], true),
    tx('demo-tx-cm-2', 'expense', 2450, 'Bills', clampInCurrentMonth(3), 'UPI', 'Fiber internet & electricity', ['utilities'], true),
    tx('demo-tx-cm-3', 'expense', 3200, 'Groceries', clampInCurrentMonth(2), 'UPI', 'Fresh produce & pantry restock', ['home']),
    tx('demo-tx-cm-4', 'expense', 2400, 'Groceries', clampInCurrentMonth(6), 'Debit Card', 'Weekly supermarket run', ['home']),
    tx('demo-tx-cm-5', 'expense', 1850, 'Food', clampInCurrentMonth(1), 'UPI', 'Team lunch at Third Wave', ['dining']),
    tx('demo-tx-cm-6', 'expense', 1420, 'Food', clampInCurrentMonth(3), 'UPI', 'Swiggy dinner order', ['delivery']),
    tx('demo-tx-cm-7', 'expense', 2150, 'Food', clampInCurrentMonth(5), 'Credit Card', 'Weekend brunch', ['dining']),
    tx('demo-tx-cm-8', 'expense', 1680, 'Food', 0, 'UPI', 'Coffee & snacks today', ['coffee']),
    tx('demo-tx-cm-9', 'expense', 1750, 'Transport', clampInCurrentMonth(2), 'UPI', 'Metro card & Uber rides', ['commute']),
    tx('demo-tx-cm-10', 'expense', 950, 'Transport', 0, 'UPI', 'Airport cab share', ['commute']),
    tx('demo-tx-cm-11', 'expense', 6750, 'Shopping', clampInCurrentMonth(4), 'Credit Card', 'Noise-canceling headphones', ['tech', 'gear']),
    tx('demo-tx-cm-12', 'expense', 2250, 'Shopping', clampInCurrentMonth(1), 'Credit Card', 'Running shoes & apparel', ['fitness']),
    tx('demo-tx-cm-13', 'expense', 1350, 'Entertainment', clampInCurrentMonth(5), 'Credit Card', 'Movie tickets & streaming', ['weekend']),
    tx('demo-tx-cm-14', 'expense', 1600, 'Health', clampInCurrentMonth(3), 'UPI', 'Pharmacy & health checkup', ['wellness']),

    // Previous month & 60-day expenses
    tx('demo-tx-pm-1', 'expense', 18000, 'Rent', 33, 'Net Banking', 'Apartment rent', ['housing'], true),
    tx('demo-tx-pm-2', 'expense', 6200, 'Groceries', 30, 'UPI', 'Monthly groceries', ['home']),
    tx('demo-tx-pm-3', 'expense', 5800, 'Food', 28, 'UPI', 'Cafes & dining out', ['dining']),
    tx('demo-tx-pm-4', 'expense', 3100, 'Transport', 35, 'UPI', 'Fuel & cab rides', ['commute']),
    tx('demo-tx-pm-5', 'expense', 2600, 'Bills', 36, 'UPI', 'Electricity & mobile bills', ['utilities'], true),
    tx('demo-tx-pm-6', 'expense', 14800, 'Travel', 44, 'Credit Card', 'Weekend getaway flight & stay', ['travel']),
    tx('demo-tx-pm-7', 'expense', 4200, 'Shopping', 48, 'Credit Card', 'Home workspace lamp & desk mat', ['home']),
    tx('demo-tx-pm-8', 'expense', 1900, 'Entertainment', 51, 'Debit Card', 'Concert & streaming', ['music']),
    tx('demo-tx-pm-9', 'expense', 18000, 'Rent', 58, 'Net Banking', 'Apartment rent', ['housing'], true),
    tx('demo-tx-pm-10', 'expense', 5400, 'Food', 55, 'UPI', 'Dining & lunches', ['dining']),
    tx('demo-tx-pm-11', 'expense', 5900, 'Groceries', 54, 'UPI', 'Supermarket haul', ['home']),
    tx('demo-tx-pm-12', 'expense', 2800, 'Bills', 59, 'UPI', 'Utilities & broadband', ['utilities']),
  ];

  const budgets: Budget[] = [
    { id: 'demo-b-food', category: 'Food', limit: 8000, month, year, createdAt: isoDaysAgo(20) },
    { id: 'demo-b-shop', category: 'Shopping', limit: 8000, month, year, createdAt: isoDaysAgo(20) },
    { id: 'demo-b-groc', category: 'Groceries', limit: 9000, month, year, createdAt: isoDaysAgo(20) },
    { id: 'demo-b-trans', category: 'Transport', limit: 5000, month, year, createdAt: isoDaysAgo(20) },
    { id: 'demo-b-bills', category: 'Bills', limit: 4000, month, year, createdAt: isoDaysAgo(20) },
    { id: 'demo-b-ent', category: 'Entertainment', limit: 3500, month, year, createdAt: isoDaysAgo(20) },
  ];

  const recurringTransactions: RecurringTransaction[] = [
    {
      id: 'demo-rec-1',
      type: 'expense',
      amount: 18000,
      category: 'Rent',
      paymentMethod: 'Net Banking',
      note: 'Apartment Rent',
      frequency: 'monthly',
      startDate: isoDaysAgo(60),
      nextDueDate: isoDaysFromNow(5),
      isActive: true,
    },
    {
      id: 'demo-rec-2',
      type: 'expense',
      amount: 1199,
      category: 'Bills',
      paymentMethod: 'UPI',
      note: 'ACT Fiber Gigabit Internet',
      frequency: 'monthly',
      startDate: isoDaysAgo(45),
      nextDueDate: isoDaysFromNow(0), // due today!
      isActive: true,
    },
    {
      id: 'demo-rec-3',
      type: 'expense',
      amount: 649,
      category: 'Entertainment',
      paymentMethod: 'Credit Card',
      note: 'Streaming & Cloud Storage Bundle',
      frequency: 'monthly',
      startDate: isoDaysAgo(40),
      nextDueDate: isoDaysFromNow(2),
      isActive: true,
    },
    {
      id: 'demo-rec-4',
      type: 'expense',
      amount: 1500,
      category: 'Health',
      paymentMethod: 'UPI',
      note: 'CultFit Gym Membership',
      frequency: 'monthly',
      startDate: isoDaysAgo(30),
      nextDueDate: isoDaysFromNow(11),
      isActive: true,
    },
  ];

  const savingsGoals: SavingsGoal[] = [
    {
      id: 'demo-goal-1',
      name: 'Emergency Reserve',
      targetAmount: 200000,
      currentAmount: 135000,
      targetDate: isoDaysFromNow(180),
      createdAt: isoDaysAgo(90),
    },
    {
      id: 'demo-goal-2',
      name: 'Japan Autumn Trip',
      targetAmount: 150000,
      currentAmount: 62000,
      targetDate: isoDaysFromNow(270),
      createdAt: isoDaysAgo(45),
    },
  ];

  return { transactions, budgets, recurringTransactions, savingsGoals };
}
