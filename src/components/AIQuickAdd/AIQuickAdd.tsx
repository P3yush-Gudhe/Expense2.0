import React, { useState, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Sparkles, Camera, Check, X, Loader2 } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../Toast/Toast';
import { formatCurrency } from '../../utils/formatters';
import type { Category, PaymentMethod, Transaction, TransactionType } from '../../types';
import styles from './AIQuickAdd.module.css';

const EXPENSE_CATEGORIES: Category[] = [
  'Food', 'Groceries', 'Transport', 'Shopping', 'Entertainment',
  'Health', 'Education', 'Bills', 'Rent', 'Travel', 'Personal', 'Miscellaneous', 'Other',
];
const INCOME_CATEGORIES: Category[] = ['Salary', 'Freelancing', 'Investments', 'Other'];
const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'Cash', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet', 'Other'];

export interface ParsedTransactionDraft {
  type: TransactionType;
  amount: number;
  category: Category;
  date: string;
  paymentMethod: PaymentMethod;
  note: string;
  tags: string[];
  confidence: number;
}

interface AIQuickAddProps {
  compact?: boolean;
  onApplyDraft?: (draft: ParsedTransactionDraft) => void;
}

const EXAMPLE_PROMPTS = [
  'Spent 480 on Uber to airport via UPI',
  'Dinner at Zomato 1250 Credit Card',
  'Received 55000 freelance payout Net Banking',
];

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('Could not read image file'));
        return;
      }
      resolve({
        base64: result.slice(commaIdx + 1),
        mimeType: file.type || 'image/jpeg',
      });
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

