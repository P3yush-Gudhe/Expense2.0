import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send, RotateCcw } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import { buildFinancialContext } from '../../services/financialAnalyzer';
import { formatCurrency } from '../../utils/formatters';
import styles from './Chatbot.module.css';

interface Message {
  role: 'user' | 'model';
  content: string;
  isError?: boolean;
}

const WELCOME_MESSAGE: Message = {
  role: 'model',
  content: "Hi! I'm your AI Finance Guide. Ask me about your spending, budgets, bills, or savings goals!",
};

const STARTER_PROMPTS = [
  'How am I doing this month?',
  'Am I over any budget?',
  'Show my upcoming bills',
  'Where can I save more?',
];

function formatChatError(rawError: string): string {
  const lower = rawError.toLowerCase();
  if (rawError === 'NO_API_KEY') {
    return "Gemini API key is not configured yet. Add GEMINI_API_KEY in the project's .env file and restart the server.";
  }
  if (lower.includes('429') || lower.includes('quota') || lower.includes('rate limit')) {
    return 'AI rate limit reached right now. Please wait a moment and try again.';
  }
  if (lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable')) {
    return 'Gemini is temporarily experiencing high demand. Please try again in a moment.';
  }
  if (lower.includes('api key') || lower.includes('permission') || lower.includes('401') || lower.includes('403')) {
    return 'The configured Gemini API key was rejected. Please check GEMINI_API_KEY in your .env file.';
  }
  return `API Error: ${rawError || 'Unknown error'}`;
}

