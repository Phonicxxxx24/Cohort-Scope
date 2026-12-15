import { roundTo, scorePoolSummary } from '@/lib/analytics/cohortAutopsy';
import { rankSolanaNarratives } from '@/lib/analytics/narratives';
import type { PoolCohortRow, RankedNarrative } from '@/lib/analytics/types';
import {
  type ApiHealthStatus,
  dedupeReceipts,
  resolveOverallCoinGeckoFailure,
  unwrapSettled,
} from '@/lib/api/responses';
import {
  fetchCoinCategories,
  fetchGlobalMarketStats,
  fetchSolanaPoolsMegafilter,
  fetchSolSpotPrice,
  type NormalizedGlobalMarketStats,
  type NormalizedSolPrice,
} from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';
import { fetchSolanaPulse, type SolanaPulseData } from '@/lib/solana/rpc';

export interface OverviewTopPoolSummary {
  poolAddress: string;
  baseTokenAddress: string;
  baseTokenSymbol: string;
  baseTokenName: string;
  quoteTokenSymbol: string;
  dexName: string;
  priceUsd: number;
  volume24hUsd: number;
  reserveUsd: number;
  extractionScore: number;
  extractionBand: PoolCohortRow['extractionIndex']['band'];
  washRatio: number;
}

export interface OverviewPayload {
  ok: boolean;
  status: ApiHealthStatus;
  message: string | null;
  data: {
    globalMarket: NormalizedGlobalMarketStats | null;
    solPrice: NormalizedSolPrice | null;
    trackedLaunchesCount: number | null;
    solana24hVolumeUsd: number | null;
    survival7dPct: number | null;
    avgExtractionIndex: number | null;
    topAutopsyPool: OverviewTopPoolSummary | null;
    topNarrative: RankedNarrative | null;
    solanaPulse: SolanaPulseData | null;
  };
  receipts: DataReceipt[];
}

export async function getOverviewPayload(): Promise<OverviewPayload> {
  const [globalSettled, solPriceSettled, poolsSettled, categoriesSettled, pulseSettled] =
    await Promise.allSettled([
      fetchGlobalMarketStats(),
      fetchSolSpotPrice(),
      fetchSolanaPoolsMegafilter({
        poolCreatedHourMax: 168,
        reserveInUsdMin: 5_000,
        sort: 'h24_volume_usd_desc',
      }),
      fetchCoinCategories(),
      fetchSolanaPulse(),
    ]);

  const globalOutcome = unwrapSettled(globalSettled);
  const solPriceOutcome = unwrapSettled(solPriceSettled);
  const poolsOutcome = unwrapSettled(poolsSettled);
  const categoriesOutcome = unwrapSettled(categoriesSettled);

  const solanaPulse =
    pulseSettled.status === 'fulfilled' && pulseSettled.value.ok
      ? pulseSettled.value.data
      : null;

  const receipts = dedupeReceipts([
    globalOutcome.receipt,
    solPriceOutcome.receipt,
    poolsOutcome.receipt,
    categoriesOutcome.receipt,
  ]);

  const anyCoinGeckoSuccess =
    globalOutcome.data !== null ||
    solPriceOutcome.data !== null ||
    poolsOutcome.data !== null ||
    categoriesOutcome.data !== null;

  if (!anyCoinGeckoSuccess) {
    const failure = resolveOverallCoinGeckoFailure([
      poolsOutcome.error,
      globalOutcome.error,
      solPriceOutcome.error,
      categoriesOutcome.error,
    ]);
    return {
      ok: false,
      status: failure.status,
      message: failure.message,
      data: {
        globalMarket: null,
        solPrice: null,
        trackedLaunchesCount: null,
        solana24hVolumeUsd: null,
        survival7dPct: null,
        avgExtractionIndex: null,
        topAutopsyPool: null,
        topNarrative: null,
        solanaPulse,
      },
      receipts: [],
    };
  }

  const scoredPools = (poolsOutcome.data ?? []).map(scorePoolSummary);
  const trackedLaunchesCount = poolsOutcome.data ? scoredPools.length : null;
  const solana24hVolumeUsd = poolsOutcome.data
    ? roundTo(scoredPools.reduce((sum, p) => sum + p.volume24hUsd, 0), 2)
    : null;

  const healthyCount = scoredPools.filter(
    (p) =>
      p.extractionIndex.band !== 'High Extraction' &&
      p.washRatio.label !== 'Wash-Suspect',
  ).length;

  const survival7dPct =
    scoredPools.length > 0
      ? roundTo((healthyCount / scoredPools.length) * 100, 1)
      : null;

  const avgExtractionIndex =
    scoredPools.length > 0
      ? Math.round(
          scoredPools.reduce((sum, p) => sum + p.extractionIndex.score, 0) /
            scoredPools.length,
        )
      : null;

  const topPool =
    scoredPools.find((p) => p.buys24h + p.sells24h >= 500 && p.reserveUsd >= 10_000) ??
    scoredPools[0] ??
    null;
  const topAutopsyPool: OverviewTopPoolSummary | null = topPool
    ? {
        poolAddress: topPool.poolAddress,
        baseTokenAddress: topPool.baseTokenAddress,
        baseTokenSymbol: topPool.baseTokenSymbol,
        baseTokenName: topPool.baseTokenName,
        quoteTokenSymbol: topPool.quoteTokenSymbol,
        dexName: topPool.dexName,
        priceUsd: topPool.priceUsd,
        volume24hUsd: topPool.volume24hUsd,
        reserveUsd: topPool.reserveUsd,
        extractionScore: topPool.extractionIndex.score,
        extractionBand: topPool.extractionIndex.band,
        washRatio: topPool.washRatio.ratio,
      }
    : null;

  const topNarrative = categoriesOutcome.data
    ? (rankSolanaNarratives(categoriesOutcome.data)[0] ?? null)
    : null;

  const hadPartialFailure =
    poolsOutcome.error !== null ||
    globalOutcome.error !== null ||
    categoriesOutcome.error !== null;

  return {
    ok: true,
    status: hadPartialFailure ? 'PARTIAL' : 'OK',
    message: hadPartialFailure
      ? (poolsOutcome.error?.message ?? globalOutcome.error?.message ?? null)
      : null,
    data: {
      globalMarket: globalOutcome.data,
      solPrice: solPriceOutcome.data,
      trackedLaunchesCount,
      solana24hVolumeUsd,
      survival7dPct,
      avgExtractionIndex,
      topAutopsyPool,
      topNarrative,
      solanaPulse,
    },
    receipts,
  };
}
