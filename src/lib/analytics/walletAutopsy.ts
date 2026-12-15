import { formatCompactUsd, roundTo } from '@/lib/analytics/cohortAutopsy';
import type {
  NormalizedWalletPnl,
  NormalizedWalletTokenStat,
  NormalizedWalletTrade,
} from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';
import type { SolanaBalanceData } from '@/lib/solana/rpc';

export type WalletArchetype =
  | 'Smart Accumulator'
  | 'High-Frequency / Wash Churner'
  | 'Mixed / Active Trader'
  | 'Late Exit Liquidity';

export interface WalletAutopsyResult {
  walletAddress: string;
  archetype: WalletArchetype;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number;
  totalPnlUsd: number;
  totalTokens: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  recentTradesCount: number;
  anomalousTradeCount: number;
  anomalousSharePct: number;
  recentVolumeUsd: number;
  solBalance: SolanaBalanceData | null;
  topWinningTokens: NormalizedWalletTokenStat[];
  topLosingTokens: NormalizedWalletTokenStat[];
  evidenceBullets: string[];
  receipts: DataReceipt[];
  attribution: string;
  markdownSummary: string;
}

function formatSignedUsd(value: number): string {
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${formatCompactUsd(value)}`;
}

/**
 * Deterministically computes a forensic Wallet Autopsy from CoinGecko PnL,
 * recent Solana wallet trades, and live Solana RPC SOL balance.
 */
export function buildWalletAutopsy(
  walletAddress: string,
  pnlData: NormalizedWalletPnl,
  tradesData: NormalizedWalletTrade[],
  solBalance: SolanaBalanceData | null,
  receipts: DataReceipt[] = [],
): WalletAutopsyResult {
  const realizedPnlUsd = roundTo(pnlData.totalRealizedPnlUsd, 2);
  const unrealizedPnlUsd = roundTo(pnlData.totalUnrealizedPnlUsd, 2);
  const totalPnlUsd = roundTo(realizedPnlUsd + unrealizedPnlUsd, 2);

  const winners = pnlData.tokenStats.filter((t) => t.realizedPnlUsd > 0);
  const losers = pnlData.tokenStats.filter((t) => t.realizedPnlUsd < 0);
  const settledCount = winners.length + losers.length;
  const winRatePct =
    settledCount > 0 ? roundTo((winners.length / settledCount) * 100, 1) : 0;

  const topWinningTokens = [...winners]
    .sort((a, b) => b.realizedPnlUsd - a.realizedPnlUsd)
    .slice(0, 5);

  const topLosingTokens = [...losers]
    .sort((a, b) => a.realizedPnlUsd - b.realizedPnlUsd)
    .slice(0, 5);

  const recentTradesCount = tradesData.length;
  const anomalousTradeCount = tradesData.filter((t) => t.isAnomalous).length;
  const anomalousSharePct =
    recentTradesCount > 0
      ? roundTo((anomalousTradeCount / recentTradesCount) * 100, 1)
      : 0;

  const recentVolumeUsd = roundTo(
    tradesData.reduce(
      (sum, t) => sum + (Number.isFinite(t.volumeUsd) ? t.volumeUsd : 0),
      0,
    ),
    2,
  );
  const recentBuyCount = tradesData.filter((t) => t.kind === 'buy').length;
  const recentSellCount = tradesData.filter((t) => t.kind === 'sell').length;

  let archetype: WalletArchetype = 'Mixed / Active Trader';
  const highTwoWayChurn =
    recentTradesCount >= 20 &&
    recentBuyCount >= 8 &&
    recentSellCount >= 8 &&
    Math.abs(totalPnlUsd) < Math.max(recentVolumeUsd * 0.01, 500);

  if (anomalousTradeCount >= 3 || anomalousSharePct >= 20 || highTwoWayChurn) {
    archetype = 'High-Frequency / Wash Churner';
  } else if (
    totalPnlUsd > 0 &&
    (winRatePct >= 55 || (realizedPnlUsd > 0 && unrealizedPnlUsd >= 0 && winRatePct >= 50))
  ) {
    archetype = 'Smart Accumulator';
  } else if (
    totalPnlUsd < 0 &&
    (winRatePct < 45 || (realizedPnlUsd <= 0 && unrealizedPnlUsd < 0))
  ) {
    archetype = 'Late Exit Liquidity';
  }

  const sampleScope =
    pnlData.totalTokens > pnlData.tokenStats.length
      ? ` across top ${pnlData.tokenStats.length} tracked positions`
      : '';
  const evidenceBullets: string[] = [
    `Total PnL is ${formatSignedUsd(totalPnlUsd)} (${formatSignedUsd(realizedPnlUsd)} realized, ${formatSignedUsd(unrealizedPnlUsd)} unrealized) across ${pnlData.totalTokens} traded Solana tokens.`,
    `Win rate is ${winRatePct}% (${winners.length} winning vs. ${losers.length} losing settled positions${sampleScope}).`,
  ];

  if (topWinningTokens.length > 0) {
    const top = topWinningTokens[0];
    evidenceBullets.push(
      `Top winner: ${top.symbol} (${formatSignedUsd(top.realizedPnlUsd)} realized across ${top.totalBuyCount}B/${top.totalSellCount}S).`,
    );
  }

  if (topLosingTokens.length > 0) {
    const worst = topLosingTokens[0];
    evidenceBullets.push(
      `Largest drawdown: ${worst.symbol} (${formatSignedUsd(worst.realizedPnlUsd)} realized).`,
    );
  }

  if (recentTradesCount > 0) {
    evidenceBullets.push(
      `Analyzed ${recentTradesCount} recent DEX trades (${recentBuyCount} buys / ${recentSellCount} sells, ${formatCompactUsd(recentVolumeUsd)} volume) with ${anomalousTradeCount} anomalous trade flags (${anomalousSharePct}%).`,
    );
  } else {
    evidenceBullets.push(
      'No recent onchain wallet swap rows returned in the latest trade window.',
    );
  }

  if (solBalance) {
    evidenceBullets.push(
      `Live Solana Mainnet RPC balance: ${solBalance.sol.toFixed(4)} SOL.`,
    );
  }

  const primaryReceipt = receipts[0] ?? null;
  const markdownSummary = [
    `# CohortScope Wallet Autopsy: \`${walletAddress}\``,
    '',
    `- **Archetype:** **${archetype}**`,
    `- **Total PnL:** ${formatSignedUsd(totalPnlUsd)} (Realized ${formatSignedUsd(realizedPnlUsd)} | Unrealized ${formatSignedUsd(unrealizedPnlUsd)})`,
    `- **Win Rate:** ${winRatePct}% (${winners.length}W / ${losers.length}L across ${pnlData.totalTokens} tokens)`,
    `- **Anomalous Trades:** ${anomalousTradeCount}/${recentTradesCount} (${anomalousSharePct}%)`,
    `- **Live SOL Balance:** ${solBalance ? `${solBalance.sol.toFixed(4)} SOL` : 'Unavailable'}`,
    '',
    '## Evidence',
    ...evidenceBullets.map((b) => `- ${b}`),
    '',
    primaryReceipt
      ? `Receipt \`${primaryReceipt.id}\` (SHA-256: \`${primaryReceipt.sha256}\`)`
      : 'Verified via CoinGecko Analyst API & Solana Mainnet RPC',
    '',
    '_Powered by [CoinGecko API](https://www.coingecko.com/en/api)_',
  ].join('\n');

  return {
    walletAddress,
    archetype,
    realizedPnlUsd,
    unrealizedPnlUsd,
    totalPnlUsd,
    totalTokens: pnlData.totalTokens,
    winCount: winners.length,
    lossCount: losers.length,
    winRatePct,
    recentTradesCount,
    anomalousTradeCount,
    anomalousSharePct,
    recentVolumeUsd,
    solBalance,
    topWinningTokens,
    topLosingTokens,
    evidenceBullets,
    receipts,
    attribution: 'Powered by CoinGecko API',
    markdownSummary,
  };
}
