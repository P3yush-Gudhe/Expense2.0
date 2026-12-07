import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MessageCircle, X, Send } from 'lucide-react';
import { useFinance } from '../../context/FinanceContext';
import styles from './Chatbot.module.css';

interface Message {
  role: 'user' | 'model';
  content: string;
}

const Chatbot: React.FC = () => {
  const { state } = useFinance();
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'model', content: "Hi! I'm your AI Finance Guide. Ask me about your spending, budgets, bills, or savings goals!" }
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const apiKey = localStorage.getItem('gemini_api_key');

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const generateAIResponse = async (userText: string) => {
    const resolvedKey = state.settings.geminiApiKey || apiKey || '';

    const recentExpenses = state.transactions.filter(t => t.type === 'expense').slice(0, 10);
    const activeBills = state.recurringTransactions.filter(r => r.isActive);
    const goalsSummary = state.savingsGoals
      .map(g => `- ${g.name}: ${g.currentAmount}/${g.targetAmount} ${state.settings.currency}`)
      .join('\n');

    const contextStr = `
User Context (${state.settings.currency}):
Total Budget: ${state.budgets.reduce((acc, curr) => acc + curr.limit, 0)} ${state.settings.currency}
Recent Expenses:
${recentExpenses.map(t => `- ${t.category}: ${t.amount} ${state.settings.currency} (${t.note || ''})`).join('\n') || 'None'}
Active Recurring Bills (${activeBills.length}):
${activeBills.map(b => `- ${b.note || b.category}: ${b.amount} ${state.settings.currency} (${b.frequency}, next due ${b.nextDueDate})`).join('\n') || 'None'}
Savings Goals (${state.savingsGoals.length}):
${goalsSummary || 'None'}

User Query: ${userText}

Act as an expert financial advisor. Provide short, concise, and actionable advice using the user's actual numbers. Use plain text.`;

    try {
      const response = await fetch('/api/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: contextStr,
          apiKey: resolvedKey || undefined,
        }),
      });

      const data = (await response.json()) as { text?: string; error?: string };

      if (!response.ok) {
        if (data.error === 'NO_API_KEY') {
          return "No Gemini API key is configured on the server. Add one in Settings to use the AI Finance Guide.";
        }
        return `API Error: ${data.error || 'Unknown error'}`;
      }

      return data.text || 'No response received.';
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      return `Failed to connect to AI: ${msg}`;
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;

    const userMessage = input.trim();
    setInput('');
    setMessages(prev => [...prev, { role: 'user', content: userMessage }]);
    setIsLoading(true);

    const aiResponse = await generateAIResponse(userMessage);

    setMessages(prev => [...prev, { role: 'model', content: aiResponse }]);
    setIsLoading(false);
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
              <button onClick={() => setIsOpen(false)} className={styles.closeBtn} aria-label="Close Finance Guide">
                <X size={20} />
              </button>
            </div>

            <div className={styles.messageList}>
              {messages.map((msg, idx) => (
                <div key={idx} className={`${styles.message} ${msg.role === 'user' ? styles.userMsg : styles.aiMsg}`}>
                  {msg.content}
                </div>
              ))}
              {isLoading && (
                <div className={`${styles.message} ${styles.aiMsg} ${styles.loading}`}>
                  Thinking...
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSend} className={styles.inputArea}>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about your expenses, bills, or goals..."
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
