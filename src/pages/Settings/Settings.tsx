import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { User, Palette, Bell, Sparkles, LogOut, Trash2, Download, Check, Sun, Moon, RotateCcw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useFinance } from '../../context/FinanceContext';
import { useToast } from '../../components/Toast/Toast';
import ConfirmDialog from '../../components/ConfirmDialog/ConfirmDialog';
import { useNavigate } from 'react-router-dom';

const CURRENCIES = [
  { code: 'INR', label: '₹ Indian Rupee' },
  { code: 'USD', label: '$ US Dollar' },
  { code: 'EUR', label: '€ Euro' },
  { code: 'GBP', label: '£ British Pound' },
  { code: 'JPY', label: '¥ Japanese Yen' },
];

const AVATAR_COLORS = [
  '#6366F1', '#EC4899', '#10B981', '#F59E0B', '#3B82F6',
  '#8B5CF6', '#EF4444', '#06B6D4', '#F97316', '#14B8A6',
];

const Card: React.FC<{ title: string; icon: React.ReactNode; children: React.ReactNode }> = ({ title, icon, children }) => (
  <div className="glass" style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 20 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ color: 'var(--accent-purple-strong)' }}>{icon}</span>
      <h2 style={{ fontSize: 16, fontWeight: 700 }}>{title}</h2>
    </div>
    {children}
  </div>
);

