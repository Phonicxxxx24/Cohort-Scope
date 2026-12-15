import { describe, expect, it } from 'vitest';
import {
  buildAutopsyXThread,
  classifyPoolCohorts,
  computeExtractionIndex,
  computeWashRatio,
  scorePoolSummary,
} from '@/lib/analytics/cohortAutopsy';
import type {
  NormalizedLiquidityEvent,
  NormalizedPool,
  NormalizedTrade,
} from '@/lib/analytics/types';
import { formatWashRatio } from '@/lib/format';
import { createDataReceipt } from '@/lib/receipts';

describe('Cohort Autopsy deterministic formulas', () => {
  it('computes Wash-Volume Ratio thresholds accurately', () => {
    expect(computeWashRatio(150_000, 100_000)).toEqual({
      ratio: 1.5,
      label: 'Organic',
    });
    expect(computeWashRatio(300_000, 100_000)).toEqual({
      ratio: 3,
      label: 'Elevated',
    });
    expect(computeWashRatio(1_200_000, 100_000)).toEqual({
      ratio: 12,
      label: 'Elevated',
    });
    expect(computeWashRatio(1_500_000, 100_000)).toEqual({
      ratio: 15,
      label: 'Wash-Suspect',
    });
    expect(computeWashRatio(50_000, 0)).toEqual({
      ratio: 999,
      label: 'Wash-Suspect',
    });
  });

  it('computes deterministic 0-100 Extraction Index bands', () => {
    const organic = computeExtractionIndex({
      sellVolumeSharePct: 38,
      top10HolderPct: 16,
      washRatio: 1.4,
      netLiquidityDrainPct: 0,
      mintAuthorityActive: false,
      freezeAuthorityActive: false,
    });
    expect(organic.score).toBeLessThanOrEqual(35);
    expect(organic.band).toBe('Organic');

    const mixed = computeExtractionIndex({
      sellVolumeSharePct: 58,
      top10HolderPct: 42,
      washRatio: 7.5,
      netLiquidityDrainPct: 12,
    });
    expect(mixed.score).toBeGreaterThan(35);
    expect(mixed.score).toBeLessThanOrEqual(65);
    expect(mixed.band).toBe('Mixed');

    const extractive = computeExtractionIndex({
      sellVolumeSharePct: 84,
      top10HolderPct: 78,
      washRatio: 28,
      netLiquidityDrainPct: 45,
      mintAuthorityActive: true,
      freezeAuthorityActive: true,
    });
    expect(extractive.score).toBeGreaterThan(65);
    expect(extractive.score).toBeLessThanOrEqual(100);
    expect(extractive.band).toBe('High Extraction');
  });

  it('re-normalizes Extraction Index cleanly when top10HolderPct is null', () => {
    const res = computeExtractionIndex({
      sellVolumeSharePct: 90,
      top10HolderPct: null,
      washRatio: 36,
      netLiquidityDrainPct: 50,
    });
    expect(res.components.holderConcentration).toBeNull();
    expect(res.score).toBe(100);
    expect(res.band).toBe('High Extraction');
  });

  it('classifies pool trades & LP events into 4 cohorts with exact volume conservation', () => {
    const trades: NormalizedTrade[] = [
      // Early accumulator: wallet_early buys $20k at t=1000 and $10k at t=2000
      {
        txHash: 'tx1',
        timestampMs: 1_000,
        kind: 'buy',
        volumeUsd: 20_000,
        priceUsd: 0.1,
        traderAddress: 'wallet_early',
      },
      {
        txHash: 'tx2',
        timestampMs: 2_000,
        kind: 'buy',
        volumeUsd: 10_000,
        priceUsd: 0.11,
        traderAddress: 'wallet_early',
      },
      // Wash trader: wallet_wash buys $15k and sells $15k -> $30k wash churn
      {
        txHash: 'tx3',
        timestampMs: 3_000,
        kind: 'buy',
        volumeUsd: 15_000,
        priceUsd: 0.12,
        traderAddress: 'wallet_wash',
      },
      {
        txHash: 'tx4',
        timestampMs: 4_000,
        kind: 'sell',
        volumeUsd: 15_000,
        priceUsd: 0.12,
        traderAddress: 'wallet_wash',
      },
      // Late exit buyer: wallet_late buys $8k at t=5000 (after midpoint)
      {
        txHash: 'tx5',
        timestampMs: 5_000,
        kind: 'buy',
        volumeUsd: 8_000,
        priceUsd: 0.14,
        traderAddress: 'wallet_late',
      },
      // Late net seller: wallet_dumper sells $12k at t=6000
      {
        txHash: 'tx6',
        timestampMs: 6_000,
        kind: 'sell',
        volumeUsd: 12_000,
        priceUsd: 0.13,
        traderAddress: 'wallet_dumper',
      },
    ];

    const lpEvents: NormalizedLiquidityEvent[] = [
      {
        txHash: 'lp1',
        timestampMs: 1_500,
        kind: 'add',
        amountUsd: 10_000,
        providerAddress: 'lp_1',
      },
      {
        txHash: 'lp2',
        timestampMs: 6_500,
        kind: 'remove',
        amountUsd: 25_000,
        providerAddress: 'lp_2',
      },
    ];

    const classification = classifyPoolCohorts(trades, lpEvents, 100_000);
    const [early, lp, wash, late] = classification.segments;

    expect(early.volumeUsd).toBe(30_000);
    expect(wash.volumeUsd).toBe(30_000);
    expect(late.volumeUsd).toBe(20_000); // 8k late buy + 12k sell dump
    expect(lp.volumeUsd).toBe(35_000);
    expect(lp.netUsd).toBe(-15_000);

    // Exact flow conservation check
    expect(early.volumeUsd + wash.volumeUsd + late.volumeUsd).toBe(
      classification.totalTradeVolumeUsd,
    );
    expect(early.volumeUsd + lp.volumeUsd + wash.volumeUsd + late.volumeUsd).toBe(
      classification.totalAnalyzedFlowUsd,
    );
    expect(classification.netLiquidityDrainPct).toBe(15);
    expect(classification.smartVsFreshRatio).toBe(0.89); // (30k+10k) / (20k+25k) = 40/45 = 0.89
  });

  it('builds a deterministic 4-post X thread and Markdown brief with receipt hash & attribution', () => {
    const trades: NormalizedTrade[] = [
      {
        txHash: 't1',
        timestampMs: 1_000,
        kind: 'buy',
        volumeUsd: 40_000,
        priceUsd: 1.25,
        traderAddress: 'smart_1',
      },
      {
        txHash: 't2',
        timestampMs: 2_000,
        kind: 'sell',
        volumeUsd: 10_000,
        priceUsd: 1.3,
        traderAddress: 'exit_1',
      },
    ];
    const cohorts = classifyPoolCohorts(trades, [], 250_000);
    const washRatio = computeWashRatio(150_000, 250_000);
    const extractionIndex = computeExtractionIndex({
      sellVolumeSharePct: cohorts.sellVolumeSharePct,
      top10HolderPct: 21.5,
      washRatio: washRatio.ratio,
      netLiquidityDrainPct: cohorts.netLiquidityDrainPct,
    });
    const receipt = createDataReceipt({
      endpoint: '/onchain/networks/solana/pools/Pool111/trades',
      payload: { tradesCount: 2 },
      fetchedAtUtc: '2026-12-15T12:00:00.000Z',
    });

    const exported = buildAutopsyXThread({
      poolAddress: 'Pool111111111111111111111111111111111111111',
      poolName: 'ALPHA / SOL',
      dexName: 'Raydium',
      baseSymbol: 'ALPHA',
      quoteSymbol: 'SOL',
      priceUsd: 1.25,
      reserveUsd: 250_000,
      volume24hUsd: 150_000,
      priceChange24hPct: 14.2,
      washRatio,
      extractionIndex,
      cohorts,
      top10HolderPct: 21.5,
      mintVerification: {
        mint: 'Mint111111111111111111111111111111111111111',
        mintAuthority: null,
        freezeAuthority: null,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        decimals: 6,
        supplyRaw: '1000000000000',
        supply: 1_000_000,
        tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        isToken2022: false,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
      primaryReceipt: receipt,
    });

    expect(exported.xThread).toHaveLength(4);
    for (const post of exported.xThread) {
      expect(post.length).toBeLessThanOrEqual(280);
    }
    expect(exported.xThread[0]).toContain('ALPHA/SOL');
    expect(exported.xThread[3]).toContain(receipt.id);
    expect(exported.xThread[3]).toContain(receipt.sha256.slice(0, 12));
    expect(exported.xThread[3]).toContain('Powered by CoinGecko API');

    expect(exported.markdownBrief).toContain(receipt.sha256);
    expect(exported.markdownBrief).toContain('Powered by [CoinGecko API]');
    expect(exported.markdownBrief).toContain('Mint Authority REVOKED');
    expect(exported.xThread[1]).toContain('N/A (LP events untracked)');
    expect(exported.xThread[2]).toContain('LP Events: Untracked');
    expect(exported.markdownBrief).toContain('Untracked (LP events unavailable)');
  });

  it('computes observed sell-imbalance drain and formats edge wash ratios cleanly', () => {
    const basePool: NormalizedPool = {
      poolAddress: 'Pool111111111111111111111111111111111111111',
      poolName: 'TEST / SOL',
      dexId: 'raydium',
      dexName: 'Raydium',
      cohort: 'mid',
      createdAtIso: '2026-12-13T00:00:00Z',
      ageHours: 48,
      baseTokenAddress: 'Mint111111111111111111111111111111111111111',
      baseTokenSymbol: 'TEST',
      baseTokenName: 'Test Token',
      quoteTokenSymbol: 'SOL',
      priceUsd: 0.5,
      reserveUsd: 100_000,
      volume1hUsd: 20_000,
      volume6hUsd: 80_000,
      volume24hUsd: 200_000,
      priceChange1hPct: 0,
      priceChange6hPct: 0,
      priceChange24hPct: -20,
      buys24h: 200,
      sells24h: 600,
      buyers24h: 120,
      sellers24h: 350,
      fdvUsd: 500_000,
      marketCapUsd: 500_000,
      isRwa: false,
    };

    const sellingScored = scorePoolSummary(basePool);
    // sellImbalanceShare = (600 - 200) / 800 = 0.5
    // netSellOutflowUsd = 200_000 * 0.5 = 100_000 => 100% of 100k reserve
    expect(sellingScored.netLiquidityDrainPct).toBe(100);

    const buyDominatedScored = scorePoolSummary({
      ...basePool,
      buys24h: 700,
      sells24h: 300,
      priceChange24hPct: 12,
    });
    expect(buyDominatedScored.netLiquidityDrainPct).toBe(0);

    expect(formatWashRatio(999, 0)).toBe('No LP');
    expect(formatWashRatio(0, 0)).toBe('0x');
    expect(formatWashRatio(1500, 100)).toBe('>999x');
    expect(formatWashRatio(2.5, 10_000)).toBe('2.5x');
  });
});
