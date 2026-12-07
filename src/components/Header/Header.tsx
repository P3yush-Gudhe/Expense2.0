import React, { useState, useRef, useEffect } from 'react';
import { Search, Sun, Moon } from 'lucide-react';
import styles from './Header.module.css';
import { useAuth } from '../../context/AuthContext';
import { useFinance } from '../../context/FinanceContext';
import { formatCurrency } from '../../utils/formatters';
import { useNavigate } from 'react-router-dom';

const Header: React.FC = () => {
  const { user } = useAuth();
  const { state, updateSettings } = useFinance();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [showResults, setShowResults] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);

  const initials = (user?.name ?? 'U').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
  const theme = state.settings.theme;
  const currency = state.settings.currency;

  const toggleTheme = () => {
    void updateSettings({ theme: theme === 'dark' ? 'light' : 'dark' });
  };

  const searchResults = search.trim().length > 1
    ? state.transactions
        .filter(t =>
          t.category.toLowerCase().includes(search.toLowerCase()) ||
          (t.note ?? '').toLowerCase().includes(search.toLowerCase())
        )
        .slice(0, 5)
    : [];

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowResults(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  return (
    <header className={styles.header}>
      <div className={styles.searchContainer} ref={searchRef}>
        <Search size={17} className={styles.searchIcon} />
        <input
          type="text"
          placeholder="Search transactions..."
          className={styles.searchInput}
          value={search}
          onChange={e => { setSearch(e.target.value); setShowResults(true); }}
          onFocus={() => setShowResults(true)}
          autoComplete="off"
        />
        {showResults && searchResults.length > 0 && (
          <div className={styles.searchDropdown}>
            {searchResults.map(t => (
              <button
                key={t.id}
                className={styles.searchItem}
                onClick={() => { navigate('/transactions'); setShowResults(false); setSearch(''); }}
              >
                <span className={styles.searchItemType} style={{ color: t.type === 'income' ? 'var(--accent-green-strong)' : 'var(--accent-pink-strong)' }}>
                  {t.type === 'income' ? '↑' : '↓'}
                </span>
                <span className={styles.searchItemCat}>{t.category}</span>
                <span className={styles.searchItemNote}>{t.note ?? ''}</span>
                <span className={styles.searchItemAmt}>{formatCurrency(t.amount, currency)}</span>
              </button>
            ))}
          </div>
        )}
        {showResults && search.trim().length > 1 && searchResults.length === 0 && (
          <div className={styles.searchDropdown}>
            <div className={styles.searchEmpty}>No transactions found</div>
          </div>
        )}
      </div>

      <div className={styles.actions}>
        <button
          className={styles.iconButton}
          aria-label="Toggle dark mode"
          onClick={toggleTheme}
        >
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>

        <div
          className={styles.profileBtn}
          onClick={() => navigate('/settings')}
          title="Go to settings"
          role="button"
          tabIndex={0}
          onKeyDown={e => { if (e.key === 'Enter') navigate('/settings'); }}
        >
          <div
            className={styles.avatar}
            style={{ background: user?.avatarColor ?? '#6366F1' }}
          >
            {initials}
          </div>
          <span className={styles.profileName}>{user?.name?.split(' ')[0] ?? 'User'}</span>
        </div>
      </div>
    </header>
  );
};

export default Header;
