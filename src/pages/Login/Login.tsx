import React, { useState, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Mail, Lock, TrendingUp, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import styles from './Login.module.css';

const Login: React.FC = () => {
  const { login, loginDemo } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isDemoLoading, setIsDemoLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!email.trim()) { setError('Email is required.'); return; }
    if (!password) { setError('Password is required.'); return; }

    setIsLoading(true);
    try {
      await login(email.trim(), password, rememberMe);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login failed. Please try again.');
    } finally {
      setIsLoading(false);
    }
  }, [email, password, rememberMe, login, navigate]);

  const handleDemoLogin = useCallback(async () => {
    setError('');
    setIsDemoLoading(true);
    try {
      await loginDemo();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch demo workspace.');
    } finally {
      setIsDemoLoading(false);
    }
  }, [loginDemo, navigate]);

  return (
    <div className={styles.page}>
      {/* Left Panel */}
      <div className={styles.leftPanel}>
        <div className={styles.leftContent}>
          <div className={styles.logoMark}>
            <TrendingUp size={28} />
          </div>
          <h1 className={styles.heroTitle}>Take control of<br />your finances.</h1>
          <p className={styles.heroSub}>
            Track every rupee. Set smart budgets. Understand your spending patterns.
            FinPilot puts you in the pilot seat.
          </p>
          <div className={styles.featureList}>
            {['Real-time expense tracking', 'Smart budget alerts', 'Beautiful analytics'].map(f => (
              <div className={styles.featureItem} key={f}>
                <span className={styles.featureDot} />
                <span>{f}</span>
              </div>
            ))}
          </div>
          {/* Floating blobs */}
          <div className={styles.blob1} />
          <div className={styles.blob2} />
          <div className={styles.blob3} />
          {/* Floating cards */}
          <motion.div
            className={styles.floatingCard}
            animate={{ y: [0, -10, 0] }}
            transition={{ repeat: Infinity, duration: 3, ease: 'easeInOut' }}
          >
            <span className={styles.floatCardLabel}>Monthly Savings</span>
            <span className={styles.floatCardValue}>₹42,500</span>
            <span className={styles.floatCardChange}>↑ 12% this month</span>
          </motion.div>
          <motion.div
            className={styles.floatingCard2}
            animate={{ y: [0, 8, 0] }}
            transition={{ repeat: Infinity, duration: 4, ease: 'easeInOut', delay: 1 }}
          >
            <span className={styles.floatCardLabel}>Budget Used</span>
            <div className={styles.floatProgress}>
              <div className={styles.floatProgressBar} style={{ width: '68%' }} />
            </div>
            <span className={styles.floatCardSub}>68% of ₹80,000</span>
          </motion.div>
        </div>
      </div>

      {/* Right Panel */}
      <div className={styles.rightPanel}>
        <motion.div
          className={styles.card}
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: 'easeOut' }}
        >
          <div className={styles.cardHeader}>
            <div className={styles.cardLogo}>
              <TrendingUp size={22} />
              <span>FinPilot</span>
            </div>
            <h2 className={styles.cardTitle}>Welcome back</h2>
            <p className={styles.cardSubtitle}>Sign in to continue to your dashboard</p>
          </div>

          {error && (
            <motion.div
              className={styles.errorBanner}
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
            >
              {error}
            </motion.div>
          )}

          <form onSubmit={handleSubmit} className={styles.form} noValidate>
            <div className={styles.inputGroup}>
              <label htmlFor="login-email">Email address</label>
              <div className={styles.inputWrapper}>
                <Mail size={17} className={styles.inputIcon} />
                <input
                  id="login-email"
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                  className={styles.input}
                />
              </div>
            </div>

            <div className={styles.inputGroup}>
              <div className={styles.labelRow}>
                <label htmlFor="login-password">Password</label>
                <Link to="/forgot-password" className={styles.forgotLink}>Forgot password?</Link>
              </div>
              <div className={styles.inputWrapper}>
                <Lock size={17} className={styles.inputIcon} />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className={styles.input}
                />
                <button
                  type="button"
                  className={styles.showPasswordBtn}
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </div>

            <div className={styles.rememberRow}>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className={styles.checkbox}
                />
                <span className={styles.checkmark} />
                Remember me
              </label>
            </div>

            <motion.button
              type="submit"
              className={styles.submitBtn}
              disabled={isLoading || isDemoLoading}
              whileHover={{ scale: isLoading ? 1 : 1.01 }}
              whileTap={{ scale: isLoading ? 1 : 0.98 }}
            >
              {isLoading ? (
                <span className={styles.spinner} />
              ) : 'Sign In'}
            </motion.button>
          </form>

          <div className={styles.demoDivider}><span>or explore instantly</span></div>

          <motion.button
            type="button"
            className={styles.demoBtn}
            onClick={handleDemoLogin}
            disabled={isLoading || isDemoLoading}
            whileHover={{ scale: isDemoLoading ? 1 : 1.01 }}
            whileTap={{ scale: isDemoLoading ? 1 : 0.98 }}
          >
            <Sparkles size={17} />
            {isDemoLoading ? 'Preparing Demo Workspace...' : 'Try Live Demo (No Sign-Up)'}
          </motion.button>

          <p className={styles.signupLink}>
            Don't have an account?{' '}
            <Link to="/signup" className={styles.signupLinkAnchor}>Create one free</Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
};

export default Login;
