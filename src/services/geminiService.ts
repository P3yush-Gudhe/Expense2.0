/**
 * geminiService.ts
 *
 * Core AI service calling server-side /api/ai/generate (using @google/genai + gemini-4-hydrogen).
 * All prompts are built from pre-computed FinancialContext summaries —
 * never from raw transaction arrays.
 */

import type { FinancialContext } from './financialAnalyzer';

// ─── Types ────────────────────────────────────────────────────────────────────
export type InsightType =
  | 'spending_insights'
  | 'health_score'
  | 'budget_recommendations'
  | 'savings_suggestions'
  | 'weekly_review'
  | 'overspending_alerts'
  | 'category_analysis'
  | 'monthly_report'
  | 'yearly_report'
  | 'personalized_tips'
  | 'unusual_transactions';

export interface HealthScore {
  score: number;         // 0 – 100
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  label: string;
  breakdown: { aspect: string; score: number; comment: string }[];
  summary: string;
}

export interface SpendingInsight {
  type: 'positive' | 'warning' | 'neutral' | 'tip';
  title: string;
  description: string;
  actionable?: string;
}

export interface BudgetRecommendation {
  category: string;
  suggestedLimit: number;
  currentLimit?: number;
  reason: string;
}

export interface AIInsightResult {
  type: InsightType;
  title: string;
  generatedAt: string;
  data: unknown;
  raw?: string;
}

export interface GeminiServiceOptions {
  apiKey?: string;
}

export interface AIInsightsBundle {
  healthScore: HealthScore | null;
  spendingInsights: SpendingInsight[];
  budgetRecommendations: BudgetRecommendation[];
  savingsSuggestions: string[];
  weeklyReview: string;
  overspendingAlerts: string[];
  categoryAnalysis: string;
  personalizedTips: string[];
  unusualTransactionsExplanation: string | null;
  generatedAt: string;
  fromCache: boolean;
}

// ─── Cache Helpers ────────────────────────────────────────────────────────────
const CACHE_VERSION = 'v2';

function contextFingerprint(ctx: FinancialContext): string {
  return `${ctx.totalTransactionCount}_${Math.round(ctx.totalExpenses)}_${ctx.budgetStatuses.length}_${ctx.currency}`;
}

function cacheKey(userId: string, type: InsightType, ttl: 'hourly' | 'daily', fingerprint: string): string {
  const now = new Date();
  const suffix = ttl === 'daily'
    ? `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`
    : `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}-${Math.floor(now.getHours() / 4)}`;
  return `finpilot_ai_${CACHE_VERSION}_${userId}_${type}_${fingerprint}_${suffix}`;
}

function readCache<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const { data, expiry } = JSON.parse(raw);
    if (Date.now() > expiry) {
      localStorage.removeItem(key);
      return null;
    }
    return data as T;
  } catch {
    return null;
  }
}

function writeCache<T>(key: string, data: T, ttlMs: number) {
  try {
    localStorage.setItem(key, JSON.stringify({ data, expiry: Date.now() + ttlMs }));
  } catch {
    /* storage full — skip */
  }
}

export function clearInsightsCache(userId?: string) {
  try {
    const prefix = userId ? `finpilot_ai_${CACHE_VERSION}_${userId}_` : `finpilot_ai_${CACHE_VERSION}_`;
    const bundlePrefix = userId ? `finpilot_ai_bundle_${CACHE_VERSION}_${userId}_` : `finpilot_ai_bundle_${CACHE_VERSION}_`;
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && (k.startsWith(prefix) || k.startsWith(bundlePrefix))) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    /* ignore */
  }
}

// ─── Response Sanitizers ──────────────────────────────────────────────────────
const VALID_GRADES = new Set<HealthScore['grade']>(['A', 'B', 'C', 'D', 'F']);
const VALID_INSIGHT_TYPES = new Set<SpendingInsight['type']>(['positive', 'warning', 'neutral', 'tip']);

function extractJSONPayload(text: string): unknown {
  const cleaned = text.replace(/```json\n?/gi, '').replace(/```\n?/g, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    // Attempt to locate outermost JSON object or array if model added wrapper text
    const objStart = cleaned.indexOf('{');
    const arrStart = cleaned.indexOf('[');
    const useObj = objStart !== -1 && (arrStart === -1 || objStart < arrStart);
    const start = useObj ? objStart : arrStart;
    const end = useObj ? cleaned.lastIndexOf('}') : cleaned.lastIndexOf(']');
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error('Malformed JSON');
  }
}

