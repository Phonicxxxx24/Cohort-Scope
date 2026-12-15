import { Keypair, Transaction } from '@solana/web3.js';
import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NormalizedCategory,
  NormalizedLiquidityEvent,
  NormalizedPool,
  NormalizedTrade,
} from '@/lib/analytics/types';
import { clearCache } from '@/lib/cache';
import { clearReceipts, createDataReceipt, sha256Hex } from '@/lib/receipts';

const TEST_POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
const TEST_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TEST_WALLET = Keypair.generate().publicKey.toBase58();

const mockedCoinGecko = vi.hoisted(() => ({
  hasCoinGeckoApiKey: vi.fn(() => true),
  getCoinGeckoEnvMode: vi.fn(() => 'pro' as const),
  fetchGlobalMarketStats: vi.fn(),
  fetchSolSpotPrice: vi.fn(),
  fetchSolanaPoolsMegafilter: vi.fn(),
  fetchCoinCategories: vi.fn(),
  fetchPoolDetails: vi.fn(),
  fetchPoolTrades: vi.fn(),
  fetchPoolLiquidityEvents: vi.fn(),
  fetchPoolOhlcv: vi.fn(),
  fetchTokenSecurityInfo: vi.fn(),
  fetchWalletPnl: vi.fn(),
  fetchWalletTrades: vi.fn(),
}));

const mockedSolanaRpc = vi.hoisted(() => ({
  fetchSolanaPulse: vi.fn(),
  verifyMintAuthoritiesOnchain: vi.fn(),
  fetchWalletSolBalance: vi.fn(),
  createSolanaConnection: vi.fn(),
}));

vi.mock('@/lib/coingecko/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/coingecko/client')>();
  return {
    ...actual,
    hasCoinGeckoApiKey: mockedCoinGecko.hasCoinGeckoApiKey,
    getCoinGeckoEnvMode: mockedCoinGecko.getCoinGeckoEnvMode,
    fetchGlobalMarketStats: mockedCoinGecko.fetchGlobalMarketStats,
    fetchSolSpotPrice: mockedCoinGecko.fetchSolSpotPrice,
    fetchSolanaPoolsMegafilter: mockedCoinGecko.fetchSolanaPoolsMegafilter,
    fetchCoinCategories: mockedCoinGecko.fetchCoinCategories,
    fetchPoolDetails: mockedCoinGecko.fetchPoolDetails,
    fetchPoolTrades: mockedCoinGecko.fetchPoolTrades,
    fetchPoolLiquidityEvents: mockedCoinGecko.fetchPoolLiquidityEvents,
    fetchPoolOhlcv: mockedCoinGecko.fetchPoolOhlcv,
    fetchTokenSecurityInfo: mockedCoinGecko.fetchTokenSecurityInfo,
    fetchWalletPnl: mockedCoinGecko.fetchWalletPnl,
    fetchWalletTrades: mockedCoinGecko.fetchWalletTrades,
  };
});

vi.mock('@/lib/solana/rpc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/solana/rpc')>();
  return {
    ...actual,
    fetchSolanaPulse: mockedSolanaRpc.fetchSolanaPulse,
    verifyMintAuthoritiesOnchain: mockedSolanaRpc.verifyMintAuthoritiesOnchain,
    fetchWalletSolBalance: mockedSolanaRpc.fetchWalletSolBalance,
    createSolanaConnection: mockedSolanaRpc.createSolanaConnection,
  };
});

import { GET as getActionsJson, OPTIONS as optionsActionsJson } from '@/app/actions.json/route';
import {
  GET as getAutopsyAction,
  OPTIONS as optionsAutopsyAction,
  POST as postAutopsyAction,
} from '@/app/api/actions/autopsy/route';
import { GET as getAutopsyRoute } from '@/app/api/autopsy/[pool]/route';
import { GET as getHealthRoute } from '@/app/api/health/route';
import { GET as getOverviewRoute } from '@/app/api/overview/route';
import { GET as getReceiptRoute } from '@/app/api/receipts/[id]/route';
import { GET as getTerminalRoute } from '@/app/api/terminal/route';
import { GET as getWalletRoute } from '@/app/api/wallet/[address]/route';