const Settings: React.FC = () => {
  const { user, updateUser, logout } = useAuth();
  const { state, dispatch, updateSettings, clearAllData, resetDemoData } = useFinance();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name ?? '');
  const [profileSaved, setProfileSaved] = useState(false);
  const [currency, setCurrency] = useState(state.settings.currency ?? 'INR');
  const [serverAiConfigured, setServerAiConfigured] = useState<boolean | null>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  useEffect(() => { setName(user?.name ?? ''); }, [user]);
  useEffect(() => { setCurrency(state.settings.currency); }, [state.settings.currency]);

  useEffect(() => {
    fetch('/api/ai/status')
      .then((r) => r.json())
      .then((d: { configured?: boolean }) => setServerAiConfigured(Boolean(d.configured)))
      .catch(() => setServerAiConfigured(false));
  }, []);

  const saveProfile = async () => {
    if (!name.trim()) return;
    try {
      await updateUser({ name: name.trim() });
      dispatch({ type: 'UPDATE_PROFILE', payload: { name: name.trim(), email: user?.email ?? '' } });
      setProfileSaved(true);
      showToast('Profile saved', 'success');
      setTimeout(() => setProfileSaved(false), 2000);
    } catch {
      showToast('Failed to save profile', 'error');
    }
  };

  const saveCurrency = async (code: string) => {
    setCurrency(code);
    await updateSettings({ currency: code });
    await updateUser({ currency: code });
    showToast(`Currency updated to ${code}`, 'success');
  };

  const toggleTheme = async () => {
    const next = state.settings.theme === 'dark' ? 'light' : 'dark';
    await updateSettings({ theme: next });
  };

  const toggleNotifications = async () => {
    await updateSettings({ notificationsEnabled: !state.settings.notificationsEnabled });
  };

  const setAvatarColor = (color: string) => {
    void updateUser({ avatarColor: color });
  };

  const handleExportData = () => {
    const data = {
      transactions: state.transactions,
      budgets: state.budgets,
      recurringTransactions: state.recurringTransactions,
      savingsGoals: state.savingsGoals,
      currency: state.settings.currency,
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `finpilot-data-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Backup exported as JSON', 'success');
  };

  const handleConfirmClear = async () => {
    await clearAllData();
    setConfirmClearOpen(false);
    showToast('All financial data cleared', 'info');
  };

  const handleConfirmResetDemo = async () => {
    await resetDemoData();
    setConfirmResetOpen(false);
    showToast('Demo workspace restored to fresh 60-day dataset', 'success');
  };

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const initials = (user?.name ?? 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

  return (
    <div style={{ maxWidth: 640, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
      <ConfirmDialog
        isOpen={confirmClearOpen}
        title="Clear All Financial Data"
        message="This will permanently delete all your transactions, budgets, recurring bills, and savings goals. This cannot be undone."
        confirmLabel="Clear All Data"
        onConfirm={handleConfirmClear}
        onCancel={() => setConfirmClearOpen(false)}
        isDangerous
      />
      <ConfirmDialog
        isOpen={confirmResetOpen}
        title="Reset Demo Workspace"
        message="This will restore the curated 60-day demo dataset of transactions, budgets, bills, and savings goals."
        confirmLabel="Reset Demo Data"
        onConfirm={handleConfirmResetDemo}
        onCancel={() => setConfirmResetOpen(false)}
      />

      <div>
        <h1 style={{ fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>Settings</h1>
        <p style={{ color: 'var(--text-secondary)', fontSize: 14, marginTop: 6 }}>Manage your account and preferences</p>
      </div>

      {/* Profile */}
      <Card title="Profile" icon={<User size={18} />}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 60, height: 60, borderRadius: '50%', background: user?.avatarColor ?? '#6366F1', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: 22, fontWeight: 700, flexShrink: 0 }}>
            {initials}
          </div>
          <div>
            <p style={{ fontWeight: 700, fontSize: 16 }}>{user?.name}</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{user?.email}</p>
          </div>
        </div>

        <div>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>Display Name</label>
          <input
            type="text"
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Your name"
            style={{ width: '100%' }}
          />
        </div>

        <div>
          <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 10 }}>Avatar Color</label>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {AVATAR_COLORS.map(color => (
              <button
                key={color}
                onClick={() => setAvatarColor(color)}
                style={{
                  width: 32, height: 32, borderRadius: '50%', background: color,
                  border: (user?.avatarColor ?? '#6366F1') === color ? '3px solid var(--text-primary)' : '3px solid transparent',
                  cursor: 'pointer', transition: 'border-color 0.15s',
                }}
                aria-label={`Select color ${color}`}
              />
            ))}
          </div>
        </div>

        <motion.button
          onClick={saveProfile}
          whileHover={{ scale: 1.01 }}
          whileTap={{ scale: 0.98 }}
          style={{
            padding: '11px 20px', background: profileSaved ? 'var(--accent-green-strong)' : 'var(--accent-purple-strong)',
            color: '#fff', borderRadius: 10, fontWeight: 600, fontSize: 14,
            border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8,
            transition: 'background 0.2s', width: 'fit-content',
          }}
        >
          {profileSaved ? <><Check size={15} /> Saved!</> : 'Save Profile'}
        </motion.button>
      </Card>

      {/* Appearance */}
      <Card title="Appearance & Currency" icon={<Palette size={18} />}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: 14 }}>Theme</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>
              {state.settings.theme === 'dark' ? 'Dark mode enabled' : 'Light mode enabled'}
            </p>
          </div>
          <button
            onClick={toggleTheme}
            style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '10px 16px',
              border: '1.5px solid var(--border-color)', borderRadius: 10,
              background: 'var(--surface-color)', color: 'var(--text-primary)',
              cursor: 'pointer', fontWeight: 600, fontSize: 13,
            }}
          >
            {state.settings.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            {state.settings.theme === 'dark' ? 'Light' : 'Dark'} Mode
          </button>
        </div>

        <div>
          <p style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>Currency</p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 8 }}>
            {CURRENCIES.map(c => (
              <button
                key={c.code}
                onClick={() => saveCurrency(c.code)}
                style={{
                  padding: '10px 14px', borderRadius: 10, fontSize: 13, fontWeight: 600,
                  border: '1.5px solid', cursor: 'pointer',
                  borderColor: currency === c.code ? 'var(--accent-purple-strong)' : 'var(--border-color)',
                  background: currency === c.code ? 'rgba(99,102,241,0.1)' : 'var(--surface-color)',
                  color: currency === c.code ? 'var(--accent-purple-strong)' : 'var(--text-secondary)',
                  transition: 'all 0.15s',
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {/* Notifications */}
      <Card title="Notifications" icon={<Bell size={18} />}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: 14 }}>Budget & Spending Alerts</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>
              Get notified when approaching budget limits
            </p>
          </div>
          <button
            onClick={toggleNotifications}
            style={{
              width: 48, height: 26, borderRadius: 13, border: 'none', cursor: 'pointer',
              background: state.settings.notificationsEnabled ? 'var(--accent-purple-strong)' : 'var(--border-color)',
              position: 'relative', transition: 'background 0.2s',
            }}
            aria-label="Toggle notifications"
          >
            <span style={{
              position: 'absolute', top: 3, left: state.settings.notificationsEnabled ? 24 : 3,
              width: 20, height: 20, borderRadius: '50%', background: '#fff',
              transition: 'left 0.2s', boxShadow: '0 1px 4px rgba(0,0,0,0.2)',
            }} />
          </button>
        </div>
      </Card>

      {/* AI Co-Pilot Status */}
      <Card title="AI Co-Pilot" icon={<Sparkles size={18} />}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <p style={{ fontWeight: 600, fontSize: 14 }}>Gemini AI Quick-Add, Chatbot & Insights</p>
            <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>
              {serverAiConfigured
                ? 'Connected via server-side Gemini integration — ready to use across the app.'
                : serverAiConfigured === false
                  ? 'Set GEMINI_API_KEY in server secrets to enable AI Quick-Add and Insights.'
                  : 'Checking AI connection...'}
            </p>
          </div>
          {serverAiConfigured !== null && (
            <span style={{
              padding: '6px 12px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 700,
              background: serverAiConfigured ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)',
              color: serverAiConfigured ? 'var(--accent-green-strong)' : '#f59e0b',
            }}>
              {serverAiConfigured ? 'Active' : 'Not Configured'}
            </span>
          )}
        </div>
      </Card>

      {/* Data */}
      <Card title="Your Data" icon={<Download size={18} />}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderRadius: 12, border: '1px solid var(--border-color)', background: 'var(--surface-color)' }}>
            <div>
              <p style={{ fontWeight: 600, fontSize: 14 }}>Export Data</p>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>Download all your data as JSON</p>
            </div>
            <button
              onClick={handleExportData}
              style={{ padding: '9px 16px', borderRadius: 10, border: '1.5px solid var(--border-color)', background: 'var(--surface-color)', color: 'var(--text-primary)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
            >
              <Download size={15} style={{ marginRight: 6, verticalAlign: -2 }} />Export
            </button>
          </div>

          {user?.isDemo && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderRadius: 12, border: '1px solid rgba(99,102,241,0.25)', background: 'rgba(99,102,241,0.06)' }}>
              <div>
                <p style={{ fontWeight: 600, fontSize: 14, color: 'var(--accent-purple-strong)' }}>Reset Demo Data</p>
                <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>Restore fresh 60-day sample transactions, budgets & goals</p>
              </div>
              <button
                onClick={() => setConfirmResetOpen(true)}
                style={{ padding: '9px 16px', borderRadius: 10, border: '1.5px solid rgba(99,102,241,0.35)', background: 'rgba(99,102,241,0.1)', color: 'var(--accent-purple-strong)', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
              >
                <RotateCcw size={15} style={{ marginRight: 6, verticalAlign: -2 }} />Reset
              </button>
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 16px', borderRadius: 12, border: '1px solid rgba(239,68,68,0.2)', background: 'rgba(239,68,68,0.04)' }}>
            <div>
              <p style={{ fontWeight: 600, fontSize: 14, color: '#ef4444' }}>Clear All Data</p>
              <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 2 }}>Permanently delete all transactions, budgets & goals</p>
            </div>
            <button
              onClick={() => setConfirmClearOpen(true)}
              style={{ padding: '9px 16px', borderRadius: 10, border: '1.5px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)', color: '#ef4444', fontWeight: 600, fontSize: 13, cursor: 'pointer' }}
            >
              <Trash2 size={15} style={{ marginRight: 6, verticalAlign: -2 }} />Clear
            </button>
          </div>
        </div>
      </Card>

      {/* Logout */}
      <motion.button
        onClick={handleLogout}
        whileHover={{ scale: 1.01 }}
        whileTap={{ scale: 0.98 }}
        style={{
          display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10,
          padding: '14px', borderRadius: 12,
          border: '1.5px solid rgba(239,68,68,0.3)', background: 'rgba(239,68,68,0.06)',
          color: '#ef4444', fontWeight: 700, fontSize: 15, cursor: 'pointer',
          transition: 'background 0.15s',
        }}
      >
        <LogOut size={18} /> Sign Out
      </motion.button>
    </div>
  );
};

export default Settings;
