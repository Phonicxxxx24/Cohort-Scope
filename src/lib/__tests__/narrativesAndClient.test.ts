import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Coingecko from '@coingecko/coingecko-typescript';
import { scorePoolSummary } from '@/lib/analytics/cohortAutopsy';
import { computeTerminalSummaries, rankSolanaNarratives } from '@/lib/analytics/narratives';
import type { NormalizedCategory, NormalizedPool } from '@/lib/analytics/types';
import { clearCache } from '@/lib/cache';
import {
  fetchPoolOhlcv,
  fetchSolanaPoolsMegafilter,
  normalizeMegafilterPools,
} from '@/lib/coingecko/client';
import { clearReceipts, getReceiptById } from '@/lib/receipts';
import { verifyMintAuthoritiesOnchain } from '@/lib/solana/rpc';

describe('Narratives, CoinGecko client normalization, and Solana RPC guards', () => {
  const originalKey = process.env.COINGECKO_PRO_API_KEY;

  beforeEach(() => {
    clearCache();
    clearReceipts();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.COINGECKO_PRO_API_KEY;
    } else {
      process.env.COINGECKO_PRO_API_KEY = originalKey;
    }
  });

  it('ranks Solana-native and rotational narratives deterministically', () => {
    const categories: NormalizedCategory[] = [
      {
        id: 'layer-1',
        name: 'Layer 1',
        marketCapUsd: 900_000_000_000,
        marketCapChange24hPct: 4.2,
        volume24hUsd: 20_000_000_000,
        top3CoinsSymbols: ['bitcoin'],
      },
      {
        id: 'solana-meme-coins',
        name: 'Solana Meme',
        marketCapUsd: 8_000_000_000,
        marketCapChange24hPct: 12.5,
        volume24hUsd: 1_500_000_000,
        top3CoinsSymbols: ['dogwifcoin', 'bonk'],
      },
      {
        id: 'solana-ecosystem',
        name: 'Solana Ecosystem',
        marketCapUsd: 180_000_000_000,
        marketCapChange24hPct: 6.4,
        volume24hUsd: 7_000_000_000,
        top3CoinsSymbols: ['solana'],
      },
      {
        id: 'real-world-assets-rwa',
        name: 'Real World Assets (RWA)',
        marketCapUsd: 22_000_000_000,
        marketCapChange24hPct: 8.1,
        volume24hUsd: 900_000_000,
        top3CoinsSymbols: ['ondo-finance'],
      },
    ];

    const ranked = rankSolanaNarratives(categories);
    expect(ranked[0].id).toBe('solana-meme-coins');
    expect(ranked[0].isSolanaNative).toBe(true);
    expect(ranked[1].id).toBe('solana-ecosystem');
    expect(ranked[2].id).toBe('real-world-assets-rwa');
  });

  it('computes terminal mini-metrics and leader boxes from live pool cohorts', () => {
    const pools: NormalizedPool[] = [
      {
        poolAddress: 'PoolOrganic1',
        poolName: 'ORG / SOL',
        dexId: 'raydium',
        dexName: 'Raydium',
        cohort: 'mid',
        createdAtIso: '2026-12-12T00:00:00Z',
        ageHours: 72,
        baseTokenAddress: 'MintOrg1',
        baseTokenSymbol: 'ORG',
        baseTokenName: 'Organic Token',
        quoteTokenSymbol: 'SOL',
        priceUsd: 2.5,
        fdvUsd: 25_000_000,
        marketCapUsd: 25_000_000,
        reserveUsd: 500_000,
        volume1hUsd: 80_000,
        volume6hUsd: 350_000,
        volume24hUsd: 750_000,
        priceChange1hPct: 5.5,
        priceChange6hPct: 12.1,
        priceChange24hPct: 24.4,
        buys24h: 1_200,
        sells24h: 650,
        buyers24h: 450,
        sellers24h: 220,
        isRwa: false,
      },
      {
        poolAddress: 'PoolTrap1',
        poolName: 'CHURN / SOL',
        dexId: 'pumpswap',
        dexName: 'PumpSwap',
        cohort: 'fresh',
        createdAtIso: '2026-12-15T10:00:00Z',
        ageHours: 4,
        baseTokenAddress: 'MintTrap1',
        baseTokenSymbol: 'CHURN',
        baseTokenName: 'Churn Trap',
        quoteTokenSymbol: 'SOL',
        priceUsd: 0.01,
        fdvUsd: 400_000,
        marketCapUsd: 400_000,
        reserveUsd: 20_000,
        volume1hUsd: 120_000,
        volume6hUsd: 300_000,
        volume24hUsd: 600_000,
        priceChange1hPct: -18,
        priceChange6hPct: -32,
        priceChange24hPct: -48,
        buys24h: 150,
        sells24h: 850,
        buyers24h: 60,
        sellers24h: 390,
        isRwa: false,
      },
    ];

    const rows = pools.map(scorePoolSummary);
    const summaries = computeTerminalSummaries(rows, [], {
      epoch: 712,
      slotIndex: 200_000,
      slotsInEpoch: 432_000,
      absoluteSlot: 307_784_000,
      slotProgressPct: 46.3,
      circulatingSol: 486_000_000,
      totalSol: 590_000_000,
      fetchedAtUtc: '2026-12-15T12:00:00Z',
    }, { solPriceUsd: 215.4 });

    expect(summaries.metrics.survival7dPct).toBe(100);
    expect(summaries.counts.totalPools).toBe(2);
    expect(summaries.leaders.marketPulse.mainnetEpoch).toBe(712);
    expect(summaries.leaders.marketPulse.solPriceUsd).toBe(215.4);
    expect(summaries.leaders.organicSurvivors['24h'][0].baseTokenSymbol).toBe('ORG');
    expect(summaries.leaders.washDrainTraps['24h'][0].baseTokenSymbol).toBe('CHURN');
  });

  it('returns API_KEY_MISSING cleanly when COINGECKO_PRO_API_KEY is absent', async () => {
    delete process.env.COINGECKO_PRO_API_KEY;
    const result = await fetchSolanaPoolsMegafilter({ sort: 'h24_volume_usd_desc' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('API_KEY_MISSING');
    }
  });

  it('sorts and deduplicates OHLCV timestamps and records a verifiable DataReceipt', async () => {
    const fakeClient = {
      onchain: {
        networks: {
          pools: {
            ohlcv: {
              getTimeframe: vi.fn(async () => ({
                data: {
                  id: 'ohlcv-test',
                  type: 'ohlcv',
                  attributes: {
                    ohlcv_list: [
                      [1_734_264_000_000, 1.2, 1.3, 1.1, 1.25, 10_000],
                      [1_734_260_400, 1.0, 1.25, 0.95, 1.2, 8_000],
                      [1_734_264_000, 1.2, 1.35, 1.1, 1.3, 12_000],
                    ],
                  },
                },
                meta: {
                  base: { address: 'Mint1', symbol: 'TEST', name: 'Test' },
                  quote: { address: 'So111', symbol: 'SOL', name: 'Solana' },
                },
              })),
            },
          },
        },
      },
    } as unknown as Coingecko;

    const result = await fetchPoolOhlcv('PoolTest1', 'hour', 100, fakeClient);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.candles).toHaveLength(2);
      expect(result.data.candles[0].time).toBe(1_734_260_400);
      expect(result.data.candles[1].time).toBe(1_734_264_000);
      expect(result.data.candles[1].close).toBe(1.3);
      expect(getReceiptById(result.receipt.id)).not.toBeNull();
    }
  });

  it('normalizes CoinGecko megafilter included metadata accurately', () => {
    const normalized = normalizeMegafilterPools(
      {
        data: [
          {
            id: 'solana_PoolXYZ',
            type: 'pool',
            attributes: {
              address: 'PoolXYZ',
              name: 'WIF / SOL',
              pool_created_at: '2026-12-15T10:00:00.000Z',
              base_token_price_usd: '2.45',
              base_token_price_native_currency: '0.011',
              base_token_price_quote_token: '0.011',
              quote_token_price_base_token: '90.9',
              quote_token_price_native_currency: '1',
              quote_token_price_usd: '220',
              fdv_usd: '2450000000',
              market_cap_usd: '2450000000',
              reserve_in_usd: '5000000',
              price_change_percentage: { h1: '1.2', h6: '4.5', h24: '9.8' },
              volume_usd: { h1: '100000', h6: '450000', h24: '1200000' },
              transactions: {
                h24: { buys: 400, sells: 300, buyers: 180, sellers: 140 },
              },
            },
            relationships: {
              base_token: { data: { id: 'solana_MintWIF', type: 'token' } },
              quote_token: { data: { id: 'solana_So111', type: 'token' } },
              dex: { data: { id: 'raydium', type: 'dex' } },
            },
          },
        ],
        included: [
          {
            id: 'solana_MintWIF',
            type: 'token',
            attributes: { address: 'MintWIF', symbol: 'WIF', name: 'dogwifhat' },
          },
          {
            id: 'solana_So111',
            type: 'token',
            attributes: { address: 'So111', symbol: 'SOL', name: 'Solana' },
          },
          {
            id: 'raydium',
            type: 'dex',
            attributes: { name: 'Raydium' },
          },
        ],
      },
      { nowMs: Date.parse('2026-12-15T16:00:00.000Z') },
    );

    expect(normalized).toHaveLength(1);
    expect(normalized[0].baseTokenAddress).toBe('MintWIF');
    expect(normalized[0].baseTokenSymbol).toBe('WIF');
    expect(normalized[0].dexName).toBe('Raydium');
    expect(normalized[0].cohort).toBe('fresh');
    expect(normalized[0].ageHours).toBe(6);
  });

  it('rejects malformed Solana mint addresses before calling RPC', async () => {
    const res = await verifyMintAuthoritiesOnchain('not-a-valid-mint');
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('INVALID_ADDRESS');
    }
  });
});
