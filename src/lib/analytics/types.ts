import type { DataReceipt } from '@/lib/receipts';
import type { MintAuthorityVerification, SolanaPulseData } from '@/lib/solana/rpc';

export type CohortBucket = 'fresh' | 'mid' | 'survivors' | 'rwa';
export type TimeframeWindow = '1h' | '6h' | '24h';

export type WashRatioLabel = 'Organic' | 'Elevated' | 'Wash-Suspect';
export type ExtractionBand = 'Organic' | 'Mixed' | 'High Extraction';

export interface WashRatioResult {
  ratio: number;
  label: WashRatioLabel;
}

export interface ExtractionIndexInput {
  sellVolumeSharePct: number;
  top10HolderPct: number | null;
  washRatio: number;
  netLiquidityDrainPct: number;
  mintAuthorityActive?: boolean;
  freezeAuthorityActive?: boolean;
}

export interface ExtractionIndexComponents {
  sellPressure: number;
  holderConcentration: number | null;
  washChurn: number;
  liquidityDrain: number;
  authorityPenalty: number;
}

export interface ExtractionIndexResult {
  score: number;
  band: ExtractionBand;
  components: ExtractionIndexComponents;
}

export interface NormalizedTrade {
  txHash: string;
  timestampMs: number;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  priceUsd: number;
  traderAddress: string;
}

export interface NormalizedLiquidityEvent {
  txHash: string;
  timestampMs: number;
  kind: 'add' | 'remove';
  amountUsd: number;
  providerAddress: string;
}

export interface NormalizedOhlcvCandle {
  time: number; // Unix seconds (ascending UTCTimestamp)
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface CohortSegment {
  key: 'early_accumulators' | 'net_lp_flow' | 'wash_churn' | 'late_exit_liquidity';
  label: string;
  volumeUsd: number;
  netUsd: number;
  sharePct: number;
  walletCount: number;
  txCount: number;
  tone: 'green' | 'blue' | 'amber' | 'red';
}

export interface PoolCohortClassification {
  segments: [CohortSegment, CohortSegment, CohortSegment, CohortSegment];
  totalAnalyzedFlowUsd: number;
  totalTradeVolumeUsd: number;
  totalLpEventUsd: number;
  netLpFlowUsd: number;
  netLiquidityDrainPct: number;
  sellVolumeSharePct: number;
  smartFlowUsd: number;
  freshExitFlowUsd: number;
  smartVsFreshRatio: number;
  smartFlowSharePct: number;
  uniqueTraders: number;
  analyzedTradesCount: number;
  analyzedLpEventsCount: number;
}

export interface NormalizedPool {
  poolAddress: string;
  poolName: string;
  dexId: string;
  dexName: string;
  cohort: CohortBucket;
  createdAtIso: string | null;
  ageHours: number | null;
  baseTokenAddress: string;
  baseTokenSymbol: string;
  baseTokenName: string;
  quoteTokenSymbol: string;
  priceUsd: number;
  fdvUsd: number | null;
  marketCapUsd: number | null;
  reserveUsd: number;
  volume1hUsd: number;
  volume6hUsd: number;
  volume24hUsd: number;
  priceChange1hPct: number;
  priceChange6hPct: number;
  priceChange24hPct: number;
  buys24h: number;
  sells24h: number;
  buyers24h: number | null;
  sellers24h: number | null;
  buyVolume24hUsd?: number | null;
  sellVolume24hUsd?: number | null;
  netBuyVolume24hUsd?: number | null;
  lockedLiquidityPct?: number | null;
  isRwa: boolean;
}

export interface PoolCohortRow extends NormalizedPool {
  washRatio: WashRatioResult;
  extractionIndex: ExtractionIndexResult;
  sellVolumeSharePct: number;
  netLiquidityDrainPct: number;
  smartVsFreshRatio: number;
}

export interface NormalizedCategory {
  id: string;
  name: string;
  marketCapUsd: number | null;
  marketCapChange24hPct: number | null;
  volume24hUsd: number | null;
  top3CoinsSymbols: string[];
}

export interface RankedNarrative {
  id: string;
  name: string;
  marketCapUsd: number;
  marketCapChange24hPct: number;
  volume24hUsd: number;
  rotationDeltaPct: number;
  isSolanaNative: boolean;
}

export interface AutopsyReportInput {
  poolAddress: string;
  poolName: string;
  dexName: string;
  baseSymbol: string;
  quoteSymbol: string;
  priceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  washRatio: WashRatioResult;
  extractionIndex: ExtractionIndexResult;
  cohorts: PoolCohortClassification;
  top10HolderPct: number | null;
  mintVerification: MintAuthorityVerification | null;
  primaryReceipt: DataReceipt;
}

export interface AutopsyExportOutput {
  xThread: [string, string, string, string];
  markdownBrief: string;
}

export interface TerminalSummaries {
  metrics: {
    survival7dPct: number;
    survivalSparkline: number[];
    drain24hUsd: number;
    drain24hPct: number;
    drainSparkline: number[];
    avgExtractionIndex: number;
    avgExtractionBand: ExtractionBand;
    smartVsFreshRatio: number;
    smartFlowSharePct: number;
  };
  leaders: {
    marketPulse: {
      solPriceUsd: number | null;
      solanaDefiMcapUsd: number | null;
      tokenizedRwaVol24hUsd: number;
      freshSurvivalPct: number;
      mainnetEpoch: number | null;
    };
    organicSurvivors: Record<TimeframeWindow, PoolCohortRow[]>;
    washDrainTraps: Record<TimeframeWindow, PoolCohortRow[]>;
    narrativeRotation: RankedNarrative[];
  };
  counts: {
    totalPools: number;
    freshCount: number;
    midCount: number;
    survivorsCount: number;
    rwaCount: number;
    trackedVolume24hUsd: number;
    solanaPulse: SolanaPulseData | null;
  };
}
