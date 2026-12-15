import React from 'react';
import Link from 'next/link';
import { getOverviewPayload } from '@/lib/api/overviewService';
import { CohortScopeLogo } from '@/components/CohortScopeLogo';
import { formatPct, formatUsd } from '@/lib/format';

export const dynamic = 'force-dynamic';

export default async function EmbedOverviewPage() {
  const payload = await getOverviewPayload();
  const data = payload.data;
  const receipt = payload.receipts[0] ?? null;

  return (
    <main className="min-h-screen bg-[#090C10] p-3 text-[#EAECEF]">
      <div className="box-panel mx-auto max-w-3xl rounded p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2636] pb-3">
          <CohortScopeLogo size="sm" showTag />
          <div className="flex items-center gap-3 font-mono text-[11px] text-[#848E9C]">
            <span>SOLANA LAUNCH OVERVIEW</span>
            <Link
              href="/terminal"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#0ECB81] hover:underline"
            >
              Open Terminal →
            </Link>
          </div>
        </div>

        {!payload.ok ? (
          <div className="mt-3 rounded border border-[#F0B90B]/40 bg-[#080A0F] p-3 text-xs text-[#EAECEF]">
            <span className="font-mono font-semibold text-[#F0B90B]">
              {payload.status}
            </span>{' '}
            : {payload.message ?? 'Live CoinGecko metrics unavailable.'}
            {data.solanaPulse && (
              <div className="mt-1 font-mono text-[11px] text-[#848E9C]">
                Solana Mainnet Epoch #{data.solanaPulse.epoch} (
                {data.solanaPulse.slotProgressPct.toFixed(1)}% slot progress)
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Tracked Launches
                </div>
                <div className="tabular-nums mt-1 font-mono text-lg font-semibold text-[#EAECEF]">
                  {data.trackedLaunchesCount ?? '--'}
                </div>
                <div className="font-mono text-[10px] text-[#848E9C]">
                  24h Vol {formatUsd(data.solana24hVolumeUsd)}
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  7d Survival
                </div>
                <div className="tabular-nums mt-1 font-mono text-lg font-semibold text-[#0ECB81]">
                  {data.survival7dPct !== null ? `${data.survival7dPct.toFixed(1)}%` : '--'}
                </div>
                <div className="font-mono text-[10px] text-[#848E9C]">
                  Non-wash pools
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Avg Extraction
                </div>
                <div
                  className={`tabular-nums mt-1 font-mono text-lg font-semibold ${
                    (data.avgExtractionIndex ?? 0) <= 35
                      ? 'text-[#0ECB81]'
                      : (data.avgExtractionIndex ?? 0) <= 65
                        ? 'text-[#F0B90B]'
                        : 'text-[#F6465D]'
                  }`}
                >
                  {data.avgExtractionIndex !== null
                    ? `${data.avgExtractionIndex}/100`
                    : '--'}
                </div>
                <div className="font-mono text-[10px] text-[#848E9C]">
                  0 Organic · 100 Risk
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Mainnet Epoch
                </div>
                <div className="tabular-nums mt-1 font-mono text-lg font-semibold text-[#EAECEF]">
                  {data.solanaPulse ? `#${data.solanaPulse.epoch}` : '--'}
                </div>
                <div className="font-mono text-[10px] text-[#848E9C]">
                  {data.solanaPulse
                    ? `${data.solanaPulse.slotProgressPct.toFixed(1)}% slot`
                    : 'Solana RPC'}
                </div>
              </div>
            </div>

            {(data.topAutopsyPool || data.topNarrative) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-[#1F2636] bg-[#090C10] px-3 py-2 font-mono text-[11px]">
                {data.topAutopsyPool && (
                  <span>
                    Top Pool:{' '}
                    <strong className="text-[#EAECEF]">
                      {data.topAutopsyPool.baseTokenSymbol}/
                      {data.topAutopsyPool.quoteTokenSymbol}
                    </strong>{' '}
                    (EI {data.topAutopsyPool.extractionScore}/100)
                  </span>
                )}
                {data.topNarrative && (
                  <span>
                    Top Narrative:{' '}
                    <strong className="text-[#0ECB81]">
                      {data.topNarrative.name} (
                      {formatPct(data.topNarrative.rotationDeltaPct)})
                    </strong>
                  </span>
                )}
              </div>
            )}
          </>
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
