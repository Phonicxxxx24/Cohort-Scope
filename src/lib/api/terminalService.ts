import { scorePoolSummary } from '@/lib/analytics/cohortAutopsy';
import { computeTerminalSummaries } from '@/lib/analytics/narratives';
import type {
  CohortBucket,
  NormalizedPool,
  PoolCohortRow,
  TerminalSummaries,
} from '@/lib/analytics/types';
import {
  type ApiHealthStatus,
  dedupeReceipts,
  resolveOverallCoinGeckoFailure,
  unwrapSettled,
} from '@/lib/api/responses';
import {
  fetchCoinCategories,
  fetchSolanaPoolsMegafilter,
  fetchSolSpotPrice,
} from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';
import type { SolanaPulseData } from '@/lib/solana/rpc';
import { fetchSolanaPulse } from '@/lib/solana/rpc';

export type TerminalCohortFilter = 'all' | CohortBucket;
export type TerminalSortField =
  | 'volume24hUsd'
  | 'reserveUsd'
  | 'extractionIndex'
  | 'washRatio'
  | 'priceChange24hPct'
  | 'ageHours';

export interface TerminalQueryOptions {
  cohort?: TerminalCohortFilter;
  dex?: string;
  organicOnly?: boolean;
  q?: string;
  sort?: TerminalSortField;
  order?: 'asc' | 'desc';
}

export interface TerminalPayload {
  ok: boolean;
  status: ApiHealthStatus;
  message: string | null;
  filters: {
    cohort: TerminalCohortFilter;
    dex: string | null;
    organicOnly: boolean;
    q: string | null;
    sort: TerminalSortField;
    order: 'asc' | 'desc';
  };
  data: {
    summaries: TerminalSummaries | null;
    rows: PoolCohortRow[];
    totalRowsCount: number;
    filteredRowsCount: number;
    solanaPulse: SolanaPulseData | null;
  };
  receipts: DataReceipt[];
}

function getSortValue(row: PoolCohortRow, sort: TerminalSortField): number {
  switch (sort) {
    case 'reserveUsd':
      return row.reserveUsd;
    case 'extractionIndex':
      return row.extractionIndex.score;
    case 'washRatio':
      return row.washRatio.ratio;
    case 'priceChange24hPct':
      return row.priceChange24hPct;
    case 'ageHours':
      return row.ageHours ?? Number.MAX_SAFE_INTEGER;
    case 'volume24hUsd':
    default:
      return row.volume24hUsd;
  }
}

