import React from 'react';

interface CoinGeckoBadgeProps {
  compact?: boolean;
  className?: string;
}

export function CoinGeckoBadge({ compact = false, className = '' }: CoinGeckoBadgeProps) {
  return (
    <a
      href="https://www.coingecko.com/en/api"
      target="_blank"
      rel="noopener noreferrer"
      className={`btn-black-shiny inline-flex items-center gap-1.5 rounded-full text-[#848E9C] hover:text-[#EAECEF] ${
        compact ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1 text-xs'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        className="inline-block h-2 w-2 shrink-0 rounded-full bg-[#0ECB81]"
      />
      <span className="font-medium whitespace-nowrap">Powered by CoinGecko API</span>
    </a>
  );
}
