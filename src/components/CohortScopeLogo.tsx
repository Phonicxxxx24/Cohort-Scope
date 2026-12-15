import React from 'react';

interface CohortScopeLogoProps {
  size?: 'sm' | 'md';
  showTag?: boolean;
}

export function CohortScopeLogo({ size = 'md', showTag = false }: CohortScopeLogoProps) {
  const iconSize = size === 'sm' ? 20 : 24;

  return (
    <span className="inline-flex items-center gap-2.5">
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1"
          y="1"
          width="22"
          height="22"
          rx="4"
          fill="#11151E"
          stroke="#1F2636"
          strokeWidth="1.5"
        />
        <rect x="4.5" y="5.5" width="5" height="3.5" rx="0.75" fill="#0ECB81" />
        <rect x="10.25" y="5.5" width="3.75" height="3.5" rx="0.75" fill="#3B82F6" />
        <rect x="14.75" y="5.5" width="2.5" height="3.5" rx="0.75" fill="#F0B90B" />
        <rect x="18" y="5.5" width="1.5" height="3.5" rx="0.75" fill="#F6465D" />
        <path
          d="M4.5 16.5L8.5 12.5L11.75 14.25L15.75 10.5L19.5 12.25"
          stroke="#0ECB81"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="15.75" cy="10.5" r="1.4" fill="#EAECEF" />
      </svg>
      <span
        className={`font-semibold tracking-tight text-[#EAECEF] ${
          size === 'sm' ? 'text-sm' : 'text-[15px]'
        }`}
      >
        Cohort<span className="text-[#0ECB81]">Scope</span>
      </span>
      {showTag && (
        <span className="hidden rounded border border-[#1F2636] bg-[#11151E] px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-[#848E9C] uppercase sm:inline-block">
          SOLANA
        </span>
      )}
    </span>
  );
}
