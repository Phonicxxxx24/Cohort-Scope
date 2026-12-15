import { Keypair } from '@solana/web3.js';
import type Coingecko from '@coingecko/coingecko-typescript';
import { describe, expect, it, vi } from 'vitest';
import { buildWalletAutopsy } from '@/lib/analytics/walletAutopsy';
import {
  type NormalizedWalletPnl,
  type NormalizedWalletTrade,
  resolveSolanaPoolForTarget,
} from '@/lib/coingecko/client';
import { createDataReceipt } from '@/lib/receipts';
import { detectSolanaTargetType } from '@/lib/solana/rpc';

const WALLET_A = Keypair.generate().publicKey.toBase58();
const MINT_A = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const POOL_DEEP = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
const POOL_SHALLOW = '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm';

function makePnl(
  overrides: Partial<NormalizedWalletPnl> = {},
): NormalizedWalletPnl {
  return {
    walletAddress: WALLET_A,
    totalRealizedPnlUsd: 18_400,
    totalUnrealizedPnlUsd: 4_200,
    totalTokens: 3,
    tokenStats: [
      {
        address: MINT_A,
        symbol: 'BONK',
        name: 'Bonk',
        network: 'solana',
        realizedPnlUsd: 15_000,
        unrealizedPnlUsd: 4_200,
        totalBuyUsd: 20_000,
        totalSellUsd: 35_000,
        totalBuyCount: 3,
        totalSellCount: 2,
        avgBuyPriceUsd: 0.000015,
        avgSellPriceUsd: 0.000028,
      },
      {
        address: POOL_DEEP,
        symbol: 'JUP',
        name: 'Jupiter',
        network: 'solana',
        realizedPnlUsd: 4_400,
        unrealizedPnlUsd: 0,
        totalBuyUsd: 10_000,
        totalSellUsd: 14_400,
        totalBuyCount: 2,
        totalSellCount: 2,
        avgBuyPriceUsd: 0.85,
        avgSellPriceUsd: 1.22,
      },
      {
        address: POOL_SHALLOW,
        symbol: 'MISS',
        name: 'Miss',
        network: 'solana',
        realizedPnlUsd: -1_000,
        unrealizedPnlUsd: 0,
        totalBuyUsd: 2_000,
        totalSellUsd: 1_000,
        totalBuyCount: 1,
        totalSellCount: 1,
        avgBuyPriceUsd: 0.1,
        avgSellPriceUsd: 0.05,
      },
    ],
    ...overrides,
  };
}

