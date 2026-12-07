import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../Toast/Toast';
import { getCurrencySymbol } from '../../utils/formatters';
import AIQuickAdd, { type ParsedTransactionDraft } from '../AIQuickAdd/AIQuickAdd';
import type { Category, TransactionType, PaymentMethod, Transaction } from '../../types';
import styles from './TransactionModal.module.css';

const EXPENSE_CATEGORIES: Category[] = [
  'Food', 'Groceries', 'Transport', 'Shopping', 'Entertainment',
  'Health', 'Education', 'Bills', 'Rent', 'Travel', 'Personal', 'Miscellaneous', 'Other',
];
const INCOME_CATEGORIES: Category[] = ['Salary', 'Freelancing', 'Investments', 'Other'];
const PAYMENT_METHODS: PaymentMethod[] = ['UPI', 'Cash', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet', 'Other'];

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  editTransaction?: Transaction;
}

const TransactionModal: React.FC<TransactionModalProps> = ({ isOpen, onClose, editTransaction }) => {
  const { state, addTransaction, editTransaction: editTx } = useFinance();
  const { showToast } = useToast();
  const currencySymbol = getCurrencySymbol(state.settings.currency);

  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<Category>('Food');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [tags, setTags] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const isEditing = Boolean(editTransaction);

  useEffect(() => {
    if (editTransaction) {
      setType(editTransaction.type);
      setAmount(String(editTransaction.amount));
      setCategory(editTransaction.category);
      setDate(editTransaction.date.split('T')[0]);
      setNote(editTransaction.note ?? '');
      setPaymentMethod(editTransaction.paymentMethod as PaymentMethod);
      setTags((editTransaction.tags ?? []).join(', '));
    } else {
      setType('expense');
      setAmount('');
      setCategory('Food');
      setDate(new Date().toISOString().split('T')[0]);
      setNote('');
      setPaymentMethod('UPI');
      setTags('');
    }
    setErrors({});
  }, [editTransaction, isOpen]);

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    if (nextType === 'income' && !INCOME_CATEGORIES.includes(category)) {
      setCategory('Salary');
    } else if (nextType === 'expense' && !EXPENSE_CATEGORIES.includes(category)) {
      setCategory('Food');
    }
  };

  const handleApplyAIDraft = (draft: ParsedTransactionDraft) => {
    setType(draft.type);
    setAmount(String(draft.amount));
    setCategory(draft.category);
    setDate(draft.date);
    setPaymentMethod(draft.paymentMethod);
    setNote(draft.note);
    setTags(draft.tags.join(', '));
    setErrors({});
  };

  const validate = (): boolean => {
    const newErrors: Record<string, string> = {};
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      newErrors.amount = 'Please enter a valid positive amount.';
    }
    if (Number(amount) > 100000000) {
      newErrors.amount = 'Amount seems too large.';
    }
    if (!date) newErrors.date = 'Date is required.';
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setIsSubmitting(true);
    await new Promise((r) => setTimeout(r, 200));

    const now = new Date().toISOString();
    const transaction: Transaction = {
      id: editTransaction?.id ?? uuidv4(),
      type,
      amount: Number(amount),
      category,
      date: new Date(date).toISOString(),
      note: note.trim() || undefined,
      paymentMethod,
      tags: tags ? tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
      createdAt: editTransaction?.createdAt ?? now,
      updatedAt: now,
    };

    try {
      if (isEditing) {
        await editTx(transaction);
        showToast('Transaction updated successfully', 'success');
      } else {
        await addTransaction(transaction);
        showToast('Transaction added successfully', 'success');
      }
      onClose();
    } catch (err) {
      showToast((err as Error).message || 'Failed to save transaction', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <AnimatePresence>
      {isOpen && (
        <div className={styles.overlay} onClick={onClose}>
          <motion.div
            initial={{ opacity: 0, scale: 0.93, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.93, y: 20 }}
            transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            className={styles.modal}
            onClick={(e) => e.stopPropagation()}
          >
            <div className={styles.header}>
              <h2>{isEditing ? 'Edit Transaction' : 'Add Transaction'}</h2>
              <button onClick={onClose} className={styles.closeBtn} aria-label="Close">
                <X size={20} />
              </button>
            </div>

            {!isEditing && (
              <AIQuickAdd compact onApplyDraft={handleApplyAIDraft} />
            )}

            <form onSubmit={handleSubmit} className={styles.form} noValidate>
              {/* Type selector */}
              <div className={styles.typeSelector}>
                <button
                  type="button"
                  className={`${styles.typeBtn} ${type === 'expense' ? styles.expenseActive : ''}`}
                  onClick={() => handleTypeChange('expense')}
                >
                  Expense
                </button>
                <button
                  type="button"
                  className={`${styles.typeBtn} ${type === 'income' ? styles.incomeActive : ''}`}
                  onClick={() => handleTypeChange('income')}
                >
                  Income
                </button>
              </div>

              {/* Amount */}
              <div className={styles.inputGroup}>
                <label htmlFor="amount">Amount ({currencySymbol})</label>
                <input
                  id="amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  autoFocus
                />
                {errors.amount && <span className={styles.error}>{errors.amount}</span>}
              </div>

              <div className={styles.row}>
                {/* Category */}
                <div className={styles.inputGroup}>
                  <label htmlFor="category">Category</label>
                  <select
                    id="category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as Category)}
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                {/* Date */}
                <div className={styles.inputGroup}>
                  <label htmlFor="date">Date</label>
                  <input
                    id="date"
                    type="date"
                    value={date}
                    max={new Date().toISOString().split('T')[0]}
                    onChange={(e) => setDate(e.target.value)}
                  />
                  {errors.date && <span className={styles.error}>{errors.date}</span>}
                </div>
              </div>

              {/* Payment Method */}
              <div className={styles.inputGroup}>
                <label htmlFor="paymentMethod">Payment Method</label>
                <select
                  id="paymentMethod"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              {/* Note */}
              <div className={styles.inputGroup}>
                <label htmlFor="note">Note / Description</label>
                <input
                  id="note"
                  type="text"
                  value={note}
                  maxLength={200}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Where did you spend? (optional)"
                />
              </div>

              {/* Tags */}
              <div className={styles.inputGroup}>
                <label htmlFor="tags">Tags <span className={styles.hint}>(comma-separated)</span></label>
                <input
                  id="tags"
                  type="text"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  placeholder="e.g. work, personal"
                />
              </div>

              <button
                type="submit"
                className={styles.submitBtn}
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Saving...' : isEditing ? 'Update Transaction' : 'Save Transaction'}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default TransactionModal;
