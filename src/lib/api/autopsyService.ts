import {
  buildAutopsyXThread,
  classifyPoolCohorts,
  computeExtractionIndex,
  computeWashRatio,
  roundTo,
} from '@/lib/analytics/cohortAutopsy';
import type {
  AutopsyExportOutput,
  ExtractionIndexResult,
  NormalizedOhlcvCandle,
  NormalizedPool,
  PoolCohortClassification,
  WashRatioResult,
} from '@/lib/analytics/types';
import {
  type ApiHealthStatus,
  dedupeReceipts,
  resolveOverallCoinGeckoFailure,
  unwrapSettled,
} from '@/lib/api/responses';
import {
  type CoinGeckoResult,
  fetchPoolDetails,
  fetchPoolLiquidityEvents,
  fetchPoolOhlcv,
  fetchPoolTrades,
  fetchTokenSecurityInfo,
  type NormalizedTokenSecurityInfo,
} from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';
import {
  isValidSolanaAddress,
  type MintAuthorityVerification,
  type SolanaRpcResult,
  verifyMintAuthoritiesOnchain,
} from '@/lib/solana/rpc';

export type AutopsyTimeframe = 'hour' | 'day';

export interface AutopsyPayload {
  ok: boolean;
  status: ApiHealthStatus;
  message: string | null;
  data: {
    poolAddress: string;
    mintAddress: string | null;
    timeframe: AutopsyTimeframe;
    pool: NormalizedPool | null;
    summary: {
      poolName: string;
      dexName: string;
      baseSymbol: string;
      quoteSymbol: string;
      priceUsd: number;
      reserveUsd: number;
      volume24hUsd: number;
      priceChange24hPct: number;
      fdvUsd: number | null;
      marketCapUsd: number | null;
      buyVolume24hUsd?: number | null;
      sellVolume24hUsd?: number | null;
      netBuyVolume24hUsd?: number | null;
      lockedLiquidityPct?: number | null;
      lpEventsTracked?: boolean;
    };
    washRatio: WashRatioResult;
    extractionIndex: ExtractionIndexResult;
    cohorts: PoolCohortClassification;
    candles: NormalizedOhlcvCandle[];
    tokenSecurity: NormalizedTokenSecurityInfo | null;
    mintVerification: MintAuthorityVerification | null;
    exports: AutopsyExportOutput;
    primaryReceiptId: string;
  } | null;
  receipts: DataReceipt[];
}

