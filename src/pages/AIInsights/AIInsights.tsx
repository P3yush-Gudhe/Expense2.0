import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { v4 as uuidv4 } from 'uuid';
import {
  Brain, Sparkles, RefreshCw, AlertTriangle, TrendingUp, TrendingDown,
  Target, Lightbulb, ShieldCheck, BarChart2, Calendar, FileText,
  AlertCircle, CheckCircle, Info, Settings, Zap, Lock, ChevronDown, ChevronUp, Check,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAIInsights } from '../../hooks/useAIInsights';
import { useFinance } from '../../context/FinanceContext';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/Toast/Toast';
import { formatCurrency } from '../../utils/formatters';
import { getGeminiService } from '../../services/geminiService';
import type { BudgetRecommendation } from '../../services/geminiService';
import { buildFinancialContext } from '../../services/financialAnalyzer';
import type { Category } from '../../types';
import styles from './AIInsights.module.css';

const VALID_BUDGET_CATEGORIES: Category[] = [
  'Food', 'Transport', 'Shopping', 'Entertainment', 'Health',
  'Education', 'Bills', 'Rent', 'Travel', 'Groceries', 'Personal',
  'Miscellaneous', 'Other',
];

function resolveCategory(raw: string): Category {
  const match = VALID_BUDGET_CATEGORIES.find(
    (c) => c.toLowerCase() === raw.trim().toLowerCase()
  );
  return match ?? 'Other';
}

// ─── Reusable sub-components ──────────────────────────────────────────────────

const SkeletonLine: React.FC<{ width?: string; height?: number }> = ({ width = '100%', height = 16 }) => (
  <div className="skeleton" style={{ width, height, borderRadius: 6, marginBottom: 6 }} />
);

const SkeletonCard: React.FC = () => (
  <div className={styles.card}>
    <SkeletonLine width="40%" height={14} />
    <SkeletonLine width="70%" height={22} />
    <SkeletonLine width="90%" />
    <SkeletonLine width="80%" />
    <SkeletonLine width="60%" />
  </div>
);

const ScoreRing: React.FC<{ score: number; grade: string; label: string }> = ({ score, grade, label }) => {
  const radius = 52;
  const circumference = radius * 2 * Math.PI;
  const clampedScore = Math.min(100, Math.max(0, score));
  const dashOffset = circumference - (clampedScore / 100) * circumference;
  const gradeColor = { A: '#10b981', B: '#3b82f6', C: '#f59e0b', D: '#f97316', F: '#ef4444' }[grade] ?? '#94a3b8';

  return (
    <div className={styles.scoreRingWrapper}>
      <svg width={130} height={130} className={styles.scoreRing}>
        <circle stroke="var(--surface-color)" strokeWidth="10" fill="none" r={radius} cx={65} cy={65} />
        <motion.circle
          stroke={gradeColor} strokeWidth="10" fill="none" r={radius} cx={65} cy={65}
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 1.2, ease: 'easeOut' }}
          strokeLinecap="round"
          style={{ transform: 'rotate(-90deg)', transformOrigin: '50% 50%' }}
        />
      </svg>
      <div className={styles.scoreCenter}>
        <span className={styles.scoreNumber} style={{ color: gradeColor }}>{clampedScore}</span>
        <span className={styles.scoreGrade} style={{ color: gradeColor }}>{grade}</span>
        <span className={styles.scoreLabel}>{label}</span>
      </div>
    </div>
  );
};