function sanitizeHealthScore(raw: unknown): HealthScore {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawScore = Number(obj.score);
  const score = Number.isFinite(rawScore) ? Math.min(100, Math.max(0, Math.round(rawScore))) : 0;

  const rawGrade = typeof obj.grade === 'string' ? obj.grade.toUpperCase().trim() : '';
  const inferredGrade: HealthScore['grade'] =
    score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';
  const grade = VALID_GRADES.has(rawGrade as HealthScore['grade'])
    ? (rawGrade as HealthScore['grade'])
    : inferredGrade;

  const label = typeof obj.label === 'string' && obj.label.trim()
    ? obj.label.trim()
    : score >= 80 ? 'Good' : score >= 55 ? 'Fair' : 'Needs Improvement';

  const breakdown = Array.isArray(obj.breakdown)
    ? obj.breakdown
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item) => {
          const itemScore = Number(item.score);
          return {
            aspect: typeof item.aspect === 'string' && item.aspect.trim() ? item.aspect.trim() : 'Metric',
            score: Number.isFinite(itemScore) ? Math.min(25, Math.max(0, Math.round(itemScore))) : 0,
            comment: typeof item.comment === 'string' ? item.comment.trim() : '',
          };
        })
        .slice(0, 6)
    : [];

  const summary = typeof obj.summary === 'string' && obj.summary.trim()
    ? obj.summary.trim()
    : 'Review your spending breakdown and monthly savings rate to improve your score.';

  return { score, grade, label, breakdown, summary };
}

function sanitizeSpendingInsights(raw: unknown): SpendingInsight[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const rawType = typeof item.type === 'string' ? item.type.toLowerCase().trim() : 'neutral';
      const type = VALID_INSIGHT_TYPES.has(rawType as SpendingInsight['type'])
        ? (rawType as SpendingInsight['type'])
        : 'neutral';
      const title = typeof item.title === 'string' ? item.title.trim() : '';
      const description = typeof item.description === 'string' ? item.description.trim() : '';
      const actionable = typeof item.actionable === 'string' && item.actionable.trim()
        ? item.actionable.trim()
        : undefined;
      return { type, title, description, actionable };
    })
    .filter((item) => item.title.length > 0 && item.description.length > 0)
    .slice(0, 8);
}

function sanitizeBudgetRecommendations(raw: unknown): BudgetRecommendation[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => {
      const category = typeof item.category === 'string' ? item.category.trim() : '';
      const suggested = Number(item.suggestedLimit);
      const current = item.currentLimit != null ? Number(item.currentLimit) : undefined;
      const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
      return {
        category,
        suggestedLimit: Number.isFinite(suggested) && suggested > 0 ? Math.round(suggested) : 0,
        currentLimit: current !== undefined && Number.isFinite(current) && current > 0 ? Math.round(current) : undefined,
        reason: reason || 'Suggested based on your recent spending patterns.',
      };
    })
    .filter((item) => item.category.length > 0 && item.suggestedLimit > 0)
    .slice(0, 8);
}

function sanitizeStringArray(raw: unknown, maxItems = 8): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, maxItems);
}

