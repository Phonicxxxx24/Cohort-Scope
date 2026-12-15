import { Keypair } from '@solana/web3.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  NormalizedLiquidityEvent,
  NormalizedPool,
  NormalizedTrade,
} from '@/lib/analytics/types';
import { clearCache } from '@/lib/cache';
import { clearReceipts, createDataReceipt } from '@/lib/receipts';

const TEST_POOL = '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2';
const TEST_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const TEST_WALLET = Keypair.generate().publicKey.toBase58();

const mockedCoinGecko = vi.hoisted(() => ({
  resolveSolanaPoolForTarget: vi.fn(),
  fetchPoolDetails: vi.fn(),
  fetchPoolTrades: vi.fn(),
  fetchPoolLiquidityEvents: vi.fn(),
  fetchPoolOhlcv: vi.fn(),
  fetchTokenSecurityInfo: vi.fn(),
  fetchWalletPnl: vi.fn(),
  fetchWalletTrades: vi.fn(),
  fetchSolanaPoolsMegafilter: vi.fn(),
  fetchCoinCategories: vi.fn(),
  fetchSolSpotPrice: vi.fn(),
}));

const mockedSolanaRpc = vi.hoisted(() => ({
  detectSolanaTargetType: vi.fn(),
  verifyMintAuthoritiesOnchain: vi.fn(),
  fetchWalletSolBalance: vi.fn(),
  fetchSolanaPulse: vi.fn(),
}));

vi.mock('@/lib/coingecko/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/coingecko/client')>();
  return {
    ...actual,
    resolveSolanaPoolForTarget: mockedCoinGecko.resolveSolanaPoolForTarget,
    fetchPoolDetails: mockedCoinGecko.fetchPoolDetails,
    fetchPoolTrades: mockedCoinGecko.fetchPoolTrades,
    fetchPoolLiquidityEvents: mockedCoinGecko.fetchPoolLiquidityEvents,
    fetchPoolOhlcv: mockedCoinGecko.fetchPoolOhlcv,
    fetchTokenSecurityInfo: mockedCoinGecko.fetchTokenSecurityInfo,
    fetchWalletPnl: mockedCoinGecko.fetchWalletPnl,
    fetchWalletTrades: mockedCoinGecko.fetchWalletTrades,
    fetchSolanaPoolsMegafilter: mockedCoinGecko.fetchSolanaPoolsMegafilter,
    fetchCoinCategories: mockedCoinGecko.fetchCoinCategories,
    fetchSolSpotPrice: mockedCoinGecko.fetchSolSpotPrice,
  };
});

vi.mock('@/lib/solana/rpc', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/solana/rpc')>();
  return {
    ...actual,
    detectSolanaTargetType: mockedSolanaRpc.detectSolanaTargetType,
    verifyMintAuthoritiesOnchain: mockedSolanaRpc.verifyMintAuthoritiesOnchain,
    fetchWalletSolBalance: mockedSolanaRpc.fetchWalletSolBalance,
    fetchSolanaPulse: mockedSolanaRpc.fetchSolanaPulse,
  };
});

import { GET as getMcpManifest, POST as postMcpRpc } from '@/app/api/mcp/route';

function makeSamplePool(): NormalizedPool {
  return {
    poolAddress: TEST_POOL,
    poolName: 'BONK / SOL',
    dexId: 'raydium',
    dexName: 'Raydium',
    cohort: 'survivors',
    createdAtIso: '2026-12-01T00:00:00Z',
    ageHours: 340,
    baseTokenAddress: TEST_MINT,
    baseTokenSymbol: 'BONK',
    baseTokenName: 'Bonk',
    quoteTokenSymbol: 'SOL',
    priceUsd: 0.000032,
    fdvUsd: 2_800_000_000,
    marketCapUsd: 2_400_000_000,
    reserveUsd: 6_500_000,
    volume1hUsd: 420_000,
    volume6hUsd: 2_100_000,
    volume24hUsd: 9_800_000,
    priceChange1hPct: 1.5,
    priceChange6hPct: 4.8,
    priceChange24hPct: 11.2,
    buys24h: 2_400,
    sells24h: 1_800,
    buyers24h: 920,
    sellers24h: 640,
    isRwa: false,
  };
}