const AIQuickAdd: React.FC<AIQuickAddProps> = ({ compact = false, onApplyDraft }) => {
  const { state, addTransaction } = useFinance();
  const { showToast } = useToast();
  const currency = state.settings.currency;
  const fileRef = useRef<HTMLInputElement>(null);

  const [prompt, setPrompt] = useState('');
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<ParsedTransactionDraft | null>(null);

  const runParse = async (payload: { text?: string; imageBase64?: string; mimeType?: string }) => {
    setError('');
    setIsParsing(true);
    try {
      const res = await fetch('/api/ai/parse-transaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          currency,
          todayISO: new Date().toISOString().slice(0, 10),
          apiKey: state.settings.geminiApiKey || undefined,
        }),
      });
      const data = (await res.json()) as { transaction?: ParsedTransactionDraft; error?: string };
      if (!res.ok || !data.transaction) {
        if (data.error === 'NO_API_KEY') {
          throw new Error('Gemini API key is not configured on the server.');
        }
        throw new Error(data.error || 'Could not understand that transaction.');
      }

      if (onApplyDraft) {
        onApplyDraft(data.transaction);
        setPrompt('');
        showToast('AI filled the form — review and save!', 'success');
      } else {
        setDraft(data.transaction);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse transaction.';
      setError(msg);
    } finally {
      setIsParsing(false);
    }
  };

  const handleParseSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || isParsing) return;
    void runParse({ text: prompt.trim() });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please select a valid image file (PNG, JPG, WebP).');
      return;
    }
    try {
      const { base64, mimeType } = await fileToBase64(file);
      await runParse({
        text: prompt.trim() || undefined,
        imageBase64: base64,
        mimeType,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read receipt image.');
    }
  };

  const handleConfirmSave = async () => {
    if (!draft) return;
    if (!Number.isFinite(draft.amount) || draft.amount <= 0) {
      setError('Amount must be greater than zero.');
      return;
    }
    setIsSaving(true);
    const now = new Date().toISOString();
    const transaction: Transaction = {
      id: uuidv4(),
      type: draft.type,
      amount: Number(draft.amount),
      category: draft.category,
      date: new Date(draft.date).toISOString(),
      paymentMethod: draft.paymentMethod,
      note: draft.note.trim() || undefined,
      tags: draft.tags.length > 0 ? draft.tags : undefined,
      createdAt: now,
      updatedAt: now,
    };

    try {
      await addTransaction(transaction);
      showToast(`Saved ${draft.type}: ${formatCurrency(draft.amount, currency)} (${draft.category})`, 'success');
      setDraft(null);
      setPrompt('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save transaction.');
    } finally {
      setIsSaving(false);
    }
  };

  const categories = draft?.type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className={`${styles.wrapper} ${compact ? styles.compact : ''}`}>
      <div className={styles.topRow}>
        <div className={styles.badge}>
          <Sparkles size={14} />
          <span>AI Quick Add</span>
        </div>
        {!compact && (
          <div className={styles.examples}>
            {EXAMPLE_PROMPTS.map((ex) => (
              <button
                key={ex}
                type="button"
                className={styles.exampleChip}
                onClick={() => setPrompt(ex)}
              >
                {ex}
              </button>
            ))}
          </div>
        )}
      </div>

      <form onSubmit={handleParseSubmit} className={styles.inputRow}>
        <input
          type="text"
          value={prompt}
          onChange={(e) => { setPrompt(e.target.value); setError(''); }}
          placeholder='Try: "Spent 480 on Uber via UPI yesterday" or scan a receipt'
          className={styles.textInput}
          disabled={isParsing}
        />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          className={styles.scanBtn}
          onClick={() => fileRef.current?.click()}
          disabled={isParsing}
          title="Scan receipt image"
        >
          <Camera size={16} />
          {!compact && <span>Receipt</span>}
        </button>
        <button
          type="submit"
          className={styles.parseBtn}
          disabled={isParsing || !prompt.trim()}
        >
          {isParsing ? <Loader2 size={16} className={styles.spin} /> : <Sparkles size={16} />}
          <span>{isParsing ? 'Parsing...' : 'Parse'}</span>
        </button>
      </form>

      {error && <p className={styles.error}>{error}</p>}

      <AnimatePresence>
        {draft && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className={styles.previewCard}
          >
            <div className={styles.previewHeader}>
              <div className={styles.previewTitle}>
                <span>Review Parsed Transaction</span>
                <span className={styles.confidencePill}>
                  {Math.round(draft.confidence * 100)}% match
                </span>
              </div>
              <button
                type="button"
                className={styles.dismissBtn}
                onClick={() => setDraft(null)}
                aria-label="Cancel parsed draft"
              >
                <X size={16} />
              </button>
            </div>

            <div className={styles.previewGrid}>
              <div className={styles.field}>
                <label>Type</label>
                <select
                  value={draft.type}
                  onChange={(e) => {
                    const nextType = e.target.value as TransactionType;
                    setDraft({
                      ...draft,
                      type: nextType,
                      category: nextType === 'income' ? 'Salary' : 'Food',
                    });
                  }}
                >
                  <option value="expense">Expense</option>
                  <option value="income">Income</option>
                </select>
              </div>
              <div className={styles.field}>
                <label>Amount</label>
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={draft.amount}
                  onChange={(e) => setDraft({ ...draft, amount: Number(e.target.value) })}
                />
              </div>
              <div className={styles.field}>
                <label>Category</label>
                <select
                  value={draft.category}
                  onChange={(e) => setDraft({ ...draft, category: e.target.value as Category })}
                >
                  {categories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Method</label>
                <select
                  value={draft.paymentMethod}
                  onChange={(e) => setDraft({ ...draft, paymentMethod: e.target.value as PaymentMethod })}
                >
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className={styles.field}>
                <label>Date</label>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                />
              </div>
              <div className={styles.field}>
                <label>Note</label>
                <input
                  type="text"
                  value={draft.note}
                  onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                  placeholder="Optional note"
                />
              </div>
            </div>

            <div className={styles.previewActions}>
              <button type="button" className={styles.cancelBtn} onClick={() => setDraft(null)}>
                Discard
              </button>
              <button
                type="button"
                className={styles.saveBtn}
                onClick={handleConfirmSave}
                disabled={isSaving}
              >
                <Check size={16} />
                {isSaving ? 'Saving...' : 'Save Transaction'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AIQuickAdd;