describe('Wallet Forensic Autopsy & Resolvers', () => {
  it('classifies Smart Accumulator and computes PnL, win rate, winners, losers, and receipts', () => {
    const receipt = createDataReceipt({
      endpoint: `/onchain/wallets/${WALLET_A}/pnl`,
      payload: { ok: true },
    });
    const trades: NormalizedWalletTrade[] = [
      {
        txHash: 't1',
        timestampMs: 1_000,
        kind: 'buy',
        volumeUsd: 5_000,
        isAnomalous: false,
        poolAddress: POOL_DEEP,
        poolDex: 'raydium',
        fromTokenAddress: MINT_A,
        toTokenAddress: POOL_DEEP,
        priceFromUsd: 1,
        priceToUsd: 0.00002,
      },
    ];

    const autopsy = buildWalletAutopsy(
      WALLET_A,
      makePnl(),
      trades,
      {
        address: WALLET_A,
        lamports: 12_500_000_000,
        sol: 12.5,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
      [receipt],
    );

    expect(autopsy.archetype).toBe('Smart Accumulator');
    expect(autopsy.realizedPnlUsd).toBe(18_400);
    expect(autopsy.unrealizedPnlUsd).toBe(4_200);
    expect(autopsy.totalPnlUsd).toBe(22_600);
    expect(autopsy.winRatePct).toBe(66.7);
    expect(autopsy.anomalousTradeCount).toBe(0);
    expect(autopsy.topWinningTokens[0].symbol).toBe('BONK');
    expect(autopsy.topLosingTokens[0].symbol).toBe('MISS');
    expect(autopsy.attribution).toBe('Powered by CoinGecko API');
    expect(autopsy.receipts).toHaveLength(1);
    expect(autopsy.markdownSummary).toContain('Powered by [CoinGecko API]');
  });

  it('flags High-Frequency / Wash Churner when anomalous trades exceed threshold', () => {
    const anomalousTrades: NormalizedWalletTrade[] = Array.from(
      { length: 5 },
      (_, idx) => ({
        txHash: `anom_${idx}`,
        timestampMs: 1_000 + idx * 100,
        kind: idx % 2 === 0 ? ('buy' as const) : ('sell' as const),
        volumeUsd: 2_500,
        isAnomalous: idx < 4,
        poolAddress: POOL_DEEP,
        poolDex: 'raydium',
        fromTokenAddress: MINT_A,
        toTokenAddress: POOL_DEEP,
        priceFromUsd: 1,
        priceToUsd: 1,
      }),
    );

    const autopsy = buildWalletAutopsy(
      WALLET_A,
      makePnl({ totalRealizedPnlUsd: 120, totalUnrealizedPnlUsd: 0 }),
      anomalousTrades,
      null,
      [],
    );

    expect(autopsy.archetype).toBe('High-Frequency / Wash Churner');
    expect(autopsy.anomalousTradeCount).toBe(4);
    expect(autopsy.anomalousSharePct).toBe(80);
  });

  it('classifies Late Exit Liquidity for negative PnL and low win rate', () => {
    const autopsy = buildWalletAutopsy(
      WALLET_A,
      makePnl({
        totalRealizedPnlUsd: -9_500,
        totalUnrealizedPnlUsd: -1_200,
        tokenStats: [
          {
            address: POOL_SHALLOW,
            symbol: 'RUG',
            name: 'RugToken',
            network: 'solana',
            realizedPnlUsd: -9_500,
            unrealizedPnlUsd: -1_200,
            totalBuyUsd: 12_000,
            totalSellUsd: 2_500,
            totalBuyCount: 2,
            totalSellCount: 1,
            avgBuyPriceUsd: 0.5,
            avgSellPriceUsd: 0.1,
          },
        ],
      }),
      [],
      null,
      [],
    );

    expect(autopsy.archetype).toBe('Late Exit Liquidity');
    expect(autopsy.totalPnlUsd).toBe(-10_700);
    expect(autopsy.winRatePct).toBe(0);
  });

  it('detects ticker strings immediately without RPC calls', async () => {
    expect(await detectSolanaTargetType('BONK')).toBe('ticker');
    expect(await detectSolanaTargetType('$WIF')).toBe('ticker');
  });

  it('resolves Base58 mint to highest-reserve Solana pool and searches tickers', async () => {
    const fakeSdk = {
      onchain: {
        networks: {
          tokens: {
            pools: {
              get: vi.fn(async () => ({
                data: [
                  {
                    id: `solana_${POOL_SHALLOW}`,
                    type: 'pool',
                    attributes: {
                      address: POOL_SHALLOW,
                      name: 'USDC / SOL',
                      pool_created_at: '2026-12-01T00:00:00Z',
                      base_token_price_usd: '1.0',
                      fdv_usd: null,
                      market_cap_usd: null,
                      reserve_in_usd: '25000',
                      price_change_percentage: { h24: '0.1' },
                      volume_usd: { h24: '50000' },
                      transactions: { h24: { buys: 10, sells: 10 } },
                    },
                    relationships: {
                      base_token: { data: { id: `solana_${MINT_A}` } },
                      quote_token: { data: { id: 'solana_So111' } },
                      dex: { data: { id: 'orca' } },
                    },
                  },
                  {
                    id: `solana_${POOL_DEEP}`,
                    type: 'pool',
                    attributes: {
                      address: POOL_DEEP,
                      name: 'USDC / SOL',
                      pool_created_at: '2026-12-01T00:00:00Z',
                      base_token_price_usd: '1.0',
                      fdv_usd: null,
                      market_cap_usd: null,
                      reserve_in_usd: '12500000',
                      price_change_percentage: { h24: '0.2' },
                      volume_usd: { h24: '8000000' },
                      transactions: { h24: { buys: 500, sells: 450 } },
                    },
                    relationships: {
                      base_token: { data: { id: `solana_${MINT_A}` } },
                      quote_token: { data: { id: 'solana_So111' } },
                      dex: { data: { id: 'raydium' } },
                    },
                  },
                ],
                included: [],
              })),
            },
          },
        },
        search: {
          pools: {
            get: vi.fn(async () => ({
              data: [
                {
                  id: `solana_${POOL_DEEP}`,
                  type: 'pool',
                  attributes: {
                    address: POOL_DEEP,
                    name: 'BONK / SOL',
                    pool_created_at: '2026-12-01T00:00:00Z',
                    base_token_price_usd: '0.00003',
                    fdv_usd: null,
                    market_cap_usd: null,
                    reserve_in_usd: '5000000',
                    price_change_percentage: { h24: '8.4' },
                    volume_usd: { h24: '12000000' },
                    transactions: { h24: { buys: 900, sells: 700 } },
                  },
                  relationships: {
                    base_token: { data: { id: `solana_${MINT_A}` } },
                    quote_token: { data: { id: 'solana_So111' } },
                    dex: { data: { id: 'raydium' } },
                    network: { data: { id: 'solana' } },
                  },
                },
              ],
              included: [
                {
                  id: `solana_${MINT_A}`,
                  type: 'token',
                  attributes: { address: MINT_A, symbol: 'BONK', name: 'Bonk' },
                },
              ],
            })),
          },
        },
      },
    } as unknown as Coingecko;

    const byMint = await resolveSolanaPoolForTarget(MINT_A, fakeSdk);
    expect(byMint.ok).toBe(true);
    if (byMint.ok) {
      expect(byMint.data.poolAddress).toBe(POOL_DEEP);
      expect(byMint.data.mintAddress).toBe(MINT_A);
    }

    const byTicker = await resolveSolanaPoolForTarget('BONK', fakeSdk);
    expect(byTicker.ok).toBe(true);
    if (byTicker.ok) {
      expect(byTicker.data.poolAddress).toBe(POOL_DEEP);
      expect(byTicker.data.mintAddress).toBe(MINT_A);
    }
  });
});