function makePool(overrides: Partial<NormalizedPool> = {}): NormalizedPool {
  return {
    poolAddress: TEST_POOL,
    poolName: 'SOL / USDC',
    dexId: 'raydium',
    dexName: 'Raydium',
    cohort: 'mid',
    createdAtIso: '2026-12-13T00:00:00Z',
    ageHours: 48,
    baseTokenAddress: TEST_MINT,
    baseTokenSymbol: 'SOL',
    baseTokenName: 'Solana',
    quoteTokenSymbol: 'USDC',
    priceUsd: 215.5,
    fdvUsd: 120_000_000_000,
    marketCapUsd: 105_000_000_000,
    reserveUsd: 15_000_000,
    volume1hUsd: 800_000,
    volume6hUsd: 4_500_000,
    volume24hUsd: 12_000_000,
    priceChange1hPct: 1.4,
    priceChange6hPct: 3.2,
    priceChange24hPct: 6.5,
    buys24h: 3_100,
    sells24h: 2_100,
    buyers24h: 980,
    sellers24h: 640,
    isRwa: false,
    ...overrides,
  };
}

function makeSampleCategories(): NormalizedCategory[] {
  return [
    {
      id: 'solana-ecosystem',
      name: 'Solana Ecosystem',
      marketCapUsd: 185_000_000_000,
      marketCapChange24hPct: 5.8,
      volume24hUsd: 6_200_000_000,
      top3CoinsSymbols: ['solana', 'jupiter', 'raydium'],
    },
    {
      id: 'solana-meme-coins',
      name: 'Solana Meme',
      marketCapUsd: 9_100_000_000,
      marketCapChange24hPct: 11.4,
      volume24hUsd: 1_900_000_000,
      top3CoinsSymbols: ['bonk', 'dogwifcoin'],
    },
  ];
}