// ─── Prompt Builders ──────────────────────────────────────────────────────────
function buildContextBlock(ctx: FinancialContext): string {
  const c = ctx.currency;
  const trend = ctx.monthlyTrend.map(m =>
    `${m.label}: Income=${c}${m.income}, Expenses=${c}${m.expenses}, Savings=${c}${m.savings}`
  ).join(' | ');

  const cats = ctx.categoryBreakdown.slice(0, 8).map(cat =>
    `${cat.category}=${c}${cat.spent}(${cat.percentage}%)`
  ).join(', ');

  const budgets = ctx.budgetStatuses.map(b =>
    `${b.category}: limit=${c}${b.limit}, spent=${c}${b.spent}(${b.usagePercent}%)${b.isOverBudget ? ' [OVER]' : ''}`
  ).join('; ');

  const unusual = ctx.unusualTransactions.length > 0
    ? ctx.unusualTransactions.map(u => `${u.category} ${c}${u.amount} on ${u.date} (${u.reason})`).join('; ')
    : 'None detected';

  return `
=== USER FINANCIAL CONTEXT (${ctx.currentMonthLabel}) ===
Currency: ${c}
Total Income: ${c}${ctx.totalIncome} | Total Expenses: ${c}${ctx.totalExpenses} | Net Balance: ${c}${ctx.netBalance}
Savings Rate: ${ctx.savingsRate}%

Current Month (${ctx.currentMonthLabel}):
  Income: ${c}${ctx.currentMonthIncome}, Expenses: ${c}${ctx.currentMonthExpenses}, Savings: ${c}${ctx.currentMonthSavings}
Previous Month (${ctx.prevMonthLabel}):
  Income: ${c}${ctx.prevMonthIncome}, Expenses: ${c}${ctx.prevMonthExpenses}, Savings: ${c}${ctx.prevMonthSavings}
Year-to-Date:
  Income: ${c}${ctx.ytdIncome}, Expenses: ${c}${ctx.ytdExpenses}, Savings: ${c}${ctx.ytdSavings}

6-Month Trend: ${trend}

Top Expense Categories: ${cats || 'No expenses yet'}

Budget Status (this month): ${budgets || 'No budgets set'}
Total Budget: ${c}${ctx.totalBudgetLimit}, Spent: ${c}${ctx.totalBudgetSpent} (${ctx.budgetUsagePercent}%)

Unusual Transactions: ${unusual}

Payment Methods: ${Object.entries(ctx.paymentMethodBreakdown).map(([k, v]) => `${k}=${c}${v}`).join(', ') || 'None'}
Largest this month: ${ctx.largestExpenseThisMonth ? `${ctx.largestExpenseThisMonth.category} ${c}${ctx.largestExpenseThisMonth.amount}` : 'None'}
Transactions: ${ctx.totalTransactionCount} total (${ctx.incomeTransactionCount} income, ${ctx.expenseTransactionCount} expenses)
Data range: ${ctx.dataRangeStart ?? 'N/A'} to ${ctx.dataRangeEnd ?? 'N/A'}
=== END CONTEXT ===`.trim();
}

// ─── Gemini Service Class ─────────────────────────────────────────────────────
export class GeminiService {
  private apiKey: string;

  constructor(options: GeminiServiceOptions) {
    this.apiKey = options.apiKey || '';
  }