export async function getPoolAutopsyPayload(options: {
  poolAddress: string;
  mintAddress?: string | null;
  timeframe?: AutopsyTimeframe;
}): Promise<AutopsyPayload> {
  const poolAddress = options.poolAddress.trim();
  const timeframe: AutopsyTimeframe = options.timeframe === 'day' ? 'day' : 'hour';
  const requestedMint = options.mintAddress?.trim() || null;

  if (!isValidSolanaAddress(poolAddress)) {
    return {
      ok: false,
      status: 'INVALID_ADDRESS',
      message: 'Invalid Solana pool address.',
      data: null,
      receipts: [],
    };
  }

  if (requestedMint && !isValidSolanaAddress(requestedMint)) {
    return {
      ok: false,
      status: 'INVALID_ADDRESS',
      message: 'Invalid Solana token mint address.',
      data: null,
      receipts: [],
    };
  }

  const baseTasks = [
    fetchPoolDetails(poolAddress),
    fetchPoolTrades(poolAddress),
    fetchPoolLiquidityEvents(poolAddress),
    fetchPoolOhlcv(poolAddress, timeframe, 100),
  ] as const;

  let poolDetailSettled: PromiseSettledResult<CoinGeckoResult<NormalizedPool>>;
  let tradesSettled: PromiseSettledResult<Awaited<ReturnType<typeof fetchPoolTrades>>>;
  let lpSettled: PromiseSettledResult<Awaited<ReturnType<typeof fetchPoolLiquidityEvents>>>;
  let ohlcvSettled: PromiseSettledResult<Awaited<ReturnType<typeof fetchPoolOhlcv>>>;
  let tokenInfoSettled: PromiseSettledResult<CoinGeckoResult<NormalizedTokenSecurityInfo>> | null =
    null;
  let mintRpcSettled: PromiseSettledResult<SolanaRpcResult<MintAuthorityVerification>> | null =
    null;

  if (requestedMint) {
    [
      poolDetailSettled,
      tradesSettled,
      lpSettled,
      ohlcvSettled,
      tokenInfoSettled,
      mintRpcSettled,
    ] = await Promise.allSettled([
      ...baseTasks,
      fetchTokenSecurityInfo(requestedMint),
      verifyMintAuthoritiesOnchain(requestedMint),
    ]);
  } else {
    [poolDetailSettled, tradesSettled, lpSettled, ohlcvSettled] =
      await Promise.allSettled(baseTasks);
  }

  const poolDetailOutcome = unwrapSettled(poolDetailSettled);
  const tradesOutcome = unwrapSettled(tradesSettled);
  const lpOutcome = unwrapSettled(lpSettled);
  const ohlcvOutcome = unwrapSettled(ohlcvSettled);

  const resolvedMint =
    requestedMint ??
    (poolDetailOutcome.data?.baseTokenAddress &&
    isValidSolanaAddress(poolDetailOutcome.data.baseTokenAddress)
      ? poolDetailOutcome.data.baseTokenAddress
      : ohlcvOutcome.data?.baseAddress &&
          isValidSolanaAddress(ohlcvOutcome.data.baseAddress)
        ? ohlcvOutcome.data.baseAddress
        : null);

  if (!requestedMint && resolvedMint) {
    [tokenInfoSettled, mintRpcSettled] = await Promise.allSettled([
      fetchTokenSecurityInfo(resolvedMint),
      verifyMintAuthoritiesOnchain(resolvedMint),
    ]);
  }

  const tokenInfoOutcome = tokenInfoSettled
    ? unwrapSettled(tokenInfoSettled)
    : { data: null, receipt: null, error: null };

  const mintVerification =
    mintRpcSettled &&
    mintRpcSettled.status === 'fulfilled' &&
    mintRpcSettled.value.ok
      ? mintRpcSettled.value.data
      : null;

  const receipts = dedupeReceipts([
    tradesOutcome.receipt,
    poolDetailOutcome.receipt,
    lpOutcome.receipt,
    ohlcvOutcome.receipt,
    tokenInfoOutcome.receipt,
  ]);

  const anyCoinGeckoSuccess =
    poolDetailOutcome.data !== null ||
    tradesOutcome.data !== null ||
    lpOutcome.data !== null ||
    ohlcvOutcome.data !== null;

  if (!anyCoinGeckoSuccess || receipts.length === 0) {
    const failure = resolveOverallCoinGeckoFailure([
      tradesOutcome.error,
      poolDetailOutcome.error,
      ohlcvOutcome.error,
      lpOutcome.error,
    ]);
    return {
      ok: false,
      status: failure.status,
      message: failure.message,
      data: null,
      receipts: [],
    };
  }

  const pool = poolDetailOutcome.data;
  const trades = tradesOutcome.data ?? [];
  const liquidityEvents = lpOutcome.data ?? [];
  const candles = ohlcvOutcome.data?.candles ?? [];
  const tokenSecurity = tokenInfoOutcome.data;

  const lastCandle = candles.length > 0 ? candles[candles.length - 1] : null;
  const baseSymbol =
    pool?.baseTokenSymbol ??
    ohlcvOutcome.data?.baseSymbol ??
    tokenSecurity?.symbol ??
    'TOKEN';
  const quoteSymbol =
    pool?.quoteTokenSymbol ?? ohlcvOutcome.data?.quoteSymbol ?? 'SOL';
  const dexName = pool?.dexName ?? 'Solana DEX';
  const poolName = pool?.poolName ?? `${baseSymbol} / ${quoteSymbol}`;
  const priceUsd = pool?.priceUsd ?? lastCandle?.close ?? 0;
  const reserveUsd = pool?.reserveUsd ?? 0;

  const cohorts = classifyPoolCohorts(trades, liquidityEvents, reserveUsd);
  const volume24hUsd = pool?.volume24hUsd ?? cohorts.totalTradeVolumeUsd;
  const priceChange24hPct = pool?.priceChange24hPct ?? 0;

  const washRatio = computeWashRatio(volume24hUsd, reserveUsd);

  const poolTxTotal = pool ? pool.buys24h + pool.sells24h : 0;
  const sellVolumeSharePct =
    cohorts.analyzedTradesCount > 0
      ? cohorts.sellVolumeSharePct
      : poolTxTotal > 0
        ? roundTo(((pool?.sells24h ?? 0) / poolTxTotal) * 100, 2)
        : 50;

  const top10HolderPct = tokenSecurity?.top10HolderPct ?? null;

  const extractionIndex = computeExtractionIndex({
    sellVolumeSharePct,
    top10HolderPct,
    washRatio: washRatio.ratio,
    netLiquidityDrainPct: cohorts.netLiquidityDrainPct,
    mintAuthorityActive: mintVerification?.mintAuthorityActive,
    freezeAuthorityActive: mintVerification?.freezeAuthorityActive,
  });

  const primaryReceipt = receipts[0];

  const exports = buildAutopsyXThread({
    poolAddress,
    poolName,
    dexName,
    baseSymbol,
    quoteSymbol,
    priceUsd,
    reserveUsd,
    volume24hUsd,
    priceChange24hPct,
    washRatio,
    extractionIndex,
    cohorts: {
      ...cohorts,
      sellVolumeSharePct,
    },
    top10HolderPct,
    mintVerification,
    primaryReceipt,
  });

  const isUnsupportedLpError =
    lpOutcome.error !== null &&
    lpOutcome.error.message.toLowerCase().includes('not tracked');

  const hadPartialFailure =
    poolDetailOutcome.error !== null ||
    tradesOutcome.error !== null ||
    (lpOutcome.error !== null && !isUnsupportedLpError) ||
    ohlcvOutcome.error !== null;

  return {
    ok: true,
    status: hadPartialFailure ? 'PARTIAL' : 'OK',
    message: hadPartialFailure
      ? (tradesOutcome.error?.message ??
        poolDetailOutcome.error?.message ??
        ohlcvOutcome.error?.message ??
        null)
      : null,
    data: {
      poolAddress,
      mintAddress: resolvedMint,
      timeframe,
      pool,
      summary: {
        poolName,
        dexName,
        baseSymbol,
        quoteSymbol,
        priceUsd,
        reserveUsd,
        volume24hUsd,
        priceChange24hPct,
        fdvUsd: pool?.fdvUsd ?? null,
        marketCapUsd: pool?.marketCapUsd ?? null,
        buyVolume24hUsd: pool?.buyVolume24hUsd ?? null,
        sellVolume24hUsd: pool?.sellVolume24hUsd ?? null,
        netBuyVolume24hUsd: pool?.netBuyVolume24hUsd ?? null,
        lockedLiquidityPct: pool?.lockedLiquidityPct ?? null,
        lpEventsTracked: liquidityEvents.length > 0,
      },
      washRatio,
      extractionIndex,
      cohorts: {
        ...cohorts,
        sellVolumeSharePct,
      },
      candles,
      tokenSecurity,
      mintVerification,
      exports,
      primaryReceiptId: primaryReceipt.id,
    },
    receipts,
  };
}
