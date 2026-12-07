import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Mail, ArrowLeft, TrendingUp, Check } from 'lucide-react';
import styles from './ForgotPassword.module.css';

const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    setIsLoading(true);
    // Simulate API delay — in a real app this would send a reset email
    await new Promise(r => setTimeout(r, 1000));
    setIsLoading(false);
    setSent(true);
  };

  return (
    <div className={styles.page}>
      <motion.div
        className={styles.card}
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
      >
        <div className={styles.cardLogo}>
          <TrendingUp size={22} />
          <span>FinPilot</span>
        </div>

        {sent ? (
          <div className={styles.sentState}>
            <div className={styles.sentIcon}>
              <Check size={32} />
            </div>
            <h2>Check your email</h2>
            <p>
              If an account with <strong>{email}</strong> exists, we've sent
              password reset instructions to that address.
            </p>
            <Link to="/login" className={styles.backLink}>
              <ArrowLeft size={16} /> Back to Login
            </Link>
          </div>
        ) : (
          <>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Reset password</h2>
              <p className={styles.cardSubtitle}>
                Enter your email and we'll send you reset instructions.
              </p>
            </div>

            {error && (
              <div className={styles.errorBanner}>{error}</div>
            )}

            <form onSubmit={handleSubmit} className={styles.form} noValidate>
              <div className={styles.inputGroup}>
                <label htmlFor="fp-email">Email address</label>
                <div className={styles.inputWrapper}>
                  <Mail size={17} className={styles.inputIcon} />
                  <input
                    id="fp-email"
                    type="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                    autoComplete="email"
                    className={styles.input}
                  />
                </div>
              </div>

              <motion.button
                type="submit"
                className={styles.submitBtn}
                disabled={isLoading}
                whileHover={{ scale: isLoading ? 1 : 1.01 }}
                whileTap={{ scale: isLoading ? 1 : 0.98 }}
              >
                {isLoading ? <span className={styles.spinner} /> : 'Send Reset Link'}
              </motion.button>
            </form>

            <Link to="/login" className={styles.backLink}>
              <ArrowLeft size={16} /> Back to Login
            </Link>
          </>
        )}
      </motion.div>
    </div>
  );
};

export default ForgotPassword;