const InsightIcon: React.FC<{ type: string }> = ({ type }) => {
  const config: Record<string, { icon: React.FC<{ size: number; color?: string }>; color: string; bg: string }> = {
    positive: { icon: CheckCircle, color: '#10b981', bg: 'rgba(16,185,129,0.1)' },
    warning: { icon: AlertTriangle, color: '#f59e0b', bg: 'rgba(245,158,11,0.1)' },
    neutral: { icon: Info, color: '#3b82f6', bg: 'rgba(59,130,246,0.1)' },
    tip: { icon: Lightbulb, color: '#8b5cf6', bg: 'rgba(139,92,246,0.1)' },
  };
  const { icon: Icon, color, bg } = config[type] ?? config.neutral;
  return (
    <div style={{ width: 34, height: 34, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
      <Icon size={17} color={color} />
    </div>
  );
};

interface CollapsibleSectionProps { title: string; icon: React.ReactNode; count?: number; children: React.ReactNode; defaultOpen?: boolean }
const CollapsibleSection: React.FC<CollapsibleSectionProps> = ({ title, icon, count, children, defaultOpen = true }) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={styles.card}>
      <button className={styles.sectionHeader} onClick={() => setOpen(o => !o)}>
        <span className={styles.sectionTitle}>{icon}{title}{count != null && <span className={styles.badge}>{count}</span>}</span>
        {open ? <ChevronUp size={16} color="var(--text-muted)" /> : <ChevronDown size={16} color="var(--text-muted)" />}
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            style={{ overflow: 'hidden' }}
          >
            <div className={styles.sectionBody}>{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

// ─── Empty / No-key / No-data states ─────────────────────────────────────────
const NoKeyState: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className={styles.emptyState}>
      <div className={styles.emptyIcon}><Lock size={40} /></div>
      <h3>AI Key Required</h3>
      <p>No server Gemini key is configured yet. Add your Gemini API key in Settings to unlock AI-powered insights.</p>
      <button className={styles.primaryBtn} onClick={() => navigate('/settings')}>
        <Settings size={16} /> Go to Settings
      </button>
    </div>
  );
};

const NoDataState: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div className={styles.emptyState}>
      <div className={styles.emptyIcon}><Brain size={40} /></div>
      <h3>No data to analyze yet</h3>
      <p>Add at least one transaction and FinPilot AI will analyze your spending patterns and budgets.</p>
      <button className={styles.primaryBtn} onClick={() => navigate('/transactions')}>
        <Zap size={16} /> Add Transactions
      </button>
    </div>
  );
};

const ErrorState: React.FC<{ message: string; onRetry: () => void; retryCount: number }> = ({ message, onRetry, retryCount }) => (
  <div className={styles.errorState}>
    <AlertCircle size={32} color="#ef4444" />
    <h3>Analysis failed</h3>
    <p>{message}</p>
    <button className={styles.retryBtn} onClick={onRetry} disabled={retryCount >= 3}>
      <RefreshCw size={15} /> {retryCount >= 3 ? 'Max retries reached' : 'Try Again'}
    </button>
  </div>
);