  private async generate(prompt: string, jsonMode = false): Promise<string> {
    const response = await fetch('/api/ai/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        jsonMode,
        apiKey: this.apiKey || undefined,
      }),
    });

    const data = (await response.json()) as { text?: string; error?: string };
    if (!response.ok) {
      if (data.error === 'NO_API_KEY') throw new Error('NO_API_KEY');
      throw new Error(data.error || `Request failed with status ${response.status}`);
    }
    return data.text ?? '';
  }

  private parseJSON<T>(text: string, sanitizer: (raw: unknown) => T, fallback: T): T {
    try {
      const raw = extractJSONPayload(text);
      return sanitizer(raw);
    } catch {
      return fallback;
    }
  }

  // ─── Health Score ──────────────────────────────────────────────────────────
  async getHealthScore(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<HealthScore> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'health_score', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<HealthScore>(key);
      if (cached) return sanitizeHealthScore(cached);
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

You are a financial health expert. Analyze the user's financial data above and return ONLY a valid JSON object (no markdown, no extra text) with this exact structure:
{
  "score": <integer 0-100>,
  "grade": "<A|B|C|D|F>",
  "label": "<one of: Excellent|Good|Fair|Needs Improvement|Critical>",
  "breakdown": [
    {"aspect": "Savings Rate", "score": <0-25>, "comment": "<brief observation>"},
    {"aspect": "Budget Adherence", "score": <0-25>, "comment": "<brief observation>"},
    {"aspect": "Expense Control", "score": <0-25>, "comment": "<brief observation>"},
    {"aspect": "Income Stability", "score": <0-25>, "comment": "<brief observation>"}
  ],
  "summary": "<2-3 sentences of actionable financial health commentary>"
}

Rules: Score must be mathematically consistent with breakdown scores summed. Use ONLY the data provided — do not fabricate numbers. If no data, score = 0.`;

    const fallback: HealthScore = {
      score: 0,
      grade: 'F',
      label: 'Unavailable',
      breakdown: [],
      summary: 'Unable to parse health score details right now.',
    };

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, sanitizeHealthScore, fallback);
    if (result.score > 0 || result.breakdown.length > 0) {
      writeCache(key, result, 24 * 60 * 60 * 1000);
    }
    return result;
  }

  // ─── Spending Insights ─────────────────────────────────────────────────────
  async getSpendingInsights(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<SpendingInsight[]> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'spending_insights', 'hourly', fp);
    if (!forceRefresh) {
      const cached = readCache<SpendingInsight[]>(key);
      if (cached) return sanitizeSpendingInsights(cached);
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

You are a personal finance advisor. Analyze the user's spending data above and return ONLY a valid JSON array (no markdown) of 4-6 spending insights:
[
  {
    "type": "<positive|warning|neutral|tip>",
    "title": "<concise title, max 8 words>",
    "description": "<2 sentences based strictly on the data above>",
    "actionable": "<specific action the user can take, or null>"
  }
]

Rules: Only use numbers from the context. Do not fabricate data. Each insight must be specific to this user's actual numbers.`;

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, sanitizeSpendingInsights, []);
    if (result.length > 0) {
      writeCache(key, result, 4 * 60 * 60 * 1000);
    }
    return result;
  }

  // ─── Budget Recommendations ────────────────────────────────────────────────
  async getBudgetRecommendations(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<BudgetRecommendation[]> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'budget_recommendations', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<BudgetRecommendation[]>(key);
      if (cached) return sanitizeBudgetRecommendations(cached);
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

You are a budgeting expert. Based strictly on this user's spending history, return ONLY a valid JSON array of budget recommendations (no markdown):
[
  {
    "category": "<one of: Food|Transport|Shopping|Entertainment|Health|Education|Bills|Rent|Travel|Groceries|Personal|Miscellaneous|Other>",
    "suggestedLimit": <positive integer>,
    "currentLimit": <number or null>,
    "reason": "<one sentence explanation using actual data>"
  }
]

Use the 50/30/20 rule as guidance. Recommend limits for the top 4-6 spending categories only. Base amounts on their actual spending history.`;

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, sanitizeBudgetRecommendations, []);
    if (result.length > 0) {
      writeCache(key, result, 24 * 60 * 60 * 1000);
    }
    return result;
  }

  // ─── Savings Suggestions ───────────────────────────────────────────────────
  async getSavingsSuggestions(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string[]> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'savings_suggestions', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<string[]>(key);
      if (cached) return sanitizeStringArray(cached);
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Based on this user's financial data, return ONLY a valid JSON array of 5 concrete savings suggestions (no markdown). Each string should be one actionable sentence specific to their data, with actual numbers where relevant:
["suggestion1", "suggestion2", "suggestion3", "suggestion4", "suggestion5"]`;

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, (r) => sanitizeStringArray(r, 6), []);
    if (result.length > 0) {
      writeCache(key, result, 24 * 60 * 60 * 1000);
    }
    return result;
  }

  // ─── Weekly Review ─────────────────────────────────────────────────────────
  async getWeeklyReview(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'weekly_review', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<string>(key);
      if (cached) return cached;
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Write a concise weekly financial review for this user in 3-4 sentences. Be specific with numbers from the data. Mention what went well and what needs attention. Return plain text only, no markdown or JSON.`;

    const text = (await this.generate(prompt, false)).trim();
    if (text) {
      writeCache(key, text, 24 * 60 * 60 * 1000);
    }
    return text;
  }

  // ─── Overspending Alerts ───────────────────────────────────────────────────
  async getOverspendingAlerts(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string[]> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'overspending_alerts', 'hourly', fp);
    if (!forceRefresh) {
      const cached = readCache<string[]>(key);
      if (cached) return sanitizeStringArray(cached);
    }

    if (ctx.budgetStatuses.length === 0 && ctx.totalExpenses === 0) return [];

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Identify any overspending issues based strictly on the data above. Return ONLY a JSON array of alert strings (no markdown). Each alert should be one specific, actionable sentence with actual numbers. If no overspending, return []:
["alert1", "alert2"]`;

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, (r) => sanitizeStringArray(r, 6), []);
    writeCache(key, result, 4 * 60 * 60 * 1000);
    return result;
  }

  // ─── Category Analysis ─────────────────────────────────────────────────────
  async getCategoryAnalysis(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'category_analysis', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<string>(key);
      if (cached) return cached;
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Write a 3-4 sentence analysis of this user's category-wise spending. Mention the top 3 categories by amount, any imbalances, and one specific suggestion. Use actual numbers. Return plain text only.`;

    const text = (await this.generate(prompt, false)).trim();
    if (text) {
      writeCache(key, text, 24 * 60 * 60 * 1000);
    }
    return text;
  }

  // ─── Personalized Tips ─────────────────────────────────────────────────────
  async getPersonalizedTips(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string[]> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'personalized_tips', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<string[]>(key);
      if (cached) return sanitizeStringArray(cached);
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Generate 5 highly personalized financial tips for this specific user based strictly on their data. Return ONLY a JSON array of strings (no markdown). Each tip should reference their actual spending patterns and be immediately actionable:
["tip1", "tip2", "tip3", "tip4", "tip5"]`;

    const text = await this.generate(prompt, true);
    const result = this.parseJSON(text, (r) => sanitizeStringArray(r, 6), []);
    if (result.length > 0) {
      writeCache(key, result, 24 * 60 * 60 * 1000);
    }
    return result;
  }

  // ─── Unusual Transactions Explanation ─────────────────────────────────────
  async explainUnusualTransactions(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<string | null> {
    if (ctx.unusualTransactions.length === 0) return null;

    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'unusual_transactions', 'daily', fp);
    if (!forceRefresh) {
      const cached = readCache<string>(key);
      if (cached) return cached;
    }

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

The user has ${ctx.unusualTransactions.length} unusual transaction(s) listed above. Write a 2-3 sentence explanation of what these anomalies mean and what the user should watch out for. Be specific with the data. Return plain text only.`;

    const text = (await this.generate(prompt, false)).trim();
    if (text) {
      writeCache(key, text, 24 * 60 * 60 * 1000);
    }
    return text || null;
  }

  // ─── Monthly Report ────────────────────────────────────────────────────────
  async getMonthlyReport(ctx: FinancialContext, userId: string): Promise<string> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'monthly_report', 'daily', fp);
    const cached = readCache<string>(key);
    if (cached) return cached;

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Generate a comprehensive monthly financial report for ${ctx.currentMonthLabel} in 5-7 sentences. Structure it as: 1) Overview of income and expenses, 2) Category highlights, 3) Budget performance, 4) Comparison with last month, 5) Recommendations for next month. Use exact numbers. Return plain text, no markdown.`;

    const text = (await this.generate(prompt, false)).trim();
    if (text) {
      writeCache(key, text, 24 * 60 * 60 * 1000);
    }
    return text || 'Monthly report unavailable. Please try again.';
  }

  // ─── Yearly Report ─────────────────────────────────────────────────────────
  async getYearlyReport(ctx: FinancialContext, userId: string): Promise<string> {
    const fp = contextFingerprint(ctx);
    const key = cacheKey(userId, 'yearly_report', 'daily', fp);
    const cached = readCache<string>(key);
    if (cached) return cached;

    const contextBlock = buildContextBlock(ctx);
    const prompt = `${contextBlock}

