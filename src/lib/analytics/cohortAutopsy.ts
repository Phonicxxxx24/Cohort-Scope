import type {
  AutopsyExportOutput,
  AutopsyReportInput,
  CohortSegment,
  ExtractionBand,
  ExtractionIndexInput,
  ExtractionIndexResult,
  NormalizedLiquidityEvent,
  NormalizedPool,
  NormalizedTrade,
  PoolCohortClassification,
  PoolCohortRow,
  WashRatioLabel,
  WashRatioResult,
} from '@/lib/analytics/types';

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function roundTo(value: number, decimals = 2): number {
  if (!Number.isFinite(value)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Computes Wash-Volume Ratio = 24h Volume / Pool Reserve USD.
 * Thresholds: <3x Organic, 3-12x Elevated, >12x Wash-Suspect.
 */
export function computeWashRatio(volume24hUsd: number, reserveUsd: number): WashRatioResult {
  const safeVol = Number.isFinite(volume24hUsd) && volume24hUsd > 0 ? volume24hUsd : 0;
  const safeRes = Number.isFinite(reserveUsd) && reserveUsd > 0 ? reserveUsd : 0;

  let ratio = 0;
  if (safeRes > 0) {
    ratio = roundTo(safeVol / safeRes, 2);
  } else if (safeVol > 0) {
    ratio = 999;
  }

  let label: WashRatioLabel = 'Organic';
  if (ratio > 12) {
    label = 'Wash-Suspect';
  } else if (ratio >= 3) {
    label = 'Elevated';
  }

  return { ratio, label };
}

/**
 * Computes deterministic 0-100 Extraction Index combining sell-side share,
 * top-10 holder concentration, wash ratio penalty, net liquidity drain, and
 * optional onchain authority risk flags.
 * Bands: 0-35 Organic, 36-65 Mixed, 66-100 High Extraction.
 */
export function computeExtractionIndex(input: ExtractionIndexInput): ExtractionIndexResult {
  const sellShare = clamp(input.sellVolumeSharePct, 0, 100);
  const washRatio = Math.max(0, Number.isFinite(input.washRatio) ? input.washRatio : 0);
  const drainPct = clamp(input.netLiquidityDrainPct, 0, 100);

  // 1. Sell-side share (0..30)
  const sellPressure = roundTo(clamp(((sellShare - 35) / 55) * 30, 0, 30), 2);

  // 2. Top-10 holder concentration (0..25), omitted & re-normalized when null
  const hasHolderPct =
    input.top10HolderPct !== null && Number.isFinite(input.top10HolderPct);
  const holderConcentration = hasHolderPct
    ? roundTo(clamp((clamp(input.top10HolderPct as number, 0, 100) / 80) * 25, 0, 25), 2)
    : null;

  // 3. Wash-volume ratio penalty (0..25)
  let washChurnRaw = 0;
  if (washRatio <= 3) {
    washChurnRaw = (washRatio / 3) * 5;
  } else if (washRatio <= 12) {
    washChurnRaw = 5 + ((washRatio - 3) / 9) * 10;
  } else {
    washChurnRaw = 15 + clamp(((washRatio - 12) / 24) * 10, 0, 10);
  }
  const washChurn = roundTo(washChurnRaw, 2);

  // 4. Net liquidity drain (0..20)
  const liquidityDrain = roundTo(clamp((drainPct / 50) * 20, 0, 20), 2);

  // 5. Optional onchain mint/freeze authority penalties (+6 each)
  const authorityPenalty =
    (input.mintAuthorityActive ? 6 : 0) + (input.freezeAuthorityActive ? 6 : 0);

  const baseSum =
    sellPressure +
    (holderConcentration ?? 0) +
    washChurn +
    liquidityDrain;

  const normalizedCore = hasHolderPct ? baseSum : baseSum * (100 / 75);
  const score = Math.round(clamp(normalizedCore + authorityPenalty, 0, 100));

  let band: ExtractionBand = 'Organic';
  if (score > 65) {
    band = 'High Extraction';
  } else if (score > 35) {
    band = 'Mixed';
  }

  return {
    score,
    band,
    components: {
      sellPressure,
      holderConcentration,
      washChurn,
      liquidityDrain,
      authorityPenalty,
    },
  };
}

interface WalletFlowAccumulator {
  buyUsd: number;
  sellUsd: number;
  txCount: number;
  firstTradeTs: number;
}

/**
 * Segments recent trades and liquidity events deterministically into 4 cohorts:
 * Early Accumulators, Net LP Flow, Wash Churn, and Late Exit Liquidity,
 * preserving exact flow conservation across trade and LP USD volume.
 */
export function classifyPoolCohorts(
  trades: NormalizedTrade[],
  liquidityEvents: NormalizedLiquidityEvent[],
  reserveUsd = 0,
): PoolCohortClassification {
  const validTrades = [...trades]
    .filter((t) => Number.isFinite(t.volumeUsd) && t.volumeUsd > 0 && Number.isFinite(t.timestampMs))
    .sort((a, b) => (a.timestampMs !== b.timestampMs ? a.timestampMs - b.timestampMs : a.txHash.localeCompare(b.txHash)));

  const validLp = liquidityEvents.filter(
    (e) => Number.isFinite(e.amountUsd) && e.amountUsd > 0 && Number.isFinite(e.timestampMs),
  );

  let totalBuyUsd = 0;
  let totalSellUsd = 0;
  const walletMap = new Map<string, WalletFlowAccumulator>();

  for (const trade of validTrades) {
    const walletKey = trade.traderAddress || `anon:${trade.txHash}`;
    const current = walletMap.get(walletKey);
    if (!current) {
      walletMap.set(walletKey, {
        buyUsd: trade.kind === 'buy' ? trade.volumeUsd : 0,
        sellUsd: trade.kind === 'sell' ? trade.volumeUsd : 0,
        txCount: 1,
        firstTradeTs: trade.timestampMs,
      });
    } else {
      if (trade.kind === 'buy') {
        current.buyUsd += trade.volumeUsd;
      } else {
        current.sellUsd += trade.volumeUsd;
      }
      current.txCount += 1;
      if (trade.timestampMs < current.firstTradeTs) {
        current.firstTradeTs = trade.timestampMs;
      }
    }

    if (trade.kind === 'buy') {
      totalBuyUsd += trade.volumeUsd;
    } else {
      totalSellUsd += trade.volumeUsd;
    }
  }

  const minTs = validTrades.length > 0 ? validTrades[0].timestampMs : 0;
  const maxTs = validTrades.length > 0 ? validTrades[validTrades.length - 1].timestampMs : 0;
  const midpointTs =
    validTrades.length > 1
      ? validTrades[Math.floor((validTrades.length - 1) / 2)].timestampMs
      : (minTs + maxTs) / 2;

  let earlyUsd = 0;
  let earlyWallets = 0;
  let earlyTx = 0;

  let washUsd = 0;
  let washWallets = 0;
  let washTx = 0;

  let lateUsd = 0;
  let lateNetUsd = 0;
  let lateWallets = 0;
  let lateTx = 0;

  for (const acc of walletMap.values()) {
    const roundTripLeg = Math.min(acc.buyUsd, acc.sellUsd);
    const matchedWash = roundTripLeg * 2;
    const residual = acc.buyUsd - acc.sellUsd;

    if (matchedWash > 0) {
      washUsd += matchedWash;
      washWallets += 1;
      washTx += acc.txCount;
    }

    if (residual > 0) {
      if (acc.firstTradeTs <= midpointTs) {
        earlyUsd += residual;
        earlyWallets += 1;
        if (matchedWash === 0) earlyTx += acc.txCount;
      } else {
        lateUsd += residual;
        lateNetUsd += residual;
        lateWallets += 1;
        if (matchedWash === 0) lateTx += acc.txCount;
      }
    } else if (residual < 0) {
      const dumpAbs = Math.abs(residual);
      lateUsd += dumpAbs;
      lateNetUsd -= dumpAbs;
      lateWallets += 1;
      if (matchedWash === 0) lateTx += acc.txCount;
    }
  }

  let lpAddUsd = 0;
  let lpRemoveUsd = 0;
  const lpProviders = new Set<string>();
  for (const ev of validLp) {
    if (ev.providerAddress) lpProviders.add(ev.providerAddress);
    if (ev.kind === 'add') {
      lpAddUsd += ev.amountUsd;
    } else {
      lpRemoveUsd += ev.amountUsd;
    }
  }

  const totalTradeVolumeUsd = totalBuyUsd + totalSellUsd;
  const totalLpEventUsd = lpAddUsd + lpRemoveUsd;
  const netLpFlowUsd = lpAddUsd - lpRemoveUsd;
  const totalAnalyzedFlowUsd = totalTradeVolumeUsd + totalLpEventUsd;

  const drainDenominator = Math.max(reserveUsd, lpAddUsd, 1);
  const netLiquidityDrainPct =
    lpRemoveUsd > lpAddUsd
      ? roundTo(clamp(((lpRemoveUsd - lpAddUsd) / drainDenominator) * 100, 0, 100), 2)
      : 0;

  const sellVolumeSharePct =
    totalTradeVolumeUsd > 0 ? roundTo((totalSellUsd / totalTradeVolumeUsd) * 100, 2) : 50;

  const smartFlowUsd = earlyUsd + lpAddUsd;
  const freshExitFlowUsd = lateUsd + lpRemoveUsd;
  const combinedSmartFresh = smartFlowUsd + freshExitFlowUsd;

  let smartVsFreshRatio = 1;
  if (freshExitFlowUsd > 0) {
    smartVsFreshRatio = roundTo(clamp(smartFlowUsd / freshExitFlowUsd, 0, 10), 2);
  } else if (smartFlowUsd > 0) {
    smartVsFreshRatio = 10;
  }

  const smartFlowSharePct =
    combinedSmartFresh > 0
      ? roundTo((smartFlowUsd / combinedSmartFresh) * 100, 1)
      : 50;

  const shareOf = (usd: number): number =>
    totalAnalyzedFlowUsd > 0 ? roundTo((usd / totalAnalyzedFlowUsd) * 100, 1) : 0;

  const segments: [CohortSegment, CohortSegment, CohortSegment, CohortSegment] = [
    {
      key: 'early_accumulators',
      label: 'Early Accumulators',
      volumeUsd: roundTo(earlyUsd, 2),
      netUsd: roundTo(earlyUsd, 2),
      sharePct: shareOf(earlyUsd),
      walletCount: earlyWallets,
      txCount: earlyTx,
      tone: 'green',
    },
    {
      key: 'net_lp_flow',
      label: 'Net LP Flow',
      volumeUsd: roundTo(totalLpEventUsd, 2),
      netUsd: roundTo(netLpFlowUsd, 2),
      sharePct: shareOf(totalLpEventUsd),
      walletCount: lpProviders.size,
      txCount: validLp.length,
      tone: 'blue',
    },
    {
      key: 'wash_churn',
      label: 'Wash Churn',
      volumeUsd: roundTo(washUsd, 2),
      netUsd: 0,
      sharePct: shareOf(washUsd),
      walletCount: washWallets,
      txCount: washTx,
      tone: 'amber',
    },
    {
      key: 'late_exit_liquidity',
      label: 'Late Exit Liquidity',
      volumeUsd: roundTo(lateUsd, 2),
      netUsd: roundTo(lateNetUsd, 2),
      sharePct: shareOf(lateUsd),
      walletCount: lateWallets,
      txCount: lateTx,
      tone: 'red',
    },
  ];

  return {
    segments,
    totalAnalyzedFlowUsd: roundTo(totalAnalyzedFlowUsd, 2),
    totalTradeVolumeUsd: roundTo(totalTradeVolumeUsd, 2),
    totalLpEventUsd: roundTo(totalLpEventUsd, 2),
    netLpFlowUsd: roundTo(netLpFlowUsd, 2),
    netLiquidityDrainPct,
    sellVolumeSharePct,
    smartFlowUsd: roundTo(smartFlowUsd, 2),
    freshExitFlowUsd: roundTo(freshExitFlowUsd, 2),
    smartVsFreshRatio,
    smartFlowSharePct,
    uniqueTraders: walletMap.size,
    analyzedTradesCount: validTrades.length,
    analyzedLpEventsCount: validLp.length,
  };
}

/**
 * Evaluates a megafilter pool row deterministically when full trade history isn't loaded yet.
 */
export function scorePoolSummary(pool: NormalizedPool): PoolCohortRow {
  const totalTx = pool.buys24h + pool.sells24h;
  const sellVolumeSharePct =
    totalTx > 0 ? roundTo((pool.sells24h / totalTx) * 100, 2) : 50;

  const washRatio = computeWashRatio(pool.volume24hUsd, pool.reserveUsd);

  // Observed sell-imbalance outflow pressure on red pools (zero arbitrary constants)
  const sellImbalanceShare =
    pool.priceChange24hPct < 0 && pool.sells24h > pool.buys24h && totalTx > 0
      ? (pool.sells24h - pool.buys24h) / totalTx
      : 0;
  const netSellOutflowUsd = pool.volume24hUsd * sellImbalanceShare;
  const netLiquidityDrainPct =
    sellImbalanceShare > 0
      ? pool.reserveUsd > 0
        ? roundTo(clamp((netSellOutflowUsd / pool.reserveUsd) * 100, 0, 100), 2)
        : 100
      : 0;

  const extractionIndex = computeExtractionIndex({
    sellVolumeSharePct,
    top10HolderPct: null,
    washRatio: washRatio.ratio,
    netLiquidityDrainPct,
  });

  const buyRatio = totalTx > 0 ? pool.buys24h / totalTx : 0.5;
  const smartVsFreshRatio = roundTo(
    clamp((buyRatio / Math.max(1 - buyRatio, 0.1)) * (washRatio.ratio > 12 ? 0.5 : 1), 0.1, 10),
    2,
  );

  return {
    ...pool,
    washRatio,
    extractionIndex,
    sellVolumeSharePct,
    netLiquidityDrainPct,
    smartVsFreshRatio,
  };
}

export function formatCompactUsd(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  if (abs >= 1) return `${sign}$${abs.toFixed(2)}`;
  if (abs > 0) return `${sign}$${abs.toFixed(4)}`;
  return '$0.00';
}

function formatPriceUsd(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return '$0.00';
  if (price >= 1) return `$${price.toFixed(2)}`;
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  return `$${price.toFixed(6)}`;
}

function formatSignedPct(pct: number): string {
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(1)}%`;
}

/**
 * Deterministically builds a 4-post X thread (each post <= 280 chars) and Markdown report
 * citing live numbers, verifiable SHA-256 DataReceipt hash, and CoinGecko attribution.
 */
export function buildAutopsyXThread(input: AutopsyReportInput): AutopsyExportOutput {
  const [early, lp, wash, late] = input.cohorts.segments;
  const shortHash = input.primaryReceipt.sha256.slice(0, 12);
  const pair = `${input.baseSymbol}/${input.quoteSymbol}`;
  const signedLp =
    input.cohorts.analyzedLpEventsCount > 0
      ? `${input.cohorts.netLpFlowUsd >= 0 ? '+' : ''}${formatCompactUsd(input.cohorts.netLpFlowUsd)}`
      : 'Untracked';

  const mintBadge = input.mintVerification
    ? `Mint:${input.mintVerification.mintAuthorityActive ? 'ON' : 'OFF'} Freeze:${input.mintVerification.freezeAuthorityActive ? 'ON' : 'OFF'}`
    : 'Mint:Unchecked';

  const post1 = `1/4 Cohort Autopsy: ${pair} (${input.dexName})
Price ${formatPriceUsd(input.priceUsd)} (${formatSignedPct(input.priceChange24hPct)}) | 24h Vol ${formatCompactUsd(input.volume24hUsd)} | LP ${formatCompactUsd(input.reserveUsd)}
Extraction Index: ${input.extractionIndex.score}/100 (${input.extractionIndex.band})`;

  const lpPostLine =
    input.cohorts.analyzedLpEventsCount > 0
      ? `${signedLp} (${lp.sharePct}%)`
      : 'N/A (LP events untracked)';

  const post2 = `2/4 Flow Breakdown (${input.cohorts.analyzedTradesCount} trades):
- Early Accumulators: ${early.sharePct}% (${formatCompactUsd(early.volumeUsd)})
- Net LP Flow: ${lpPostLine}
- Wash Churn: ${wash.sharePct}% (${input.washRatio.ratio}x ${input.washRatio.label})
- Late Exit Liq: ${late.sharePct}%`;

  const lpDrainText =
    input.cohorts.analyzedLpEventsCount > 0
      ? `LP Drain: ${input.cohorts.netLiquidityDrainPct}%`
      : 'LP Events: Untracked';

  const post3 = `3/4 Market Mechanics & Risk:
Smart/Fresh Ratio: ${input.cohorts.smartVsFreshRatio}x | Sell Share: ${input.cohorts.sellVolumeSharePct}%
${lpDrainText}${input.top10HolderPct !== null ? ` | Top-10 Holders: ${input.top10HolderPct.toFixed(1)}%` : ''}
Solana RPC: ${mintBadge}`;

  const post4 = `4/4 Verifiable Provenance (CohortScope):
Receipt ${input.primaryReceipt.id}
SHA-256: ${shortHash}...
Fetched: ${input.primaryReceipt.fetchedAtUtc.slice(0, 19)}Z
Powered by CoinGecko API (coingecko.com/en/api)`;

  const markdownBrief = [
    `# CohortScope Autopsy Brief: ${pair} (${input.dexName})`,
    '',
    `- **Pool Address:** \`${input.poolAddress}\``,
    `- **Verdict:** **${input.extractionIndex.band}** (Extraction Index: **${input.extractionIndex.score}/100**)`,
    `- **Wash-Volume Ratio:** **${input.washRatio.ratio}x** (${input.washRatio.label})`,
    `- **Spot Price:** ${formatPriceUsd(input.priceUsd)} (${formatSignedPct(input.priceChange24hPct)} 24h)`,
    `- **24h Volume / Pool LP:** ${formatCompactUsd(input.volume24hUsd)} / ${formatCompactUsd(input.reserveUsd)}`,
    '',
    '## 4-Cohort Flow Breakdown',
    '',
    '| Cohort | Flow Volume (USD) | Net Direction (USD) | Share | Wallets |',
    '| --- | ---: | ---: | ---: | ---: |',
    `| Early Accumulators | ${formatCompactUsd(early.volumeUsd)} | ${early.netUsd >= 0 ? '+' : ''}${formatCompactUsd(early.netUsd)} | ${early.sharePct}% | ${early.walletCount} |`,
    `| Net LP Flow | ${input.cohorts.analyzedLpEventsCount > 0 ? formatCompactUsd(lp.volumeUsd) : 'Untracked'} | ${signedLp} | ${input.cohorts.analyzedLpEventsCount > 0 ? `${lp.sharePct}%` : 'N/A'} | ${lp.walletCount} |`,
    `| Wash Churn | ${formatCompactUsd(wash.volumeUsd)} | $0.00 | ${wash.sharePct}% | ${wash.walletCount} |`,
    `| Late Exit Liquidity | ${formatCompactUsd(late.volumeUsd)} | ${late.netUsd >= 0 ? '+' : ''}${formatCompactUsd(late.netUsd)} | ${late.sharePct}% | ${late.walletCount} |`,
    '',
    '## Risk & Solana Mainnet Authority Check',
    '',
    `- **Smart vs. Fresh Ratio:** ${input.cohorts.smartVsFreshRatio}x (${input.cohorts.smartFlowSharePct}% smart share)`,
    `- **Sell-Side Share:** ${input.cohorts.sellVolumeSharePct}%`,
    `- **Net Liquidity Drain:** ${input.cohorts.analyzedLpEventsCount > 0 ? `${input.cohorts.netLiquidityDrainPct}%` : 'Untracked (LP events unavailable)'}`,
    `- **Top-10 Holder Share:** ${input.top10HolderPct !== null ? `${input.top10HolderPct.toFixed(2)}%` : 'Unavailable'}`,
    `- **Solana Mainnet RPC:** ${
      input.mintVerification
        ? `Mint Authority ${input.mintVerification.mintAuthorityActive ? 'ACTIVE' : 'REVOKED'}, Freeze Authority ${input.mintVerification.freezeAuthorityActive ? 'ACTIVE' : 'REVOKED'} (Decimals: ${input.mintVerification.decimals})`
        : 'Authority verification unavailable'
    }`,
    '',
    '## Data Provenance',
    '',
    `- **Receipt ID:** \`${input.primaryReceipt.id}\``,
    `- **Endpoint:** \`${input.primaryReceipt.endpoint}\``,
    `- **Fetched UTC:** \`${input.primaryReceipt.fetchedAtUtc}\``,
    `- **SHA-256:** \`${input.primaryReceipt.sha256}\``,
    '',
    '_Powered by [CoinGecko API](https://www.coingecko.com/en/api)_',
  ].join('\n');

  return {
    xThread: [post1, post2, post3, post4],
    markdownBrief,
  };
}