// ─── Main Page ────────────────────────────────────────────────────────────────
const AIInsights: React.FC = () => {
  const { state, saveBudget, getBudgetByCategory } = useFinance();
  const { user } = useAuth();
  const { showToast } = useToast();
  const { insights, status, error, retryCount, refresh, retry, fromCache } = useAIInsights();
  const [activeReport, setActiveReport] = useState<'monthly' | 'yearly' | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportText, setReportText] = useState('');
  const [applyingCategory, setApplyingCategory] = useState<string | null>(null);
  const [appliedCategories, setAppliedCategories] = useState<Record<string, boolean>>({});

  const currency = state.settings.currency;

  const generateReport = async (type: 'monthly' | 'yearly') => {
    const apiKey = state.settings.geminiApiKey || import.meta.env.VITE_GEMINI_API_KEY || '';
    const userId = user?.id ?? 'user';
    setActiveReport(type);
    setReportLoading(true);
    setReportText('');
    try {
      const ctx = buildFinancialContext(state.transactions, state.budgets, currency);
      const svc = getGeminiService(apiKey || undefined);
      const text = type === 'monthly'
        ? await svc.getMonthlyReport(ctx, userId)
        : await svc.getYearlyReport(ctx, userId);
      setReportText(text);
    } catch {
      setReportText('Failed to generate report. Please try again.');
    } finally {
      setReportLoading(false);
    }
  };

  const handleApplyBudget = async (rec: BudgetRecommendation) => {
    const category = resolveCategory(rec.category);
    const limit = Math.max(1, Math.round(rec.suggestedLimit));
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

    // Reuse existing current-month budget for this category if present
    const existing =
      state.budgets.find(
        (b) => b.category === category && b.month === currentMonth && b.year === currentYear
      ) ?? getBudgetByCategory(category);

    setApplyingCategory(rec.category);
    try {
      await saveBudget({
        id: existing?.id ?? uuidv4(),
        category,
        limit,
        month: currentMonth,
        year: currentYear,
        createdAt: existing?.createdAt ?? now.toISOString(),
      });
      setAppliedCategories((prev) => ({ ...prev, [rec.category]: true }));
      showToast(`Applied ${formatCurrency(limit, currency)} monthly budget for ${category}`, 'success');
    } catch {
      showToast(`Failed to save budget for ${category}`, 'error');
    } finally {
      setApplyingCategory(null);
    }
  };

  return (
    <div className={styles.page}>
      {/* Header */}
      <div className={styles.pageHeader}>
        <div className={styles.titleRow}>
          <div className={styles.titleIcon}><Brain size={24} color="#fff" /></div>
          <div>
            <h1 className={styles.title}>AI Insights</h1>
            <p className={styles.subtitle}>
              Powered by Gemini · Analyzing {state.transactions.length} transaction{state.transactions.length !== 1 ? 's' : ''}
              {fromCache && <span className={styles.cachePill}>Cached</span>}
            </p>
          </div>
        </div>
        {status === 'success' && (
          <button className={styles.refreshBtn} onClick={refresh}>
            <RefreshCw size={15} /> Refresh
          </button>
        )}
      </div>

      {/* States */}
      {status === 'no_key' && <NoKeyState />}
      {status === 'no_data' && <NoDataState />}
      {status === 'error' && <ErrorState message={error} onRetry={retry} retryCount={retryCount} />}

      {/* Loading Skeletons */}
      {status === 'loading' && (
        <div className={styles.grid}>
          {Array.from({ length: 6 }).map((_, i) => <SkeletonCard key={i} />)}
        </div>
      )}

      {/* Insights Content */}
      {status === 'success' && (
        <div className={styles.insightsLayout}>
          <div className={styles.mainCol}>

            {/* ─── Health Score ─────────────────────────────────────────────── */}
            {insights.healthScore && (
              <motion.div className={`${styles.card} ${styles.healthCard}`} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
                <div className={styles.cardLabel}><ShieldCheck size={15} /> Financial Health Score</div>
                <div className={styles.healthLayout}>
                  <ScoreRing score={insights.healthScore.score} grade={insights.healthScore.grade} label={insights.healthScore.label} />
                  <div className={styles.healthBreakdown}>
                    {insights.healthScore.breakdown.map((b, idx) => (
                      <div className={styles.breakdownItem} key={`${b.aspect}-${idx}`}>
                        <div className={styles.breakdownHeader}>
                          <span className={styles.breakdownAspect}>{b.aspect}</span>
                          <span className={styles.breakdownScore}>{b.score}/25</span>
                        </div>
                        <div className={styles.breakdownBar}>
                          <motion.div
                            className={styles.breakdownFill}
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.min(100, Math.max(0, (b.score / 25) * 100))}%` }}
                            transition={{ duration: 0.8, delay: 0.2 }}
                          />
                        </div>
                        {b.comment && <p className={styles.breakdownComment}>{b.comment}</p>}
                      </div>
                    ))}
                  </div>
                </div>
                {insights.healthScore.summary && (
                  <p className={styles.healthSummary}>{insights.healthScore.summary}</p>
                )}
              </motion.div>
            )}

            {/* ─── Spending Insights ────────────────────────────────────────── */}
            {insights.spendingInsights.length > 0 && (
              <CollapsibleSection title="Spending Insights" icon={<TrendingUp size={16} />} count={insights.spendingInsights.length}>
                {insights.spendingInsights.map((ins, i) => (
                  <motion.div
                    key={i}
                    className={styles.insightItem}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.08 }}
                  >
                    <InsightIcon type={ins.type} />
                    <div className={styles.insightContent}>
                      <span className={styles.insightTitle}>{ins.title}</span>
                      <p className={styles.insightDesc}>{ins.description}</p>
                      {ins.actionable && (
                        <div className={styles.actionableBox}>
                          <Zap size={12} /> {ins.actionable}
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </CollapsibleSection>
            )}

            {/* ─── Overspending Alerts ──────────────────────────────────────── */}
            {insights.overspendingAlerts.length > 0 && (
              <CollapsibleSection title="Overspending Alerts" icon={<AlertTriangle size={16} color="#f59e0b" />} count={insights.overspendingAlerts.length}>
                {insights.overspendingAlerts.map((alert, i) => (
                  <div key={i} className={styles.alertItem}>
                    <AlertCircle size={15} color="#ef4444" style={{ flexShrink: 0, marginTop: 2 }} />
                    <p>{alert}</p>
                  </div>
                ))}
              </CollapsibleSection>
            )}

            {/* ─── Budget Recommendations ───────────────────────────────────── */}
            {insights.budgetRecommendations.length > 0 && (
              <CollapsibleSection title="Budget Recommendations" icon={<Target size={16} />} count={insights.budgetRecommendations.length}>
                <div className={styles.budgetGrid}>
                  {insights.budgetRecommendations.map((rec, i) => {
                    const resolvedCat = resolveCategory(rec.category);
                    const now = new Date();
                    const existing = state.budgets.find(
                      (b) => b.category === resolvedCat && b.month === now.getMonth() && b.year === now.getFullYear()
                    );
                    const isAlreadyApplied = Boolean(
                      appliedCategories[rec.category] ||
                      (existing && Math.round(existing.limit) === Math.round(rec.suggestedLimit))
                    );
                    const isApplying = applyingCategory === rec.category;

                    return (
                      <div key={`${rec.category}-${i}`} className={styles.budgetRec}>
                        <div className={styles.budgetRecHeader}>
                          <span className={styles.budgetRecCat}>{resolvedCat}</span>
                          <span className={styles.budgetRecAmount}>{formatCurrency(rec.suggestedLimit, currency)}</span>
                        </div>
                        {rec.currentLimit != null && rec.currentLimit > 0 && (
                          <p className={styles.budgetRecCurrent}>
                            Current: {formatCurrency(rec.currentLimit, currency)}
                          </p>
                        )}
                        <p className={styles.budgetRecReason}>{rec.reason}</p>
                        <div className={styles.budgetRecFooter}>
                          <button
                            type="button"
                            className={isAlreadyApplied ? styles.appliedBudgetBtn : styles.applyBudgetBtn}
                            onClick={() => handleApplyBudget(rec)}
                            disabled={isApplying}
                          >
                            {isAlreadyApplied ? (
                              <>
                                <Check size={13} /> Applied
                              </>
                            ) : (
                              <>
                                <Target size={13} /> {isApplying ? 'Applying…' : 'Apply Budget'}
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CollapsibleSection>
            )}

            {/* ─── Weekly Review ────────────────────────────────────────────── */}
            {insights.weeklyReview && (
              <CollapsibleSection title="Weekly Review" icon={<Calendar size={16} />} defaultOpen={false}>
                <p className={styles.textBlock}>{insights.weeklyReview}</p>
              </CollapsibleSection>
            )}

            {/* ─── Category Analysis ────────────────────────────────────────── */}
            {insights.categoryAnalysis && (
              <CollapsibleSection title="Category Analysis" icon={<BarChart2 size={16} />} defaultOpen={false}>
                <p className={styles.textBlock}>{insights.categoryAnalysis}</p>
              </CollapsibleSection>
            )}

            {/* ─── Unusual Transactions ─────────────────────────────────────── */}
            {insights.unusualTransactionsExplanation && (
              <CollapsibleSection title="Unusual Transactions" icon={<AlertCircle size={16} color="#f59e0b" />} defaultOpen={false}>
                <p className={styles.textBlock}>{insights.unusualTransactionsExplanation}</p>
              </CollapsibleSection>
            )}
          </div>

          <div className={styles.sideCol}>
            {/* ─── Savings Suggestions ──────────────────────────────────────── */}
            {insights.savingsSuggestions.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardLabel}><TrendingDown size={15} /> Savings Suggestions</div>
                <ul className={styles.tipList}>
                  {insights.savingsSuggestions.map((tip, i) => (
                    <li key={i} className={styles.tipItem}>
                      <span className={styles.tipBullet}>{i + 1}</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* ─── Personalized Tips ────────────────────────────────────────── */}
            {insights.personalizedTips.length > 0 && (
              <div className={styles.card}>
                <div className={styles.cardLabel}><Lightbulb size={15} /> Personalized Tips</div>
                <ul className={styles.tipList}>
                  {insights.personalizedTips.map((tip, i) => (
                    <li key={i} className={styles.tipItem}>
                      <Sparkles size={14} color="#8b5cf6" style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* ─── Reports ──────────────────────────────────────────────────── */}
            <div className={styles.card}>
              <div className={styles.cardLabel}><FileText size={15} /> AI Reports</div>
              <div className={styles.reportBtns}>
                <button className={styles.reportBtn} onClick={() => generateReport('monthly')}>
                  <Calendar size={15} /> Monthly Report
                </button>
                <button className={styles.reportBtn} onClick={() => generateReport('yearly')}>
                  <FileText size={15} /> Yearly Summary
                </button>
              </div>
              {activeReport && (
                <div className={styles.reportOutput}>
                  <div className={styles.reportOutputHeader}>
                    {activeReport === 'monthly' ? 'Monthly Report' : 'Yearly Summary'}
                  </div>
                  {reportLoading ? (
                    <div className={styles.reportLoading}>
                      <div className={styles.aiSpinner} />
                      <span>Generating report…</span>
                    </div>
                  ) : (
                    <p className={styles.reportText}>{reportText}</p>
                  )}
                </div>
              )}
            </div>

            {/* ─── Meta info ────────────────────────────────────────────────── */}
            {insights.generatedAt && (
              <div className={styles.metaCard}>
                <Info size={13} />
                <span>
                  Generated {new Date(insights.generatedAt).toLocaleString(undefined, { hour: '2-digit', minute: '2-digit', month: 'short', day: 'numeric' })}
                  {insights.fromCache && ' · from cache'}
                </span>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default AIInsights;
