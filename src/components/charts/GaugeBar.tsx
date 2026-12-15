import React from 'react';

interface ExtractionGaugeBarProps {
  score: number;
}

/**
 * 4-segment green-to-red horizontal gauge bar with pointer tick (<10 SVG DOM nodes).
 */
export const ExtractionGaugeBar = React.memo(function ExtractionGaugeBar({
  score,
}: ExtractionGaugeBarProps) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const tickX = Number((4 + (clamped / 100) * 152).toFixed(1));

  return (
    <svg
      viewBox="0 0 160 18"
      className="h-[18px] w-full"
      aria-label={`Extraction index gauge at ${clamped} out of 100`}
    >
      <rect x="4" y="6" width="36" height="6" rx="1" fill="#0ECB81" />
      <rect x="42" y="6" width="37" height="6" rx="1" fill="#3B82F6" />
      <rect x="81" y="6" width="37" height="6" rx="1" fill="#F0B90B" />
      <rect x="120" y="6" width="36" height="6" rx="1" fill="#F6465D" />
      <rect x={tickX - 1.5} y="2" width="3" height="14" rx="1" fill="#EAECEF" />
    </svg>
  );
});

interface SmartFreshBarProps {
  smartSharePct: number;
}

/**
 * Horizontal emerald-to-coral gradient bar with white tick indicator (<8 SVG DOM nodes).
 */
export const SmartFreshBar = React.memo(function SmartFreshBar({
  smartSharePct,
}: SmartFreshBarProps) {
  const clamped = Math.max(
    0,
    Math.min(100, Number.isFinite(smartSharePct) ? smartSharePct : 50),
  );
  const tickX = Number((4 + (clamped / 100) * 152).toFixed(1));

  return (
    <svg
      viewBox="0 0 160 18"
      className="h-[18px] w-full"
      aria-label={`Smart flow share ${clamped}%`}
    >
      <defs>
        <linearGradient id="smartFreshGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#F6465D" />
          <stop offset="50%" stopColor="#F0B90B" />
          <stop offset="100%" stopColor="#0ECB81" />
        </linearGradient>
      </defs>
      <rect x="4" y="6" width="152" height="6" rx="1.5" fill="url(#smartFreshGrad)" />
      <rect x={tickX - 1.5} y="2" width="3" height="14" rx="1" fill="#EAECEF" />
    </svg>
  );
});