describe('Phase 2 API Routes & Solana Actions', () => {
  beforeEach(() => {
    clearCache();
    clearReceipts();
    vi.clearAllMocks();

    mockedCoinGecko.hasCoinGeckoApiKey.mockReturnValue(true);
    mockedCoinGecko.getCoinGeckoEnvMode.mockReturnValue('pro');

    mockedSolanaRpc.fetchSolanaPulse.mockResolvedValue({
      ok: true,
      data: {
        epoch: 715,
        slotIndex: 120_000,
        slotsInEpoch: 432_000,
        absoluteSlot: 308_900_000,
        slotProgressPct: 27.78,
        circulatingSol: 486_500_000,
        totalSol: 590_200_000,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
    });

    mockedSolanaRpc.createSolanaConnection.mockReturnValue({
      getLatestBlockhash: vi.fn(async () => ({
        blockhash: '11111111111111111111111111111111',
        lastValidBlockHeight: 280_000_000,
      })),
    });
  });

  it('GET /api/health returns environment readiness metadata without leaking secrets', async () => {
    const res = await getHealthRoute();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.hasCoinGeckoKey).toBe(true);
    expect(body.envMode).toBe('pro');
    expect(typeof body.uptimeSeconds).toBe('number');
  });

  it('GET /api/overview returns typed API_KEY_MISSING while keeping live Solana RPC pulse', async () => {
    const missing = {
      ok: false as const,
      code: 'API_KEY_MISSING' as const,
      message: 'COINGECKO_PRO_API_KEY is missing.',
    };
    mockedCoinGecko.fetchGlobalMarketStats.mockResolvedValue(missing);
    mockedCoinGecko.fetchSolSpotPrice.mockResolvedValue(missing);
    mockedCoinGecko.fetchSolanaPoolsMegafilter.mockResolvedValue(missing);
    mockedCoinGecko.fetchCoinCategories.mockResolvedValue(missing);

    const res = await getOverviewRoute();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(body.status).toBe('API_KEY_MISSING');
    expect(body.data.solanaPulse.epoch).toBe(715);
    expect(body.data.trackedLaunchesCount).toBeNull();
  });

  it('GET /api/overview aggregates global, megafilter, narrative, pulse, and DataReceipts', async () => {
    const rGlobal = createDataReceipt({ endpoint: '/global', payload: { g: 1 } });
    const rPools = createDataReceipt({ endpoint: '/megafilter', payload: { p: 1 } });
    const rCats = createDataReceipt({ endpoint: '/categories', payload: { c: 1 } });
    const rSol = createDataReceipt({ endpoint: '/simple/price', payload: { s: 1 } });

    mockedCoinGecko.fetchGlobalMarketStats.mockResolvedValue({
      ok: true,
      data: {
        activeCryptocurrencies: 15_000,
        markets: 1_100,
        totalMarketCapUsd: 3_400_000_000_000,
        totalVolume24hUsd: 160_000_000_000,
        marketCapChange24hPct: 2.3,
        volumeChange24hPct: 8.1,
        solDominancePct: 4.1,
        updatedAtEpochSec: 1_734_264_000,
      },
      receipt: rGlobal,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchSolSpotPrice.mockResolvedValue({
      ok: true,
      data: { priceUsd: 215.5, change24hPct: 4.2, volume24hUsd: 5_000_000_000, marketCapUsd: 105_000_000_000 },
      receipt: rSol,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchSolanaPoolsMegafilter.mockResolvedValue({
      ok: true,
      data: [makePool()],
      receipt: rPools,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchCoinCategories.mockResolvedValue({
      ok: true,
      data: makeSampleCategories(),
      receipt: rCats,
      cacheStatus: 'MISS',
    });

    const res = await getOverviewRoute();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.trackedLaunchesCount).toBe(1);
    expect(body.data.survival7dPct).toBe(100);
    expect(body.data.topNarrative.id).toBe('solana-meme-coins');
    expect(body.data.topAutopsyPool.poolAddress).toBe(TEST_POOL);
    expect(body.receipts.length).toBeGreaterThanOrEqual(4);
  });

  it('GET /api/terminal computes summaries and filters by cohort, dex, and organicOnly', async () => {
    const rFresh = createDataReceipt({ endpoint: '/megafilter', params: { cohort: 'fresh' }, payload: { f: 1 } });
    const rMid = createDataReceipt({ endpoint: '/megafilter', params: { cohort: 'mid' }, payload: { m: 1 } });
    const rSurv = createDataReceipt({ endpoint: '/megafilter', params: { cohort: 'survivors' }, payload: { s: 1 } });
    const rRwa = createDataReceipt({ endpoint: '/megafilter', params: { cohort: 'rwa' }, payload: { r: 1 } });
    const rCat = createDataReceipt({ endpoint: '/categories', payload: { c: 1 } });
    const rSol = createDataReceipt({ endpoint: '/simple/price', payload: { sp: 1 } });

    const trapPool = makePool({
      poolAddress: '7qbRF6YsyGuLUVs6Y1q64bdVrfe4ZcUUz1JRdoVNUJnm',
      poolName: 'TRAP / SOL',
      baseTokenSymbol: 'TRAP',
      dexId: 'pumpswap',
      dexName: 'PumpSwap',
      cohort: 'fresh',
      ageHours: 4,
      reserveUsd: 12_000,
      volume24hUsd: 420_000,
      buys24h: 100,
      sells24h: 900,
      priceChange24hPct: -45,
    });

    const organicPool = makePool({
      poolAddress: TEST_POOL,
      dexId: 'raydium',
      dexName: 'Raydium',
      cohort: 'mid',
      reserveUsd: 5_000_000,
      volume24hUsd: 2_000_000,
      buys24h: 900,
      sells24h: 450,
    });

    const rwaPool = makePool({
      poolAddress: '9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP',
      poolName: 'NVDAx / USDC',
      baseTokenSymbol: 'NVDAx',
      dexId: 'orca',
      dexName: 'Orca',
      cohort: 'rwa',
      isRwa: true,
    });

    mockedCoinGecko.fetchSolanaPoolsMegafilter
      .mockResolvedValueOnce({ ok: true, data: [trapPool], receipt: rFresh, cacheStatus: 'MISS' })
      .mockResolvedValueOnce({ ok: true, data: [organicPool], receipt: rMid, cacheStatus: 'MISS' })
      .mockResolvedValueOnce({ ok: true, data: [], receipt: rSurv, cacheStatus: 'MISS' })
      .mockResolvedValueOnce({ ok: true, data: [rwaPool], receipt: rRwa, cacheStatus: 'MISS' });

    mockedCoinGecko.fetchCoinCategories.mockResolvedValue({
      ok: true,
      data: makeSampleCategories(),
      receipt: rCat,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchSolSpotPrice.mockResolvedValue({
      ok: true,
      data: { priceUsd: 215.5, change24hPct: 4.2, volume24hUsd: 5_000_000_000, marketCapUsd: 105_000_000_000 },
      receipt: rSol,
      cacheStatus: 'MISS',
    });

    const req = new NextRequest(
      'http://localhost:3000/api/terminal?cohort=mid&dex=raydium&organicOnly=true',
    );
    const res = await getTerminalRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.totalRowsCount).toBe(3);
    expect(body.data.filteredRowsCount).toBe(1);
    expect(body.data.rows[0].poolAddress).toBe(TEST_POOL);
    expect(body.data.summaries.leaders.marketPulse.mainnetEpoch).toBe(715);
    expect(body.data.summaries.leaders.narrativeRotation).toHaveLength(2);
  });

  it('GET /api/autopsy/[pool] validates address and fuses CoinGecko + Solana RPC in parallel', async () => {
    const badReq = new NextRequest('http://localhost:3000/api/autopsy/invalid_pool');
    const badRes = await getAutopsyRoute(badReq, {
      params: Promise.resolve({ pool: 'invalid_pool' }),
    });
    expect(badRes.status).toBe(400);

    const rPool = createDataReceipt({ endpoint: `/pools/${TEST_POOL}`, payload: { p: 1 } });
    const rTrades = createDataReceipt({ endpoint: `/pools/${TEST_POOL}/trades`, payload: { t: 1 } });
    const rLp = createDataReceipt({ endpoint: `/pools/${TEST_POOL}/lp`, payload: { l: 1 } });
    const rOhlcv = createDataReceipt({ endpoint: `/pools/${TEST_POOL}/ohlcv`, payload: { o: 1 } });
    const rInfo = createDataReceipt({ endpoint: `/tokens/${TEST_MINT}/info`, payload: { i: 1 } });

    const trades: NormalizedTrade[] = [
      { txHash: 'tx1', timestampMs: 1_000, kind: 'buy', volumeUsd: 25_000, priceUsd: 1.0, traderAddress: 'w1' },
      { txHash: 'tx2', timestampMs: 2_000, kind: 'sell', volumeUsd: 5_000, priceUsd: 1.05, traderAddress: 'w2' },
    ];
    const lpEvents: NormalizedLiquidityEvent[] = [
      { txHash: 'lp1', timestampMs: 1_500, kind: 'add', amountUsd: 15_000, providerAddress: 'lp1' },
    ];

    mockedCoinGecko.fetchPoolDetails.mockResolvedValue({
      ok: true,
      data: makePool(),
      receipt: rPool,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchPoolTrades.mockResolvedValue({
      ok: true,
      data: trades,
      receipt: rTrades,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchPoolLiquidityEvents.mockResolvedValue({
      ok: true,
      data: lpEvents,
      receipt: rLp,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchPoolOhlcv.mockResolvedValue({
      ok: true,
      data: {
        candles: [{ time: 1_734_260_400, open: 210, high: 216, low: 209, close: 215.5, volume: 500_000 }],
        baseSymbol: 'SOL',
        quoteSymbol: 'USDC',
        baseAddress: TEST_MINT,
      },
      receipt: rOhlcv,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchTokenSecurityInfo.mockResolvedValue({
      ok: true,
      data: {
        address: TEST_MINT,
        name: 'USD Coin',
        symbol: 'USDC',
        decimals: 6,
        description: null,
        imageUrl: null,
        coingeckoCoinId: 'usd-coin',
        gtScore: 92,
        gtVerified: true,
        isHoneypot: false,
        mintAuthority: null,
        freezeAuthority: null,
        holderCount: 1_500_000,
        top10HolderPct: 18.5,
        developerHoldingPct: 0,
        twitterHandle: null,
        websites: [],
      },
      receipt: rInfo,
      cacheStatus: 'MISS',
    });
    mockedSolanaRpc.verifyMintAuthoritiesOnchain.mockResolvedValue({
      ok: true,
      data: {
        mint: TEST_MINT,
        mintAuthority: null,
        freezeAuthority: null,
        mintAuthorityActive: false,
        freezeAuthorityActive: false,
        decimals: 6,
        supplyRaw: '5000000000000',
        supply: 5_000_000,
        tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        isToken2022: false,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
    });

    const req = new NextRequest(`http://localhost:3000/api/autopsy/${TEST_POOL}?timeframe=hour`);
    const res = await getAutopsyRoute(req, {
      params: Promise.resolve({ pool: TEST_POOL }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.cohorts.segments).toHaveLength(4);
    expect(body.data.mintVerification.mintAuthorityActive).toBe(false);
    expect(body.data.exports.xThread).toHaveLength(4);
    expect(body.data.exports.markdownBrief).toContain('Powered by [CoinGecko API]');
    expect(body.receipts).toHaveLength(5);

    // When Solana liquidity_events returns upstream "not tracked", keep ok: true & status: 'OK'
    clearCache();
    mockedCoinGecko.fetchPoolLiquidityEvents.mockResolvedValue({
      ok: false,
      code: 'UPSTREAM_ERROR',
      message: 'Liquidity events are not tracked for this network or DEX.',
    });
    const untrackedRes = await getAutopsyRoute(
      new NextRequest(`http://localhost:3000/api/autopsy/${TEST_POOL}?timeframe=hour`),
      { params: Promise.resolve({ pool: TEST_POOL }) },
    );
    expect(untrackedRes.status).toBe(200);
    const untrackedBody = await untrackedRes.json();
    expect(untrackedBody.ok).toBe(true);
    expect(untrackedBody.status).toBe('OK');
    expect(untrackedBody.data.summary.lpEventsTracked).toBe(false);
    expect(untrackedBody.data.exports.xThread[1]).toContain('N/A (LP events untracked)');
    expect(untrackedBody.data.exports.xThread[2]).toContain('LP Events: Untracked');
  });

  it('GET /api/wallet/[address] enforces Base58 validation and fuses PnL + SOL balance', async () => {
    const badRes = await getWalletRoute(
      new NextRequest('http://localhost:3000/api/wallet/bad_wallet'),
      { params: Promise.resolve({ address: 'bad_wallet' }) },
    );
    expect(badRes.status).toBe(400);

    const rPnl = createDataReceipt({ endpoint: `/wallets/${TEST_WALLET}/pnl`, payload: { pnl: 1 } });
    mockedCoinGecko.fetchWalletPnl.mockResolvedValue({
      ok: true,
      data: {
        walletAddress: TEST_WALLET,
        totalRealizedPnlUsd: 42_500.75,
        totalUnrealizedPnlUsd: 8_120.25,
        totalTokens: 2,
        tokenStats: [
          {
            address: TEST_MINT,
            symbol: 'WIF',
            name: 'dogwifhat',
            network: 'solana',
            realizedPnlUsd: 45_000,
            unrealizedPnlUsd: 8_120.25,
            totalBuyUsd: 50_000,
            totalSellUsd: 95_000,
            totalBuyCount: 4,
            totalSellCount: 3,
            avgBuyPriceUsd: 1.1,
            avgSellPriceUsd: 2.1,
          },
          {
            address: TEST_POOL,
            symbol: 'MISS',
            name: 'MissCoin',
            network: 'solana',
            realizedPnlUsd: -2_499.25,
            unrealizedPnlUsd: 0,
            totalBuyUsd: 5_000,
            totalSellUsd: 2_500.75,
            totalBuyCount: 2,
            totalSellCount: 1,
            avgBuyPriceUsd: 0.5,
            avgSellPriceUsd: 0.25,
          },
        ],
      },
      receipt: rPnl,
      cacheStatus: 'MISS',
    });
    mockedSolanaRpc.fetchWalletSolBalance.mockResolvedValue({
      ok: true,
      data: {
        address: TEST_WALLET,
        lamports: 12_500_000_000,
        sol: 12.5,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
    });
    const rTrades = createDataReceipt({ endpoint: `/wallets/${TEST_WALLET}/trades`, payload: { trades: 1 } });
    mockedCoinGecko.fetchWalletTrades.mockResolvedValue({
      ok: true,
      data: [
        {
          txHash: 'txw1',
          timestampMs: 1_734_260_400_000,
          kind: 'buy',
          volumeUsd: 5_000,
          isAnomalous: false,
          poolAddress: TEST_POOL,
          poolDex: 'raydium',
          fromTokenAddress: 'So11111111111111111111111111111111111111112',
          toTokenAddress: TEST_MINT,
          priceFromUsd: 210,
          priceToUsd: 1,
        },
      ],
      receipt: rTrades,
      cacheStatus: 'MISS',
    });

    const res = await getWalletRoute(
      new NextRequest(`http://localhost:3000/api/wallet/${TEST_WALLET}`),
      { params: Promise.resolve({ address: TEST_WALLET }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.solBalance.sol).toBe(12.5);
    expect(body.data.summary.winRatePct).toBe(50);
    expect(body.data.summary.netPnlUsd).toBe(50_621);
    expect(body.data.autopsy).toBeTruthy();
    expect(body.data.autopsy.archetype).toBe('Smart Accumulator');
    expect(body.data.autopsy.anomalousTradeCount).toBe(0);
  });

  it('GET /api/receipts/[id] returns canonical JSON matching SHA-256 or 404 when missing', async () => {
    const missingRes = await getReceiptRoute(
      new NextRequest('http://localhost:3000/api/receipts/rcpt_missing'),
      { params: Promise.resolve({ id: 'rcpt_missing' }) },
    );
    expect(missingRes.status).toBe(404);

    const receipt = createDataReceipt({
      endpoint: '/onchain/pools/megafilter',
      params: { networks: 'solana' },
      payload: { sample: [1, 2, 3] },
    });

    const res = await getReceiptRoute(
      new NextRequest(`http://localhost:3000/api/receipts/${receipt.id}`),
      { params: Promise.resolve({ id: receipt.id }) },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.sha256).toBe(receipt.sha256);
    expect(sha256Hex(body.canonicalJson)).toBe(body.sha256);
  });

  it('Solana Actions /actions.json and /api/actions/autopsy emit CORS headers and valid unsigned Memo tx', async () => {
    const actionsRes = await getActionsJson();
    expect(actionsRes.status).toBe(200);
    expect(actionsRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(actionsRes.headers.get('X-Action-Version')).toBe('2.1.3');
    expect(actionsRes.headers.get('X-Blockchain-Ids')).toContain('solana:');

    const opt1 = await optionsActionsJson();
    const opt2 = await optionsAutopsyAction();
    expect(opt1.status).toBe(204);
    expect(opt2.status).toBe(204);

    mockedCoinGecko.fetchGlobalMarketStats.mockResolvedValue({
      ok: false,
      code: 'API_KEY_MISSING',
      message: 'missing',
    });
    mockedCoinGecko.fetchSolSpotPrice.mockResolvedValue({
      ok: false,
      code: 'API_KEY_MISSING',
      message: 'missing',
    });
    mockedCoinGecko.fetchSolanaPoolsMegafilter.mockResolvedValue({
      ok: false,
      code: 'API_KEY_MISSING',
      message: 'missing',
    });
    mockedCoinGecko.fetchCoinCategories.mockResolvedValue({
      ok: false,
      code: 'API_KEY_MISSING',
      message: 'missing',
    });

    const getRes = await getAutopsyAction(
      new NextRequest('http://localhost:3000/api/actions/autopsy'),
    );
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    expect(getRes.headers.get('X-Action-Version')).toBe('2.1.3');
    expect(getRes.headers.get('X-Blockchain-Ids')).toContain('solana:');
    const actionJson = await getRes.json();
    expect(actionJson.description).toContain('Powered by CoinGecko API');

    const storedReceipt = createDataReceipt({
      endpoint: `/pools/${TEST_POOL}/trades`,
      payload: { verified: true },
    });

    const postRes = await postAutopsyAction(
      new NextRequest(
        `http://localhost:3000/api/actions/autopsy?pool=${TEST_POOL}&receipt=${storedReceipt.id}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ account: TEST_WALLET }),
        },
      ),
    );
    expect(postRes.status).toBe(200);
    expect(postRes.headers.get('Access-Control-Allow-Origin')).toBe('*');
    const postBody = await postRes.json();
    expect(postBody.type).toBe('transaction');

    const tx = Transaction.from(Buffer.from(postBody.transaction, 'base64'));
    expect(tx.instructions).toHaveLength(1);
    expect(tx.instructions[0].programId.toBase58()).toBe(
      'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
    );
    const memoDecoded = tx.instructions[0].data.toString('utf8');
    expect(memoDecoded).toBe(
      `COHORTSCOPE|${TEST_POOL.slice(0, 8)}|RECEIPT:${storedReceipt.sha256.slice(0, 16)}`,
    );
  });
});