export async function getTerminalPayload(
  options: TerminalQueryOptions = {},
): Promise<TerminalPayload> {
  const cohortFilter: TerminalCohortFilter = options.cohort ?? 'all';
  const dexFilter = options.dex?.trim() ? options.dex.trim() : null;
  const organicOnly = Boolean(options.organicOnly);
  const queryText = options.q?.trim() ? options.q.trim() : null;
  const sortField: TerminalSortField = options.sort ?? 'volume24hUsd';
  const sortOrder: 'asc' | 'desc' = options.order ?? 'desc';

  const [
    freshSettled,
    midSettled,
    survivorsSettled,
    rwaSettled,
    categoriesSettled,
    solPriceSettled,
    pulseSettled,
  ] = await Promise.allSettled([
    fetchSolanaPoolsMegafilter({
      poolCreatedHourMin: 0,
      poolCreatedHourMax: 24,
      reserveInUsdMin: 1_000,
      sort: 'h24_volume_usd_desc',
      cohortOverride: 'fresh',
    }),
    fetchSolanaPoolsMegafilter({
      poolCreatedHourMin: 24,
      poolCreatedHourMax: 168,
      reserveInUsdMin: 1_000,
      sort: 'h24_volume_usd_desc',
      cohortOverride: 'mid',
    }),
    fetchSolanaPoolsMegafilter({
      poolCreatedHourMin: 168,
      poolCreatedHourMax: 720,
      reserveInUsdMin: 1_000,
      sort: 'h24_volume_usd_desc',
      cohortOverride: 'survivors',
    }),
    fetchSolanaPoolsMegafilter({
      quoteTokenPreset: 'rwa_stock',
      sort: 'h24_volume_usd_desc',
      cohortOverride: 'rwa',
    }),
    fetchCoinCategories(),
    fetchSolSpotPrice(),
    fetchSolanaPulse(),
  ]);

  const freshOutcome = unwrapSettled(freshSettled);
  const midOutcome = unwrapSettled(midSettled);
  const survivorsOutcome = unwrapSettled(survivorsSettled);
  const rwaOutcome = unwrapSettled(rwaSettled);
  const categoriesOutcome = unwrapSettled(categoriesSettled);
  const solPriceOutcome = unwrapSettled(solPriceSettled);

  const solanaPulse =
    pulseSettled.status === 'fulfilled' && pulseSettled.value.ok
      ? pulseSettled.value.data
      : null;

  const receipts = dedupeReceipts([
    freshOutcome.receipt,
    midOutcome.receipt,
    survivorsOutcome.receipt,
    rwaOutcome.receipt,
    categoriesOutcome.receipt,
    solPriceOutcome.receipt,
  ]);

  const anyPoolCohortSucceeded =
    freshOutcome.data !== null ||
    midOutcome.data !== null ||
    survivorsOutcome.data !== null ||
    rwaOutcome.data !== null;

  if (!anyPoolCohortSucceeded) {
    const failure = resolveOverallCoinGeckoFailure([
      freshOutcome.error,
      midOutcome.error,
      survivorsOutcome.error,
      rwaOutcome.error,
    ]);
    return {
      ok: false,
      status: failure.status,
      message: failure.message,
      filters: {
        cohort: cohortFilter,
        dex: dexFilter,
        organicOnly,
        q: queryText,
        sort: sortField,
        order: sortOrder,
      },
      data: {
        summaries: null,
        rows: [],
        totalRowsCount: 0,
        filteredRowsCount: 0,
        solanaPulse,
      },
      receipts: [],
    };
  }

  // Merge cohorts without duplicate pool addresses while preserving RWA tagging
  const poolMap = new Map<string, NormalizedPool>();
  for (const list of [freshOutcome.data, midOutcome.data, survivorsOutcome.data]) {
    for (const pool of list ?? []) {
      if (!poolMap.has(pool.poolAddress)) {
        poolMap.set(pool.poolAddress, pool);
      }
    }
  }
  for (const rwaPool of rwaOutcome.data ?? []) {
    const existing = poolMap.get(rwaPool.poolAddress);
    if (existing) {
      poolMap.set(rwaPool.poolAddress, { ...existing, isRwa: true });
    } else {
      poolMap.set(rwaPool.poolAddress, { ...rwaPool, isRwa: true });
    }
  }

  const allRows = Array.from(poolMap.values()).map(scorePoolSummary);
  const summaries = computeTerminalSummaries(
    allRows,
    categoriesOutcome.data ?? [],
    solanaPulse,
    {
      solPriceUsd: solPriceOutcome.data?.priceUsd ?? null,
    },
  );

  let filtered = allRows;
  if (cohortFilter === 'rwa') {
    filtered = filtered.filter((r) => r.cohort === 'rwa' || r.isRwa);
  } else if (cohortFilter !== 'all') {
    filtered = filtered.filter((r) => r.cohort === cohortFilter);
  }

  if (dexFilter) {
    const needle = dexFilter.toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.dexId.toLowerCase().includes(needle) ||
        r.dexName.toLowerCase().includes(needle),
    );
  }

  if (organicOnly) {
    filtered = filtered.filter(
      (r) =>
        r.extractionIndex.band === 'Organic' &&
        r.washRatio.label === 'Organic',
    );
  }

  if (queryText) {
    const needle = queryText.toLowerCase();
    filtered = filtered.filter(
      (r) =>
        r.baseTokenSymbol.toLowerCase().includes(needle) ||
        r.baseTokenName.toLowerCase().includes(needle) ||
        r.poolName.toLowerCase().includes(needle) ||
        r.poolAddress.toLowerCase().includes(needle) ||
        r.baseTokenAddress.toLowerCase().includes(needle) ||
        r.dexName.toLowerCase().includes(needle),
    );
  }

  const sorted = [...filtered].sort((a, b) => {
    const diff = getSortValue(a, sortField) - getSortValue(b, sortField);
    return sortOrder === 'asc' ? diff : -diff;
  });

  const hadPartialFailure =
    freshOutcome.error !== null ||
    midOutcome.error !== null ||
    survivorsOutcome.error !== null ||
    rwaOutcome.error !== null ||
    categoriesOutcome.error !== null;

  return {
    ok: true,
    status: hadPartialFailure ? 'PARTIAL' : 'OK',
    message: hadPartialFailure
      ? (freshOutcome.error?.message ??
        midOutcome.error?.message ??
        categoriesOutcome.error?.message ??
        null)
      : null,
    filters: {
      cohort: cohortFilter,
      dex: dexFilter,
      organicOnly,
      q: queryText,
      sort: sortField,
      order: sortOrder,
    },
    data: {
      summaries,
      rows: sorted,
      totalRowsCount: allRows.length,
      filteredRowsCount: sorted.length,
      solanaPulse,
    },
    receipts,
  };
}
