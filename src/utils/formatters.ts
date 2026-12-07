export const getCurrencySymbol = (currency = 'INR'): string => {
  try {
    const parts = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      currencyDisplay: 'narrowSymbol',
    }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
};

export const formatCurrency = (amount: number, currency = 'INR'): string => {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(safeAmount);
  } catch {
    return `${currency} ${safeAmount.toFixed(0)}`;
  }
};

export const formatCompactCurrency = (amount: number, currency = 'INR'): string => {
  const symbol = getCurrencySymbol(currency);
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 1000) {
    return `${symbol}${(safe / 1000).toFixed(0)}k`;
  }
  return `${symbol}${safe.toFixed(0)}`;
};

export const formatDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const formatShortDate = (dateStr: string): string => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
};
