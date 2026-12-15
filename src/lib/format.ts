import type { ExtractionBand, WashRatioLabel } from '@/lib/analytics/types';

export function formatUsd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '--';
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000_000) return `${sign}$${(abs / 1_000_000_000_000).toFixed(2)}T`;
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
  if (abs > 0) return `${sign}$${abs.toFixed(4)}`;
  return '$0.00';
}

export function formatTokenPrice(price: number | null | undefined): string {
  if (price === null || price === undefined || !Number.isFinite(price)) return '--';
  if (price === 0) return '$0.00';
  if (price >= 1_000) return `$${price.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

export function formatPct(pct: number | null | undefined): string {
  if (pct === null || pct === undefined || !Number.isFinite(pct)) return '--';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatAgeHours(ageHours: number | null | undefined): string {
  if (ageHours === null || ageHours === undefined || !Number.isFinite(ageHours)) return '--';
  if (ageHours < 1) return `${Math.max(1, Math.round(ageHours * 60))}m`;
  if (ageHours < 24) return `${Math.round(ageHours)}h`;
  return `${Math.round(ageHours / 24)}d`;
}

export function shortAddress(address: string, head = 4, tail = 4): string {
  if (!address || address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function formatWashRatio(ratio: number, reserveUsd?: number | null): string {
  if (reserveUsd !== undefined && reserveUsd !== null && reserveUsd <= 0) {
    return ratio > 0 ? 'No LP' : '0x';
  }
  if (!Number.isFinite(ratio) || ratio >= 999) {
    return '>999x';
  }
  return `${ratio}x`;
}

export function getExtractionCellTone(band: ExtractionBand): string {
  switch (band) {
    case 'Organic':
      return 'bg-[#0ECB81]/12 text-[#0ECB81] border-[#0ECB81]/30';
    case 'Mixed':
      return 'bg-[#F0B90B]/12 text-[#F0B90B] border-[#F0B90B]/30';
    case 'High Extraction':
      return 'bg-[#F6465D]/14 text-[#F6465D] border-[#F6465D]/35';
  }
}

export function getWashCellTone(label: WashRatioLabel): string {
  switch (label) {
    case 'Organic':
      return 'bg-[#0ECB81]/10 text-[#0ECB81] border-[#0ECB81]/25';
    case 'Elevated':
      return 'bg-[#F0B90B]/10 text-[#F0B90B] border-[#F0B90B]/25';
    case 'Wash-Suspect':
      return 'bg-[#F6465D]/14 text-[#F6465D] border-[#F6465D]/30';
  }
}