describe('Phase 6 MCP Server (/api/mcp)', () => {
  beforeEach(() => {
    clearCache();
    clearReceipts();
    vi.clearAllMocks();
  });

  it('GET /api/mcp returns manifest listing all 6 tools and CoinGecko attribution', async () => {
    const res = await getMcpManifest();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.transport).toBe('streamable-http');
    expect(body.attribution).toBe('Powered by CoinGecko API');
    const names = body.tools.map((t: { name: string }) => t.name);
    expect(names).toEqual([
      'autopsy_solana_target',
      'autopsy_token',
      'autopsy_wallet',
      'scan_solana_launches',
      'get_daily_digest',
      'verify_data_receipt',
    ]);
  });

  it('POST /api/mcp handles JSON-RPC tools/list cleanly', async () => {
    const req = new Request('http://localhost:3000/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      }),
    });

    const res = await postMcpRpc(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.jsonrpc).toBe('2.0');
    expect(body.id).toBe(1);
    const toolNames = body.result.tools.map((t: { name: string }) => t.name);
    expect(toolNames).toHaveLength(6);
    expect(toolNames).toContain('autopsy_solana_target');
    expect(toolNames).toContain('verify_data_receipt');
  });

  it('POST /api/mcp executes autopsy_wallet tool and returns deterministic wallet archetype', async () => {
    const rPnl = createDataReceipt({
      endpoint: `/onchain/wallets/${TEST_WALLET}/pnl`,
      payload: { pnl: 'mock' },
    });
    const rTrades = createDataReceipt({
      endpoint: `/onchain/networks/solana/wallets/${TEST_WALLET}/trades`,
      payload: { trades: 'mock' },
    });

    mockedCoinGecko.fetchWalletPnl.mockResolvedValue({
      ok: true,
      data: {
        walletAddress: TEST_WALLET,
        totalRealizedPnlUsd: 24_000,
        totalUnrealizedPnlUsd: 5_500,
        totalTokens: 2,
        tokenStats: [
          {
            address: TEST_MINT,
            symbol: 'BONK',
            name: 'Bonk',
            network: 'solana',
            realizedPnlUsd: 24_000,
            unrealizedPnlUsd: 5_500,
            totalBuyUsd: 30_000,
            totalSellUsd: 54_000,
            totalBuyCount: 4,
            totalSellCount: 2,
            avgBuyPriceUsd: 0.00001,
            avgSellPriceUsd: 0.00002,
          },
        ],
      },
      receipt: rPnl,
      cacheStatus: 'MISS',
    });

    mockedCoinGecko.fetchWalletTrades.mockResolvedValue({
      ok: true,
      data: [
        {
          txHash: 'wt1',
          timestampMs: 1_000,
          kind: 'buy',
          volumeUsd: 10_000,
          isAnomalous: false,
          poolAddress: TEST_POOL,
          poolDex: 'raydium',
          fromTokenAddress: TEST_MINT,
          toTokenAddress: TEST_POOL,
          priceFromUsd: 1,
          priceToUsd: 0.00002,
        },
      ],
      receipt: rTrades,
      cacheStatus: 'MISS',
    });

    mockedSolanaRpc.fetchWalletSolBalance.mockResolvedValue({
      ok: true,
      data: {
        address: TEST_WALLET,
        lamports: 8_500_000_000,
        sol: 8.5,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
    });

    const req = new Request('http://localhost:3000/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: {
          name: 'autopsy_wallet',
          arguments: { walletAddress: TEST_WALLET },
        },
      }),
    });

    const res = await postMcpRpc(req);
    expect(res.status).toBe(200);
    const rpcBody = await res.json();
    expect(rpcBody.result.isError).toBe(false);
    const payload = JSON.parse(rpcBody.result.content[0].text);
    expect(payload.ok).toBe(true);
    expect(payload.archetype).toBe('Smart Accumulator');
    expect(payload.totalPnlUsd).toBe(29_500);
    expect(payload.solBalance.sol).toBe(8.5);
    expect(payload.attribution).toBe('Powered by CoinGecko API');
    expect(payload.receipts.length).toBeGreaterThanOrEqual(2);
  });

  it('POST /api/mcp executes autopsy_token and verify_data_receipt tools', async () => {
    const samplePool = makeSamplePool();
    const rResolved = createDataReceipt({
      endpoint: '/onchain/search/pools',
      params: { query: 'BONK' },
      payload: { pool: TEST_POOL },
    });
    const rPool = createDataReceipt({
      endpoint: `/onchain/networks/solana/pools/${TEST_POOL}`,
      payload: { p: 1 },
    });
    const rTrades = createDataReceipt({
      endpoint: `/onchain/networks/solana/pools/${TEST_POOL}/trades`,
      payload: { t: 1 },
    });
    const rLp = createDataReceipt({
      endpoint: `/onchain/networks/solana/pools/${TEST_POOL}/liquidity_events`,
      payload: { l: 1 },
    });
    const rOhlcv = createDataReceipt({
      endpoint: `/onchain/networks/solana/pools/${TEST_POOL}/ohlcv/hour`,
      payload: { o: 1 },
    });
    const rTokenInfo = createDataReceipt({
      endpoint: `/onchain/networks/solana/tokens/${TEST_MINT}/info`,
      payload: { i: 1 },
    });

    mockedCoinGecko.resolveSolanaPoolForTarget.mockResolvedValue({
      ok: true,
      data: {
        poolAddress: TEST_POOL,
        mintAddress: TEST_MINT,
        pool: samplePool,
      },
      receipt: rResolved,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchPoolDetails.mockResolvedValue({
      ok: true,
      data: samplePool,
      receipt: rPool,
      cacheStatus: 'MISS',
    });
    const trades: NormalizedTrade[] = [
      {
        txHash: 't1',
        timestampMs: 1_000,
        kind: 'buy',
        volumeUsd: 35_000,
        priceUsd: 0.000031,
        traderAddress: 'early_wallet',
      },
      {
        txHash: 't2',
        timestampMs: 2_000,
        kind: 'sell',
        volumeUsd: 12_000,
        priceUsd: 0.000032,
        traderAddress: 'exit_wallet',
      },
    ];
    mockedCoinGecko.fetchPoolTrades.mockResolvedValue({
      ok: true,
      data: trades,
      receipt: rTrades,
      cacheStatus: 'MISS',
    });
    const lpEvents: NormalizedLiquidityEvent[] = [
      {
        txHash: 'lp1',
        timestampMs: 1_500,
        kind: 'add',
        amountUsd: 20_000,
        providerAddress: 'lp_wallet',
      },
    ];
    mockedCoinGecko.fetchPoolLiquidityEvents.mockResolvedValue({
      ok: true,
      data: lpEvents,
      receipt: rLp,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchPoolOhlcv.mockResolvedValue({
      ok: true,
      data: {
        candles: [
          {
            time: 1_734_260_400,
            open: 0.00003,
            high: 0.000033,
            low: 0.000029,
            close: 0.000032,
            volume: 250_000,
          },
        ],
        baseSymbol: 'BONK',
        quoteSymbol: 'SOL',
        baseAddress: TEST_MINT,
      },
      receipt: rOhlcv,
      cacheStatus: 'MISS',
    });
    mockedCoinGecko.fetchTokenSecurityInfo.mockResolvedValue({
      ok: true,
      data: {
        address: TEST_MINT,
        name: 'Bonk',
        symbol: 'BONK',
        decimals: 5,
        description: null,
        imageUrl: null,
        coingeckoCoinId: 'bonk',
        gtScore: 95,
        gtVerified: true,
        isHoneypot: false,
        mintAuthority: null,
        freezeAuthority: null,
        holderCount: 800_000,
        top10HolderPct: 19.2,
        developerHoldingPct: 0,
        twitterHandle: 'bonk_inu',
        websites: [],
      },
      receipt: rTokenInfo,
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
        decimals: 5,
        supplyRaw: '9000000000000',
        supply: 90_000_000,
        tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
        isToken2022: false,
        fetchedAtUtc: '2026-12-15T12:00:00.000Z',
      },
    });

    const tokenCall = new Request('http://localhost:3000/api/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'autopsy_token',
          arguments: { query: 'BONK', timeframe: 'hour' },
        },
      }),
    });

    const res = await postMcpRpc(tokenCall);
    expect(res.status).toBe(200);
    const rpcBody = await res.json();
    expect(rpcBody.result.isError).toBe(false);
    const payload = JSON.parse(rpcBody.result.content[0].text);
    expect(payload.ok).toBe(true);
    expect(payload.resolvedPoolAddress).toBe(TEST_POOL);
    expect(payload.cohorts.segments).toHaveLength(4);
    expect(payload.exports.xThread).toHaveLength(4);
    expect(payload.mintVerification.mintAuthorityActive).toBe(false);
    expect(payload.attribution).toBe('Powered by CoinGecko API');

    const receiptCall = new Request('http://localhost:3000/api/mcp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'tools/call',
        params: {
          name: 'verify_data_receipt',
          arguments: { receiptId: payload.primaryReceiptId },
        },
      }),
    });

    const receiptRes = await postMcpRpc(receiptCall);
    const receiptRpc = await receiptRes.json();
    expect(receiptRpc.result.isError).toBe(false);
    const verified = JSON.parse(receiptRpc.result.content[0].text);
    expect(verified.ok).toBe(true);
    expect(verified.sha256).toHaveLength(64);
    expect(verified.attribution).toBe('Powered by CoinGecko API');
  });
});
