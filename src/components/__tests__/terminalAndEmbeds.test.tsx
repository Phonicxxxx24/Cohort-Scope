import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExtractionGaugeBar, SmartFreshBar } from '@/components/charts/GaugeBar';
import { MiniSparkline } from '@/components/charts/MiniSparkline';
import { TerminalClient } from '@/components/TerminalClient';
import { clearCache } from '@/lib/cache';
import { clearReceipts, createDataReceipt } from '@/lib/receipts';

const mockedOverview = vi.hoisted(() => ({
  getOverviewPayload: vi.fn(),
}));

const mockedAutopsy = vi.hoisted(() => ({
  getPoolAutopsyPayload: vi.fn(),
}));

vi.mock('@/lib/api/overviewService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/overviewService')>();
  return {
    ...actual,
    getOverviewPayload: mockedOverview.getOverviewPayload,
  };
});

vi.mock('@/lib/api/autopsyService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api/autopsyService')>();
  return {
    ...actual,
    getPoolAutopsyPayload: mockedAutopsy.getPoolAutopsyPayload,
  };
});

import EmbedOverviewPage from '@/app/embed/overview/page';
import EmbedAutopsyPage from '@/app/embed/autopsy/[pool]/page';

describe('Phase 4 Terminal, SVG Mini-Charts & Frameless Embeds', () => {
  beforeEach(() => {
    clearCache();
    clearReceipts();
    vi.clearAllMocks();
  });

  it('renders memoized SVG MiniSparkline and GaugeBars with <20 DOM nodes', () => {
    const areaHtml = renderToStaticMarkup(
      <MiniSparkline values={[40, 55, 48, 72, 68, 84]} variant="area" />,
    );
    const spikeHtml = renderToStaticMarkup(
      <MiniSparkline values={[10, 40, 15, 80, 25]} variant="spike" />,
    );
    const gaugeHtml = renderToStaticMarkup(<ExtractionGaugeBar score={42} />);
    const sfHtml = renderToStaticMarkup(<SmartFreshBar smartSharePct={65} />);

    for (const html of [areaHtml, spikeHtml, gaugeHtml, sfHtml]) {
      const tagMatches = html.match(/<[a-zA-Z]+/g) ?? [];
      expect(tagMatches.length).toBeLessThan(20);
    }
  });

  it('renders CoinGlass-style Boxy Terminal chrome, pills, leader headers, and attribution', () => {
    const html = renderToStaticMarkup(<TerminalClient />);
    expect(html).toContain('24h Solana Vol:');
    expect(html).toContain('Market Terminal');
    expect(html).toContain('Wallet PnL X-Ray');
    expect(html).toContain('Embeds &amp; Brief');
    expect(html).toContain('Inspect Top Autopsy');
    expect(html).toContain('7d Liquidity Survival');
    expect(html).toContain('24h Liquidity Drain');
    expect(html).toContain('Avg Extraction Index');
    expect(html).toContain('Smart vs. Fresh Flow');
    expect(html).toContain('Solana Market Pulse');
    expect(html).toContain('Organic Survivors');
    expect(html).toContain('Wash / Drain Traps');
    expect(html).toContain('Narrative Rotation');
    expect(html).toContain('Fresh (0–24h)');
    expect(html).toContain('RWA / Stocks');
    expect(html).toContain('Organic Only');
    expect(html).toContain('Export Daily Brief');
    expect(html).toContain('Powered by CoinGecko API');
  });

  it('renders frameless /embed/overview and /embed/autopsy/[pool] with CoinGecko attribution', async () => {
    const receipt = createDataReceipt({
      endpoint: '/onchain/pools/megafilter',
      payload: { ok: true },
    });

    mockedOverview.getOverviewPayload.mockResolvedValue({
      ok: true,
      status: 'OK',
      message: null,
      data: {
        globalMarket: null,
        solPrice: { priceUsd: 215, change24hPct: 3.1, volume24hUsd: 4e9, marketCapUsd: 1e11 },
        trackedLaunchesCount: 42,
        solana24hVolumeUsd: 18_500_000,
        survival7dPct: 71.4,
        avgExtractionIndex: 34,
        topAutopsyPool: {
          poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
          baseTokenAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
          baseTokenSymbol: 'SOL',
          baseTokenName: 'Solana',
          quoteTokenSymbol: 'USDC',
          dexName: 'Raydium',
          priceUsd: 215,
          volume24hUsd: 12_000_000,
          reserveUsd: 15_000_000,
          extractionScore: 28,
          extractionBand: 'Organic',
          washRatio: 0.8,
        },
        topNarrative: {
          id: 'solana-meme-coins',
          name: 'Solana Meme',
          marketCapUsd: 8e9,
          marketCapChange24hPct: 9.2,
          volume24hUsd: 1.4e9,
          rotationDeltaPct: 9.2,
          isSolanaNative: true,
        },
        solanaPulse: {
          epoch: 716,
          slotIndex: 100_000,
          slotsInEpoch: 432_000,
          absoluteSlot: 309_000_000,
          slotProgressPct: 23.1,
          circulatingSol: 486_500_000,
          totalSol: 590_200_000,
          fetchedAtUtc: '2026-12-15T12:00:00.000Z',
        },
      },
      receipts: [receipt],
    });

    const overviewEl = await EmbedOverviewPage();
    const overviewHtml = renderToStaticMarkup(overviewEl);
    expect(overviewHtml).toContain('Live via CohortScope');
    expect(overviewHtml).toContain('Powered by CoinGecko API');
    expect(overviewHtml).toContain('71.4%');
    expect(overviewHtml).toContain('#716');

    mockedAutopsy.getPoolAutopsyPayload.mockResolvedValue({
      ok: true,
      status: 'OK',
      message: null,
      data: {
        poolAddress: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2',
        mintAddress: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',
        timeframe: 'hour',
        pool: null,
        summary: {
          poolName: 'SOL / USDC',
          dexName: 'Raydium',
          baseSymbol: 'SOL',
          quoteSymbol: 'USDC',
          priceUsd: 215,
          reserveUsd: 15_000_000,
          volume24hUsd: 12_000_000,
          priceChange24hPct: 4.5,
          fdvUsd: null,
          marketCapUsd: null,
        },
        washRatio: { ratio: 0.8, label: 'Organic' },
        extractionIndex: {
          score: 26,
          band: 'Organic',
          components: {
            sellPressure: 8,
            holderConcentration: 6,
            washChurn: 2,
            liquidityDrain: 0,
            authorityPenalty: 0,
          },
        },
        cohorts: {
          segments: [
            { key: 'early_accumulators', label: 'Early Accumulators', volumeUsd: 40_000, netUsd: 40_000, sharePct: 40, walletCount: 5, txCount: 8, tone: 'green' },
            { key: 'net_lp_flow', label: 'Net LP Flow', volumeUsd: 30_000, netUsd: 30_000, sharePct: 30, walletCount: 2, txCount: 2, tone: 'blue' },
            { key: 'wash_churn', label: 'Wash Churn', volumeUsd: 10_000, netUsd: 0, sharePct: 10, walletCount: 1, txCount: 2, tone: 'amber' },
            { key: 'late_exit_liquidity', label: 'Late Exit Liquidity', volumeUsd: 20_000, netUsd: -20_000, sharePct: 20, walletCount: 3, txCount: 4, tone: 'red' },
          ],
          totalAnalyzedFlowUsd: 100_000,
          totalTradeVolumeUsd: 70_000,
          totalLpEventUsd: 30_000,
          netLpFlowUsd: 30_000,
          netLiquidityDrainPct: 0,
          sellVolumeSharePct: 38,
          smartFlowUsd: 70_000,
          freshExitFlowUsd: 20_000,
          smartVsFreshRatio: 3.5,
          smartFlowSharePct: 77.8,
          uniqueTraders: 9,
          analyzedTradesCount: 14,
          analyzedLpEventsCount: 2,
        },
        candles: [],
        tokenSecurity: null,
        mintVerification: null,
        exports: { xThread: ['1', '2', '3', '4'], markdownBrief: '# brief' },
        primaryReceiptId: receipt.id,
      },
      receipts: [receipt],
    });

    const autopsyEl = await EmbedAutopsyPage({
      params: Promise.resolve({ pool: '58oQChx4yWmvKdwLLZzBi4ChoCc2fqCUWBkwMihLYQo2' }),
      searchParams: Promise.resolve({}),
    });
    const autopsyHtml = renderToStaticMarkup(autopsyEl);
    expect(autopsyHtml).toContain('Live via CohortScope');
    expect(autopsyHtml).toContain('Powered by CoinGecko API');
    expect(autopsyHtml).toContain('SOL/USDC');
    expect(autopsyHtml).toContain('26/100');
  });
});