Generate a year-to-date financial summary in 5-6 sentences. Cover: total income and expenses, savings achieved, spending trends across months, best and worst financial months, and goal-setting advice for the rest of the year. Use actual YTD numbers. Return plain text, no markdown.`;

    const text = (await this.generate(prompt, false)).trim();
    if (text) {
      writeCache(key, text, 24 * 60 * 60 * 1000);
    }
    return text || 'Yearly report unavailable. Please try again.';
  }

  // ─── Full Bundle (all insights in parallel) ────────────────────────────────
  async getInsightsBundle(ctx: FinancialContext, userId: string, forceRefresh = false): Promise<AIInsightsBundle> {
    if (ctx.totalTransactionCount === 0) {
      return {
        healthScore: null,
        spendingInsights: [],
        budgetRecommendations: [],
        savingsSuggestions: [],
        weeklyReview: '',
        overspendingAlerts: [],
        categoryAnalysis: '',
        personalizedTips: [],
        unusualTransactionsExplanation: null,
        generatedAt: new Date().toISOString(),
        fromCache: false,
      };
    }

    const fp = contextFingerprint(ctx);
    const bundleKey = `finpilot_ai_bundle_${CACHE_VERSION}_${userId}_${fp}_${new Date().toISOString().slice(0, 13)}`;

    if (forceRefresh) {
      clearInsightsCache(userId);
    } else {
      const cachedBundle = readCache<AIInsightsBundle>(bundleKey);
      if (cachedBundle) {
        return {
          healthScore: cachedBundle.healthScore ? sanitizeHealthScore(cachedBundle.healthScore) : null,
          spendingInsights: sanitizeSpendingInsights(cachedBundle.spendingInsights),
          budgetRecommendations: sanitizeBudgetRecommendations(cachedBundle.budgetRecommendations),
          savingsSuggestions: sanitizeStringArray(cachedBundle.savingsSuggestions),
          weeklyReview: typeof cachedBundle.weeklyReview === 'string' ? cachedBundle.weeklyReview : '',
          overspendingAlerts: sanitizeStringArray(cachedBundle.overspendingAlerts),
          categoryAnalysis: typeof cachedBundle.categoryAnalysis === 'string' ? cachedBundle.categoryAnalysis : '',
          personalizedTips: sanitizeStringArray(cachedBundle.personalizedTips),
          unusualTransactionsExplanation:
            typeof cachedBundle.unusualTransactionsExplanation === 'string'
              ? cachedBundle.unusualTransactionsExplanation
              : null,
          generatedAt: cachedBundle.generatedAt || new Date().toISOString(),
          fromCache: true,
        };
      }
    }

    const results = await Promise.allSettled([
      this.getHealthScore(ctx, userId, forceRefresh),
      this.getSpendingInsights(ctx, userId, forceRefresh),
      this.getBudgetRecommendations(ctx, userId, forceRefresh),
      this.getSavingsSuggestions(ctx, userId, forceRefresh),
      this.getWeeklyReview(ctx, userId, forceRefresh),
      this.getOverspendingAlerts(ctx, userId, forceRefresh),
      this.getCategoryAnalysis(ctx, userId, forceRefresh),
      this.getPersonalizedTips(ctx, userId, forceRefresh),
      this.explainUnusualTransactions(ctx, userId, forceRefresh),
    ]);

    const rejectedReasons = results
      .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
      .map((r) => (r.reason instanceof Error ? r.reason.message : String(r.reason)));

    if (rejectedReasons.some((msg) => msg === 'NO_API_KEY')) {
      throw new Error('NO_API_KEY');
    }

    // If every non-skipped task failed, propagate the error rather than rendering an empty shell
    const allFailed = results.every((r) => r.status === 'rejected');
    if (allFailed && rejectedReasons.length > 0) {
      throw new Error(rejectedReasons[0]);
    }

    const [
      healthScore,
      spendingInsights,
      budgetRecommendations,
      savingsSuggestions,
      weeklyReview,
      overspendingAlerts,
      categoryAnalysis,
      personalizedTips,
      unusualTransactionsExplanation,
    ] = results;

    const bundle: AIInsightsBundle = {
      healthScore: healthScore.status === 'fulfilled' ? healthScore.value : null,
      spendingInsights: spendingInsights.status === 'fulfilled' ? spendingInsights.value : [],
      budgetRecommendations: budgetRecommendations.status === 'fulfilled' ? budgetRecommendations.value : [],
      savingsSuggestions: savingsSuggestions.status === 'fulfilled' ? savingsSuggestions.value : [],
      weeklyReview: weeklyReview.status === 'fulfilled' ? weeklyReview.value : '',
      overspendingAlerts: overspendingAlerts.status === 'fulfilled' ? overspendingAlerts.value : [],
      categoryAnalysis: categoryAnalysis.status === 'fulfilled' ? categoryAnalysis.value : '',
      personalizedTips: personalizedTips.status === 'fulfilled' ? personalizedTips.value : [],
      unusualTransactionsExplanation: unusualTransactionsExplanation.status === 'fulfilled' ? unusualTransactionsExplanation.value : null,
      generatedAt: new Date().toISOString(),
      fromCache: false,
    };

    writeCache(bundleKey, bundle, 4 * 60 * 60 * 1000);
    return bundle;
  }
}

// ─── Singleton Factory ─────────────────────────────────────────────────────────
let serviceInstance: GeminiService | null = null;

export function getGeminiService(apiKeyOverride?: string): GeminiService {
  const key = apiKeyOverride
    || (typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_GEMINI_API_KEY ?? '') : '')
    || '';

  if (!serviceInstance || apiKeyOverride !== undefined) {
    serviceInstance = new GeminiService({ apiKey: key });
  }
  return serviceInstance;
}

export function resetGeminiService() {
  serviceInstance = null;
}
