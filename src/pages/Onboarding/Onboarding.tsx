import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronRight, ChevronLeft, SkipForward, TrendingUp, PieChart, Target, CheckCircle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import styles from './Onboarding.module.css';

const SLIDES = [
  {
    icon: TrendingUp,
    color: '#6366f1',
    title: 'Track Every Expense',
    subtitle: 'Add income and expenses in seconds. Know exactly where your money goes.',
    bg: 'linear-gradient(135deg, rgba(99,102,241,0.12), rgba(139,92,246,0.08))',
  },
  {
    icon: Target,
    color: '#10b981',
    title: 'Set Smart Budgets',
    subtitle: 'Create monthly budgets per category and get instant alerts before you overspend.',
    bg: 'linear-gradient(135deg, rgba(16,185,129,0.12), rgba(5,150,105,0.08))',
  },
  {
    icon: PieChart,
    color: '#f59e0b',
    title: 'Analyze Your Spending',
    subtitle: 'Beautiful charts and insights that help you understand your financial habits.',
    bg: 'linear-gradient(135deg, rgba(245,158,11,0.12), rgba(234,88,12,0.08))',
  },
];

const CURRENCIES = [
  { code: 'INR', label: 'Indian Rupee', symbol: '₹' },
  { code: 'USD', label: 'US Dollar', symbol: '$' },
  { code: 'EUR', label: 'Euro', symbol: '€' },
  { code: 'GBP', label: 'British Pound', symbol: '£' },
  { code: 'JPY', label: 'Japanese Yen', symbol: '¥' },
];

const Onboarding: React.FC = () => {
  const { completeOnboarding } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0); // 0,1,2 = slides, 3 = currency setup
  const [currency, setCurrency] = useState('INR');
  const [direction, setDirection] = useState(1);

  const total = SLIDES.length; // 3 slides + 1 setup step

  const goNext = () => {
    setDirection(1);
    setStep(s => s + 1);
  };
  const goPrev = () => {
    setDirection(-1);
    setStep(s => s - 1);
  };
  const skip = async () => {
    await completeOnboarding('INR');
    navigate('/dashboard', { replace: true });
  };
  const finish = async () => {
    await completeOnboarding(currency);
    navigate('/dashboard', { replace: true });
  };

  const variants = {
    enter: (dir: number) => ({ x: dir > 0 ? 60 : -60, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (dir: number) => ({ x: dir > 0 ? -60 : 60, opacity: 0 }),
  };

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        {/* Logo */}
        <div className={styles.logoRow}>
          <div className={styles.logoIcon}><TrendingUp size={20} /></div>
          <span className={styles.logoText}>FinPilot</span>
          {step < total && (
            <button className={styles.skipBtn} onClick={skip}>
              <SkipForward size={14} /> Skip
            </button>
          )}
        </div>

        {/* Slide content or Setup step */}
        <div className={styles.slideArea}>
          <AnimatePresence mode="wait" custom={direction}>
            {step < total ? (
              <motion.div
                key={step}
                custom={direction}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.3, ease: 'easeInOut' }}
                className={styles.slide}
                style={{ background: SLIDES[step].bg }}
              >
                {React.createElement(SLIDES[step].icon, {
                  size: 64,
                  color: SLIDES[step].color,
                  className: styles.slideIcon,
                })}
                <h2 className={styles.slideTitle}>{SLIDES[step].title}</h2>
                <p className={styles.slideSubtitle}>{SLIDES[step].subtitle}</p>
              </motion.div>
            ) : (
              <motion.div
                key="setup"
                custom={direction}
                variants={variants}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.3 }}
                className={styles.setupSlide}
              >
                <div className={styles.setupIcon}>
                  <CheckCircle size={48} color="#6366f1" />
                </div>
                <h2 className={styles.slideTitle}>One last thing</h2>
                <p className={styles.slideSubtitle}>Choose your preferred currency for tracking.</p>

                <div className={styles.currencyGrid}>
                  {CURRENCIES.map(c => (
                    <button
                      key={c.code}
                      className={`${styles.currencyBtn} ${currency === c.code ? styles.currencyActive : ''}`}
                      onClick={() => setCurrency(c.code)}
                    >
                      <span className={styles.currencySymbol}>{c.symbol}</span>
                      <span className={styles.currencyCode}>{c.code}</span>
                      <span className={styles.currencyLabel}>{c.label}</span>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Dots */}
        <div className={styles.dots}>
          {[...SLIDES, { id: 'setup' }].map((_, i) => (
            <div
              key={i}
              className={`${styles.dot} ${step === i ? styles.dotActive : ''}`}
            />
          ))}
        </div>

        {/* Navigation */}
        <div className={styles.navRow}>
          {step > 0 ? (
            <button className={styles.prevBtn} onClick={goPrev}>
              <ChevronLeft size={18} /> Back
            </button>
          ) : <div />}

          {step < total ? (
            <motion.button
              className={styles.nextBtn}
              onClick={goNext}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
            >
              {step === total - 1 ? 'Set Up Account' : 'Next'}
              <ChevronRight size={18} />
            </motion.button>
          ) : (
            <motion.button
              className={styles.finishBtn}
              onClick={finish}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
            >
              Get Started! 🚀
            </motion.button>
          )}
        </div>
      </div>
    </div>
  );
};

export default Onboarding;
