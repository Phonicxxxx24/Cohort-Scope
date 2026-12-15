'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { OverviewPayload } from '@/lib/api/overviewService';

function formatCompactUsdClient(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${abs.toFixed(0)}`;
}

function getExtractionColor(score: number | null): string {
  if (score === null) return 'text-[#EAECEF]';
  if (score <= 35) return 'text-[#0ECB81]';
  if (score <= 65) return 'text-[#F0B90B]';
  return 'text-[#F6465D]';
}

function getExtractionLabel(score: number | null): string {
  if (score === null) return 'Awaiting CoinGecko live feed';
  if (score <= 35) return 'Organic launch skew';
  if (score <= 65) return 'Mixed distribution pressure';
  return 'High extraction pressure';
}

export function HeroLiveStrip() {
  const [payload, setPayload] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const loadOverview = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setNetworkError(null);
    try {
      const response = await fetch('/api/overview', {
        cache: 'no-store',
        signal,
      });
      const json = (await response.json()) as OverviewPayload;
      setPayload(json);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setNetworkError('Unable to reach /api/overview.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadOverview(controller.signal);
    return () => controller.abort();
  }, [loadOverview]);

  const data = payload?.data;
  const isErrorState = Boolean(networkError) || (payload !== null && !payload.ok);
  const statusBadge = payload?.status;

  const trackedLaunches =
    data?.trackedLaunchesCount !== null && data?.trackedLaunchesCount !== undefined
      ? data.trackedLaunchesCount.toLocaleString('en-US')
      : '--';

  const survival7d =
    data?.survival7dPct !== null && data?.survival7dPct !== undefined
      ? `${data.survival7dPct.toFixed(1)}%`
      : '--';

  const avgExtraction =
    data?.avgExtractionIndex !== null && data?.avgExtractionIndex !== undefined
      ? `${data.avgExtractionIndex}/100`
      : '--';

  const mainnetEpoch = data?.solanaPulse
    ? `Epoch ${data.solanaPulse.epoch.toLocaleString('en-US')}`
    : '--';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {/* Card 1: Tracked Solana Launches */}
        <div className="box-panel-highlight flex h-[112px] flex-col justify-between rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-wide text-[#848E9C] uppercase">
            <span>Tracked Solana Launches</span>
            <span className="font-mono text-[10px] text-[#0ECB81]">0–7D</span>
          </div>
          {loading && !payload ? (
            <div className="space-y-2">
              <div className="h-7 w-20 animate-pulse rounded bg-[#171C28]" />
              <div className="h-3.5 w-36 animate-pulse rounded bg-[#171C28]" />
            </div>
          ) : (
            <div>
              <div className="tabular-nums font-mono text-2xl font-semibold tracking-tight text-[#EAECEF]">
                {trackedLaunches}
              </div>
              <p className="truncate font-mono text-[11px] text-[#848E9C]">
                {data?.solana24hVolumeUsd !== null && data?.solana24hVolumeUsd !== undefined
                  ? `24h Vol ${formatCompactUsdClient(data.solana24hVolumeUsd)}`
                  : 'CoinGecko Solana Megafilter'}
              </p>
            </div>
          )}
        </div>

        {/* Card 2: 7d Liquidity Survival % */}
        <div className="box-panel-highlight flex h-[112px] flex-col justify-between rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-wide text-[#848E9C] uppercase">
            <span>7d Liquidity Survival</span>
            <span className="font-mono text-[10px] text-[#848E9C]">NON-WASH</span>
          </div>
          {loading && !payload ? (
            <div className="space-y-2">
              <div className="h-7 w-20 animate-pulse rounded bg-[#171C28]" />
              <div className="h-3.5 w-36 animate-pulse rounded bg-[#171C28]" />
            </div>
          ) : (
            <div>
              <div className="tabular-nums font-mono text-2xl font-semibold tracking-tight text-[#0ECB81]">
                {survival7d}
              </div>
              <p className="truncate font-mono text-[11px] text-[#848E9C]">
                {data?.topAutopsyPool
                  ? `Top Pool: ${data.topAutopsyPool.baseTokenSymbol}/${data.topAutopsyPool.quoteTokenSymbol}`
                  : 'Pools passing wash & drain checks'}
              </p>
            </div>
          )}
        </div>

        {/* Card 3: Avg Extraction Index */}
        <div className="box-panel-highlight flex h-[112px] flex-col justify-between rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-wide text-[#848E9C] uppercase">
            <span>Avg Extraction Index</span>
            <span className="font-mono text-[10px] text-[#848E9C]">0–100</span>
          </div>
          {loading && !payload ? (
            <div className="space-y-2">
              <div className="h-7 w-20 animate-pulse rounded bg-[#171C28]" />
              <div className="h-3.5 w-36 animate-pulse rounded bg-[#171C28]" />
            </div>
          ) : (
            <div>
              <div
                className={`tabular-nums font-mono text-2xl font-semibold tracking-tight ${getExtractionColor(
                  data?.avgExtractionIndex ?? null,
                )}`}
              >
                {avgExtraction}
              </div>
              <p className="truncate font-mono text-[11px] text-[#848E9C]">
                {getExtractionLabel(data?.avgExtractionIndex ?? null)}
              </p>
            </div>
          )}
        </div>

        {/* Card 4: Solana Mainnet Epoch */}
        <div className="box-panel-highlight flex h-[112px] flex-col justify-between rounded-2xl p-4">
          <div className="flex items-center justify-between text-[11px] font-medium tracking-wide text-[#848E9C] uppercase">
            <span>Solana Mainnet Epoch</span>
            <span className="font-mono text-[10px] text-[#0ECB81]">LIVE RPC</span>
          </div>
          {loading && !payload ? (
            <div className="space-y-2">
              <div className="h-7 w-28 animate-pulse rounded bg-[#171C28]" />
              <div className="h-3.5 w-36 animate-pulse rounded bg-[#171C28]" />
            </div>
          ) : (
            <div>
              <div className="tabular-nums font-mono text-2xl font-semibold tracking-tight text-[#EAECEF]">
                {mainnetEpoch}
              </div>
              <p className="truncate font-mono text-[11px] text-[#848E9C]">
                {data?.solanaPulse
                  ? data.solanaPulse.circulatingSol !== null
                    ? `${data.solanaPulse.slotProgressPct.toFixed(1)}% slot · ${(
                        data.solanaPulse.circulatingSol / 1_000_000
                      ).toFixed(1)}M SOL`
                    : `${data.solanaPulse.slotProgressPct.toFixed(1)}% epoch slot progress`
                  : 'Mainnet RPC telemetry'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Status / Error Banner or Verifiable Receipt Strip */}
      {isErrorState && (
        <div
          role="status"
          className="box-panel flex flex-wrap items-center justify-between gap-3 rounded-xl border-[#F0B90B]/40 px-4 py-2.5 text-xs"
        >
          <div className="flex items-center gap-2 text-[#EAECEF]">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#F0B90B]" />
            <span>
              <strong className="font-mono text-[#F0B90B]">
                {statusBadge ?? 'UNAVAILABLE'}
              </strong>{' '}
              :{' '}
              {networkError ??
                payload?.message ??
                'Live CoinGecko telemetry is currently unavailable.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview()}
            disabled={loading}
            className="btn-black-shiny inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-[11px] disabled:opacity-60"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            Retry
          </button>
        </div>
      )}

      {!isErrorState && payload?.ok && payload.receipts.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 font-mono text-[11px] text-[#848E9C]">
          <span>
            SHA-256 Receipt:{' '}
            <span className="text-[#EAECEF]">{payload.receipts[0].id}</span> (
            {payload.receipts[0].sha256.slice(0, 16)}…)
          </span>
          <span>
            {data?.topNarrative
              ? `Top Rotation: ${data.topNarrative.name} (${
                  data.topNarrative.rotationDeltaPct >= 0 ? '+' : ''
                }${data.topNarrative.rotationDeltaPct.toFixed(1)}%)`
              : `Synced ${payload.receipts[0].fetchedAtUtc.slice(11, 19)} UTC`}
          </span>
        </div>
      )}
    </div>
  );
}
