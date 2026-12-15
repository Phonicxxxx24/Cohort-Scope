import { roundTo } from '@/lib/analytics/cohortAutopsy';
import type {
  ExtractionBand,
  NormalizedCategory,
  PoolCohortRow,
  RankedNarrative,
  TerminalSummaries,
  TimeframeWindow,
} from '@/lib/analytics/types';
import type { SolanaPulseData } from '@/lib/solana/rpc';

const SOLANA_NATIVE_KEYWORDS = ['solana', 'pump-fun', 'pump'];
const SOLANA_ROTATION_KEYWORDS = [
  'solana',
  'meme',
  'artificial-intelligence',
  'ai-agents',
  'depin',
  'real-world-assets',
  'rwa',
  'decentralized-exchange',
  'dex',
  'liquid-staking',
  'defi',
  'tokenized',
  'gaming',
];

function isSolanaNativeCategory(cat: NormalizedCategory): boolean {
  const hay = `${cat.id} ${cat.name}`.toLowerCase();
  return SOLANA_NATIVE_KEYWORDS.some((kw) => hay.includes(kw));
}

function isRotationalCategory(cat: NormalizedCategory): boolean {
  const hay = `${cat.id} ${cat.name}`.toLowerCase();
  return SOLANA_ROTATION_KEYWORDS.some((kw) => hay.includes(kw));
}

/**
 * Deterministically ranks Solana-ecosystem and rotational crypto narratives
 * from live CoinGecko /coins/categories telemetry.
 */
export function rankSolanaNarratives(categories: NormalizedCategory[]): RankedNarrative[] {
  const candidates = categories.filter(
    (c) => (c.marketCapUsd ?? 0) > 0 || (c.volume24hUsd ?? 0) > 0,
  );

  const relevant = candidates.filter(
    (c) => isSolanaNativeCategory(c) || isRotationalCategory(c),
  );
  const pool = relevant.length >= 5 ? relevant : candidates;

  return pool
    .map((c): RankedNarrative => {
      const mcap = c.marketCapUsd ?? 0;
      const vol = c.volume24hUsd ?? 0;
      const delta = c.marketCapChange24hPct ?? 0;
      return {
        id: c.id,
        name: c.name,
        marketCapUsd: roundTo(mcap, 2),
        marketCapChange24hPct: roundTo(delta, 2),
        volume24hUsd: roundTo(vol, 2),
        rotationDeltaPct: roundTo(delta, 2),
        isSolanaNative: isSolanaNativeCategory(c),
      };
    })
    .sort((a, b) => {
      // Prioritize Solana-native + high positive rotation momentum + volume
      if (a.isSolanaNative !== b.isSolanaNative) {
        return a.isSolanaNative ? -1 : 1;
      }
      if (b.rotationDeltaPct !== a.rotationDeltaPct) {
        return b.rotationDeltaPct - a.rotationDeltaPct;
      }
      return b.volume24hUsd - a.volume24hUsd;
    });
}

export function findSolanaDefiMcap(categories: NormalizedCategory[]): number | null {
  const exactSolana = categories.find(
    (c) => c.id === 'solana-ecosystem' || c.name.toLowerCase() === 'solana ecosystem',
  );
  if (exactSolana && exactSolana.marketCapUsd !== null && exactSolana.marketCapUsd > 0) {
    return roundTo(exactSolana.marketCapUsd, 2);
  }
  const solanaNative = categories.filter(
    (c) => isSolanaNativeCategory(c) && (c.marketCapUsd ?? 0) > 0,
  );
  if (solanaNative.length > 0) {
    const sum = solanaNative.reduce((acc, c) => acc + (c.marketCapUsd ?? 0), 0);
    return roundTo(sum, 2);
  }
  return null;
}

function getPriceChangeForWindow(row: PoolCohortRow, window: TimeframeWindow): number {
  if (window === '1h') return row.priceChange1hPct;
  if (window === '6h') return row.priceChange6hPct;
  return row.priceChange24hPct;
}

function buildWindowSeries(
  rows: PoolCohortRow[],
  valueSelector: (row: PoolCohortRow) => number,
  buckets = 8,
): number[] {
  if (rows.length === 0) return [];
  const sorted = [...rows].sort((a, b) => {
    const ageA = a.ageHours ?? 9999;
    const ageB = b.ageHours ?? 9999;
    return ageA - ageB;
  });

  if (sorted.length <= buckets) {
    return sorted.map((r) => roundTo(valueSelector(r), 2));
  }

  const out: number[] = [];
  const chunkSize = sorted.length / buckets;
  for (let i = 0; i < buckets; i++) {
    const start = Math.floor(i * chunkSize);
    const end = Math.max(start + 1, Math.floor((i + 1) * chunkSize));
    const slice = sorted.slice(start, end);
    const avg =
      slice.reduce((sum, r) => sum + valueSelector(r), 0) / Math.max(slice.length, 1);
    out.push(roundTo(avg, 2));
  }
  return out;
}

function bandFromScore(score: number): ExtractionBand {
  if (score > 65) return 'High Extraction';
  if (score > 35) return 'Mixed';
  return 'Organic';
}

export interface ComputeTerminalSummaryOptions {
  solPriceUsd?: number | null;
}

/**
 * Computes all 4 top CoinGlass-style mini-metric cards and 4 ranked leader boxes
 * from live PoolCohortRows, CoinGecko categories, and Solana Mainnet pulse.
 */
