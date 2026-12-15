import React from 'react';
import Link from 'next/link';
import { getPoolAutopsyPayload, type AutopsyTimeframe } from '@/lib/api/autopsyService';
import type { CohortSegment } from '@/lib/analytics/types';
import { OhlcvCanvasChart } from '@/components/charts/OhlcvCanvasChart';
import { CohortScopeLogo } from '@/components/CohortScopeLogo';
import {
  formatPct,
  formatTokenPrice,
  formatUsd,
  formatWashRatio,
  getExtractionCellTone,
  getWashCellTone,
  shortAddress,
} from '@/lib/format';

export const dynamic = 'force-dynamic';

interface EmbedAutopsyPageProps {
  params: Promise<{ pool: string }>;
  searchParams: Promise<{ mint?: string; timeframe?: string }>;
}

const BAR_COLORS: Record<CohortSegment['tone'], string> = {
  green: '#0ECB81',
  blue: '#3B82F6',
  amber: '#F0B90B',
  red: '#F6465D',
};

export default async function EmbedAutopsyPage({
  params,
  searchParams,
}: EmbedAutopsyPageProps) {
  const { pool } = await params;
  const sp = await searchParams;
  const timeframe: AutopsyTimeframe = sp.timeframe === 'day' ? 'day' : 'hour';

  const payload = await getPoolAutopsyPayload({
    poolAddress: decodeURIComponent(pool).trim(),
    mintAddress: sp.mint ?? null,
    timeframe,
  });

  const data = payload.data;
  const receipt = payload.receipts[0] ?? null;

  return (
    <main className="min-h-screen bg-[#090C10] p-3 text-[#EAECEF]">
      <div className="box-panel mx-auto max-w-3xl rounded p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2636] pb-3">
          <div className="flex items-center gap-2.5">
            <CohortScopeLogo size="sm" />
            <span className="font-mono text-xs font-semibold text-[#EAECEF]">
              {data
                ? `${data.summary.baseSymbol}/${data.summary.quoteSymbol}`
                : shortAddress(pool, 6, 6)}
            </span>
            {data && (
              <span className="rounded border border-[#1F2636] bg-[#090C10] px-1.5 py-0.5 font-mono text-[10px] text-[#848E9C]">
                {data.summary.dexName}
              </span>
            )}
          </div>

          <Link
            href={`/terminal?pool=${encodeURIComponent(pool)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-[11px] text-[#0ECB81] hover:underline"
          >
            Inspect in Terminal →
          </Link>
        </div>

        {!payload.ok || !data ? (
          <div className="mt-3 rounded border border-[#F0B90B]/40 bg-[#080A0F] p-3 text-xs text-[#EAECEF]">
            <span className="font-mono font-semibold text-[#F0B90B]">
              {payload.status}
            </span>{' '}
            : {payload.message ?? 'Pool autopsy unavailable.'}
          </div>
        ) : (
          <div className="mt-3 space-y-3">
            {/* Compact Top Stats */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">Price</div>
                <div className="tabular-nums mt-0.5 font-mono text-sm font-semibold">
                  {formatTokenPrice(data.summary.priceUsd)}
                </div>
                <div
                  className={`tabular-nums font-mono text-[10px] ${
                    data.summary.priceChange24hPct >= 0
                      ? 'text-[#0ECB81]'
                      : 'text-[#F6465D]'
                  }`}
                >
                  {formatPct(data.summary.priceChange24hPct)}
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  24h Vol / LP
                </div>
                <div className="tabular-nums mt-0.5 font-mono text-sm font-semibold">
                  {formatUsd(data.summary.volume24hUsd)}
                </div>
                <div className="tabular-nums font-mono text-[10px] text-[#848E9C]">
                  LP {formatUsd(data.summary.reserveUsd)}
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Wash Ratio
                </div>
                <div className="mt-1">
                  <span
                    className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getWashCellTone(
                      data.washRatio.label,
                    )}`}
                  >
                    {formatWashRatio(data.washRatio.ratio, data.summary.reserveUsd)}
                  </span>
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Extraction Index
                </div>
                <div className="mt-1">
                  <span
                    className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getExtractionCellTone(
                      data.extractionIndex.band,
                    )}`}
                  >
                    {data.extractionIndex.score}/100
                  </span>
                </div>
              </div>
            </div>

            {/* 4-Cohort Stacked Flow Bar */}
            <div className="rounded border border-[#1F2636] bg-[#090C10] p-3">
              <div className="mb-2 flex items-center justify-between font-mono text-[11px] text-[#848E9C]">
                <span>4-Cohort Flow Breakdown</span>
                <span className="tabular-nums text-[#EAECEF]">
                  Smart/Fresh {data.cohorts.smartVsFreshRatio}x
                </span>
              </div>
              <div className="flex h-2.5 w-full overflow-hidden rounded border border-[#1F2636]">
                {data.cohorts.segments.map((seg) => (
                  <div
                    key={seg.key}
                    style={{
                      width: `${Math.max(seg.sharePct, seg.volumeUsd > 0 ? 2 : 0)}%`,
                      backgroundColor: BAR_COLORS[seg.tone],
                    }}
                  />
                ))}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 font-mono text-[10px] sm:grid-cols-4">
                {data.cohorts.segments.map((seg) => {
                  const isUntrackedLp =
                    seg.key === 'net_lp_flow' &&
                    (data.summary.lpEventsTracked === false ||
                      (data.cohorts.analyzedLpEventsCount === 0 && seg.volumeUsd === 0));
                  return (
                    <div key={seg.key} className="truncate text-[#848E9C]">
                      {seg.label}:{' '}
                      <span className="tabular-nums text-[#EAECEF]">
                        {isUntrackedLp ? 'Untracked' : `${seg.sharePct}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {data.candles.length > 0 && (
              <OhlcvCanvasChart candles={data.candles} height={180} />
            )}
          </div>
        )}

        <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1F2636] pt-2.5 font-mono text-[11px] text-[#848E9C]">
          <span>
            Live via CohortScope ·{' '}
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#EAECEF] underline-offset-2 hover:underline"
            >
              Powered by CoinGecko API
            </a>
          </span>
          {receipt && (
            <span>
              {receipt.id} · {receipt.sha256.slice(0, 12)}…
            </span>
          )}
        </footer>
      </div>
    </main>
  );
}