const Chatbot: React.FC = () => {
  const { state } = useFinance();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isLoading, isOpen]);

  useEffect(() => {
    if (isOpen) {
      inputRef.current?.focus();
    }
  }, [isOpen]);

  const buildSystemInstruction = (): string => {
    const currency = state.settings.currency || 'INR';
    const todayISO = new Date().toISOString().slice(0, 10);
    const ctx = buildFinancialContext(state.transactions, state.budgets, currency);
    const fmt = (n: number) => formatCurrency(n, currency);

    const recentTx = [...state.transactions]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 15)
      .map((t) => {
        const dateStr = String(t.date).slice(0, 10);
        const notePart = t.note?.trim() ? ` — ${t.note.trim()}` : '';
        return `- ${dateStr} | ${t.type} | ${t.category} | ${fmt(t.amount)} | ${t.paymentMethod}${notePart}`;
      })
      .join('\n');

    const budgetsSummary =
      ctx.budgetStatuses.length > 0
        ? ctx.budgetStatuses
            .map(
              (b) =>
                `- ${b.category}: spent ${fmt(b.spent)} of ${fmt(b.limit)} (${b.usagePercent}%, remaining ${fmt(b.remaining)})${b.isOverBudget ? ' [OVER BUDGET]' : ''}`
            )
            .join('\n')
        : state.budgets.length > 0
          ? state.budgets
              .map((b) => `- ${b.category}: limit ${fmt(b.limit)} (${b.month + 1}/${b.year})`)
              .join('\n')
          : 'None set';

    const activeBills = state.recurringTransactions
      .filter((r) => r.isActive)
      .sort((a, b) => new Date(a.nextDueDate).getTime() - new Date(b.nextDueDate).getTime())
      .map(
        (b) =>
          `- ${b.note?.trim() || b.category} (${b.type}): ${fmt(b.amount)} (${b.frequency}, next due ${String(b.nextDueDate).slice(0, 10)})`
      )
      .join('\n');

    const goalsSummary = state.savingsGoals
      .map((g) => {
        const pct = g.targetAmount > 0 ? Math.round((g.currentAmount / g.targetAmount) * 100) : 0;
        return `- ${g.name}: ${fmt(g.currentAmount)} / ${fmt(g.targetAmount)} (${pct}%, target ${String(g.targetDate).slice(0, 10)})`;
      })
      .join('\n');

    const categoriesSummary =
      ctx.categoryBreakdown
        .slice(0, 8)
        .map((c) => `${c.category}: ${fmt(c.spent)} (${c.percentage}%)`)
        .join(', ') || 'None yet';

    const trendSummary =
      ctx.monthlyTrend
        .map((m) => `${m.label}: In ${fmt(m.income)}, Out ${fmt(m.expenses)}, Net ${fmt(m.savings)}`)
        .join(' | ') || 'None yet';

    return [
      `You are FinPilot's AI Finance Guide, an expert, friendly personal finance advisor embedded inside the user's Expense Tracker 2.0 app.`,
      `Today's date: ${todayISO}. User's currency: ${currency}. User name: ${state.userProfile.name || 'User'}.`,
      ``,
      `=== FINANCIAL OVERVIEW ===`,
      `All-time Income: ${fmt(ctx.totalIncome)} | All-time Expenses: ${fmt(ctx.totalExpenses)} | Net Balance: ${fmt(ctx.netBalance)} | Overall Savings Rate: ${ctx.savingsRate}%`,
      `Current Month (${ctx.currentMonthLabel}): Income ${fmt(ctx.currentMonthIncome)}, Expenses ${fmt(ctx.currentMonthExpenses)}, Savings ${fmt(ctx.currentMonthSavings)}`,
      `Previous Month (${ctx.prevMonthLabel}): Income ${fmt(ctx.prevMonthIncome)}, Expenses ${fmt(ctx.prevMonthExpenses)}, Savings ${fmt(ctx.prevMonthSavings)}`,
      `Year-to-Date: Income ${fmt(ctx.ytdIncome)}, Expenses ${fmt(ctx.ytdExpenses)}, Savings ${fmt(ctx.ytdSavings)}`,
      `6-Month Trend: ${trendSummary}`,
      `Top Expense Categories (all time): ${categoriesSummary}`,
      `Total Transactions: ${ctx.totalTransactionCount} (${ctx.incomeTransactionCount} income, ${ctx.expenseTransactionCount} expenses)`,
      ``,
      `Budgets (${ctx.currentMonthLabel}):`,
      budgetsSummary,
      ``,
      `Recent Transactions (up to 15 newest):`,
      recentTx || 'None recorded yet',
      ``,
      `Active Recurring Bills:`,
      activeBills || 'None',
      ``,
      `Savings Goals:`,
      goalsSummary || 'None',
      `=== END FINANCIAL DATA ===`,
      ``,
      `Rules:`,
      `- Answer strictly using the user's actual numbers above. Never invent transactions, amounts, or budgets.`,
      `- Be concise, clear, and actionable. Use short paragraphs or plain bullet points (- ) when helpful.`,
      `- If the user asks about a conversation follow-up, use the conversation history naturally.`,
      `- If the user has no transactions yet, politely let them know they can add transactions or try AI Quick Add to get tailored insights.`,
    ].join('\n');
  };

  const sendMessage = async (rawText: string) => {
    const userMessage = rawText.trim();
    if (!userMessage || isLoading) return;

    const nextUserEntry: Message = { role: 'user', content: userMessage };
    const updatedMessages = [...messages, nextUserEntry];

    setInput('');
    setMessages(updatedMessages);
    setIsLoading(true);

    const storedKey = localStorage.getItem('gemini_api_key') || '';
    const resolvedKey = (state.settings.geminiApiKey || storedKey).trim();

    const conversationPayload = updatedMessages
      .filter((m, idx) => !(idx === 0 && m.role === 'model') && !m.isError)
      .slice(-20)
      .map((m) => ({ role: m.role, content: m.content }));

    try {
      const response = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: conversationPayload,
          systemInstruction: buildSystemInstruction(),
          apiKey: resolvedKey || undefined,
        }),
      });

      let data: { text?: string; error?: string } = {};
      try {
        data = (await response.json()) as { text?: string; error?: string };
      } catch {
        data = { error: `Server returned status ${response.status}` };
      }

      if (!response.ok) {
        setMessages((prev) => [
          ...prev,
          { role: 'model', content: formatChatError(data.error || `Request failed (${response.status})`), isError: true },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: 'model', content: data.text?.trim() || 'No response received.' },
        ]);
      }
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      setMessages((prev) => [
        ...prev,
        { role: 'model', content: `Failed to connect to AI: ${msg}`, isError: true },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    void sendMessage(input);
  };

  const handleClearChat = () => {
    if (isLoading) return;
    setMessages([WELCOME_MESSAGE]);
  };

  return (
    <>
      <button
        className={styles.fab}
        onClick={() => setIsOpen(true)}
        style={{ display: isOpen ? 'none' : 'flex' }}
        aria-label="Open AI Finance Guide"
      >
        <MessageCircle size={28} />
      </button>

      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.9 }}
            className={styles.chatWindow}
          >
            <div className={styles.header}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div className={styles.aiAvatar}>AI</div>
                <h3>Finance Guide</h3>
              </div>
              <div className={styles.headerActions}>
                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClearChat}
                    className={styles.iconBtn}
                    disabled={isLoading}
                    title="Clear conversation"
                    aria-label="Clear conversation"
                  >
                    <RotateCcw size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  className={styles.closeBtn}
                  aria-label="Close Finance Guide"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className={styles.messageList}>
              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`${styles.message} ${
                    msg.role === 'user'
                      ? styles.userMsg
                      : msg.isError
                        ? `${styles.aiMsg} ${styles.errorMsg}`
                        : styles.aiMsg
                  }`}
                >
                  {msg.content}
                </div>
              ))}

              {messages.length === 1 && !isLoading && (
                <div className={styles.starterGrid}>
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      className={styles.starterChip}
                      onClick={() => void sendMessage(prompt)}
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}

              {isLoading && (
                <div className={`${styles.message} ${styles.aiMsg} ${styles.loading}`}>
                  Thinking...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSend} className={styles.inputArea}>
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your expenses, bills, or goals..."
                disabled={isLoading}
              />
              <button type="submit" disabled={isLoading || !input.trim()} aria-label="Send message">
                <Send size={18} />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Chatbot;
