/**
 * useAIInsights.ts
 *
 * React hook for AI insights. Handles:
 * - Waiting for FinanceContext initial load before evaluating data
 * - Loading / error states
 * - Retry logic
 * - API key resolution (server-side env var → Settings key)
 * - Per-insight refreshing
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { useFinance } from '../context/FinanceContext';
import { useAuth } from '../context/AuthContext';
import { buildFinancialContext } from '../services/financialAnalyzer';
import { getGeminiService, resetGeminiService } from '../services/geminiService';
import type { AIInsightsBundle } from '../services/geminiService';

export type AILoadStatus = 'idle' | 'loading' | 'success' | 'error' | 'no_key' | 'no_data';

const EMPTY_BUNDLE: AIInsightsBundle = {
  healthScore: null,
  spendingInsights: [],
  budgetRecommendations: [],
  savingsSuggestions: [],
  weeklyReview: '',
  overspendingAlerts: [],
  categoryAnalysis: '',
  personalizedTips: [],
  unusualTransactionsExplanation: null,
  generatedAt: '',
  fromCache: false,
};

export function useAIInsights() {
  const { state, isDataLoading } = useFinance();
  const { user } = useAuth();
  const [insights, setInsights] = useState<AIInsightsBundle>(EMPTY_BUNDLE);
  const [status, setStatus] = useState<AILoadStatus>('idle');
  const [error, setError] = useState<string>('');
  const [retryCount, setRetryCount] = useState(0);
  const abortRef = useRef(false);
  const initialTriggeredRef = useRef(false);

  const effectiveApiKey =
    state.settings.geminiApiKey ||
    (typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_GEMINI_API_KEY ?? '') : '');

  const hasData = state.transactions.length > 0;

  const fetchInsights = useCallback(async (forceRefresh = false) => {
    if (isDataLoading) return;

    if (!hasData) {
      setStatus('no_data');
      return;
    }

    if (!effectiveApiKey) {
      try {
        const statusRes = await fetch('/api/ai/status');
        const statusData = (await statusRes.json()) as { configured?: boolean };
        if (!statusData.configured) {
          setStatus('no_key');
          return;
        }
      } catch {
        setStatus('no_key');
        return;
      }
    }

    abortRef.current = false;
    setStatus('loading');
    setError('');

    try {
      const ctx = buildFinancialContext(
        state.transactions,
        state.budgets,
        state.settings.currency
      );

      if (forceRefresh) {
        resetGeminiService();
      }

      const service = getGeminiService(effectiveApiKey);
      const userId = user?.id ?? 'anonymous';
      const bundle = await service.getInsightsBundle(ctx, userId, forceRefresh);

      if (abortRef.current) return;

      setInsights(bundle);
      setStatus('success');
      setRetryCount(0);
    } catch (err) {
      if (abortRef.current) return;
      const msg = err instanceof Error ? err.message : 'Unknown error';

      if (msg === 'NO_API_KEY') {
        setStatus('no_key');
      } else if (msg.includes('429') || msg.toLowerCase().includes('quota')) {
        setError('API rate limit reached. Please wait a moment and try again.');
        setStatus('error');
      } else if (msg.includes('403') || msg.toLowerCase().includes('api key')) {
        setError('Invalid API key. Please update it in Settings.');
        setStatus('error');
      } else {
        setError(`AI service error: ${msg}`);
        setStatus('error');
      }
    }
  }, [isDataLoading, effectiveApiKey, hasData, state.transactions, state.budgets, state.settings.currency, user?.id]);

  // Auto-load once FinanceContext finishes loading
  useEffect(() => {
    if (isDataLoading) return;
    if (!initialTriggeredRef.current) {
      initialTriggeredRef.current = true;
      fetchInsights();
    } else if (status === 'no_data' && hasData) {
      fetchInsights();
    }
  }, [isDataLoading, hasData, status, fetchInsights]);

  const retry = useCallback(() => {
    setRetryCount(c => c + 1);
    fetchInsights(true);
  }, [fetchInsights]);

  const refresh = useCallback(() => {
    fetchInsights(true);
  }, [fetchInsights]);

  useEffect(() => {
    return () => { abortRef.current = true; };
  }, []);

  return {
    insights,
    status: isDataLoading && status === 'idle' ? 'loading' : status,
    error,
    retryCount,
    hasData,
    hasApiKey: Boolean(effectiveApiKey),
    effectiveApiKey,
    refresh,
    retry,
    isLoading: status === 'loading' || (isDataLoading && status === 'idle'),
    isSuccess: status === 'success',
    isError: status === 'error',
    fromCache: insights.fromCache,
  };
}