export function computeTerminalSummaries(
  rows: PoolCohortRow[],
  categories: NormalizedCategory[],
  solanaPulse: SolanaPulseData | null,
  options: ComputeTerminalSummaryOptions = {},
): TerminalSummaries {
  const freshRows = rows.filter((r) => r.cohort === 'fresh');
  const midRows = rows.filter((r) => r.cohort === 'mid');
  const survivorRows = rows.filter((r) => r.cohort === 'survivors');
  const rwaRows = rows.filter((r) => r.cohort === 'rwa' || r.isRwa);

  const survivalPoolSet =
    midRows.length + survivorRows.length > 0 ? [...midRows, ...survivorRows] : rows;

  const healthyCount = survivalPoolSet.filter(
    (r) => r.extractionIndex.band !== 'High Extraction' && r.washRatio.label !== 'Wash-Suspect',
  ).length;
  const survival7dPct =
    survivalPoolSet.length > 0
      ? roundTo((healthyCount / survivalPoolSet.length) * 100, 1)
      : 0;

  const freshHealthyCount = freshRows.filter(
    (r) => r.extractionIndex.band !== 'High Extraction' && r.washRatio.label !== 'Wash-Suspect',
  ).length;
  const freshSurvivalPct =
    freshRows.length > 0 ? roundTo((freshHealthyCount / freshRows.length) * 100, 1) : 0;

  const drain24hUsd = roundTo(
    rows.reduce((sum, r) => sum + r.reserveUsd * (r.netLiquidityDrainPct / 100), 0),
    2,
  );
  const totalReservesUsd = rows.reduce((sum, r) => sum + r.reserveUsd, 0);
  const drain24hPct =
    totalReservesUsd > 0 ? roundTo((drain24hUsd / totalReservesUsd) * 100, 4) : 0;

  const avgExtractionIndex =
    rows.length > 0
      ? Math.round(
          rows.reduce((sum, r) => sum + r.extractionIndex.score, 0) / rows.length,
        )
      : 0;

  const smartVsFreshRatio =
    rows.length > 0
      ? roundTo(
          rows.reduce((sum, r) => sum + r.smartVsFreshRatio, 0) / rows.length,
          2,
        )
      : 1;

  const smartFlowSharePct = roundTo(
    (smartVsFreshRatio / (smartVsFreshRatio + 1)) * 100,
    1,
  );

  const survivalSparkline = buildWindowSeries(survivalPoolSet, (r) =>
    r.extractionIndex.band !== 'High Extraction' ? 100 - r.extractionIndex.score : 15,
  );

  const drainSparkline = buildWindowSeries(
    rows,
    (r) => r.reserveUsd * (r.netLiquidityDrainPct / 100),
  );

  const buildOrganicTop = (window: TimeframeWindow): PoolCohortRow[] => {
    const clean = rows.filter(
      (r) => r.extractionIndex.score <= 55 && r.washRatio.label !== 'Wash-Suspect',
    );
    const source = clean.length > 0 ? clean : rows;
    return [...source]
      .sort((a, b) => {
        const diff = getPriceChangeForWindow(b, window) - getPriceChangeForWindow(a, window);
        if (Math.abs(diff) > 0.01) return diff;
        return a.extractionIndex.score - b.extractionIndex.score;
      })
      .slice(0, 5);
  };

  const buildTrapTop = (window: TimeframeWindow): PoolCohortRow[] => {
    const suspect = rows.filter(
      (r) =>
        r.washRatio.label !== 'Organic' ||
        r.extractionIndex.score >= 50 ||
        r.netLiquidityDrainPct > 0,
    );
    const source = suspect.length > 0 ? suspect : rows;
    return [...source]
      .sort((a, b) => {
        const riskA =
          a.extractionIndex.score * 2 +
          Math.min(a.washRatio.ratio, 100) +
          a.netLiquidityDrainPct -
          getPriceChangeForWindow(a, window) * 0.2;
        const riskB =
          b.extractionIndex.score * 2 +
          Math.min(b.washRatio.ratio, 100) +
          b.netLiquidityDrainPct -
          getPriceChangeForWindow(b, window) * 0.2;
        return riskB - riskA;
      })
      .slice(0, 5);
  };

  const trackedVolume24hUsd = roundTo(
    rows.reduce((sum, r) => sum + r.volume24hUsd, 0),
    2,
  );

  const tokenizedRwaVol24hUsd = roundTo(
    rwaRows.reduce((sum, r) => sum + r.volume24hUsd, 0),
    2,
  );

  const rankedNarratives = rankSolanaNarratives(categories).slice(0, 5);

  return {
    metrics: {
      survival7dPct,
      survivalSparkline,
      drain24hUsd,
      drain24hPct,
      drainSparkline,
      avgExtractionIndex,
      avgExtractionBand: bandFromScore(avgExtractionIndex),
      smartVsFreshRatio,
      smartFlowSharePct,
    },
    leaders: {
      marketPulse: {
        solPriceUsd: options.solPriceUsd ?? null,
        solanaDefiMcapUsd: findSolanaDefiMcap(categories),
        tokenizedRwaVol24hUsd,
        freshSurvivalPct,
        mainnetEpoch: solanaPulse?.epoch ?? null,
      },
      organicSurvivors: {
        '1h': buildOrganicTop('1h'),
        '6h': buildOrganicTop('6h'),
        '24h': buildOrganicTop('24h'),
      },
      washDrainTraps: {
        '1h': buildTrapTop('1h'),
        '6h': buildTrapTop('6h'),
        '24h': buildTrapTop('24h'),
      },
      narrativeRotation: rankedNarratives,
    },
    counts: {
      totalPools: rows.length,
      freshCount: freshRows.length,
      midCount: midRows.length,
      survivorsCount: survivorRows.length,
      rwaCount: rwaRows.length,
      trackedVolume24hUsd,
      solanaPulse,
    },
  };
}
