import React from 'react';
import { formatMoney } from '../lib/money';
import { useApp } from '../context/AppContext';

interface PriceProps {
  amountMinor: number;
  className?: string;
  showOriginalIfConverted?: boolean;
  /** Linterna screens: brand font with tabular figures instead of the legacy monospace. */
  linterna?: boolean;
}

export const Price: React.FC<PriceProps> = ({ amountMinor, className = '', showOriginalIfConverted = false, linterna = false }) => {
  const { currency, activeBranch, locale } = useApp();

  const formatted = formatMoney(amountMinor, {
    branchCurrency: activeBranch.currency,
    displayCurrency: currency,
    locale,
  });

  return (
    <span className={`inline-flex items-baseline gap-1 ${linterna ? 'tabular-nums' : 'font-mono-numbers'} ${className}`}>
      <span>{formatted.formatted}</span>
      {showOriginalIfConverted && formatted.isConverted && (
        <span className={linterna ? 'text-nota font-medium text-texto' : 'text-xs text-[rgb(var(--muted))] opacity-80'}>
          ({activeBranch.currency})
        </span>
      )}
    </span>
  );
};
