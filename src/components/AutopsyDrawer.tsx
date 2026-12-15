'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { CohortSegment } from '@/lib/analytics/types';
import type { AutopsyPayload, AutopsyTimeframe } from '@/lib/api/autopsyService';
import { OhlcvCanvasChart } from '@/components/charts/OhlcvCanvasChart';
import { CoinGeckoBadge } from '@/components/CoinGeckoBadge';
import {
  formatPct,
  formatTokenPrice,
  formatUsd,
  formatWashRatio,
  getExtractionCellTone,
  getWashCellTone,
  shortAddress,
} from '@/lib/format';

interface AutopsyDrawerProps {
  poolAddress: string | null;
  mintAddress?: string | null;
  onClose: () => void;
}

interface ReceiptLookupResponse {
  ok: boolean;
  receipt?: {
    id: string;
    endpoint: string;
    fetchedAtUtc: string;
    sha256: string;
  };
  canonicalJson?: string;
}

const SEGMENT_BAR_COLORS: Record<CohortSegment['tone'], string> = {
  green: '#0ECB81',
  blue: '#3B82F6',
  amber: '#F0B90B',
  red: '#F6465D',
};

const SEGMENT_TEXT_COLORS: Record<CohortSegment['tone'], string> = {
  green: 'text-[#0ECB81]',
  blue: 'text-[#60A5FA]',
  amber: 'text-[#F0B90B]',
  red: 'text-[#F6465D]',
};

export function AutopsyDrawer({
  poolAddress,
  mintAddress,
  onClose,
}: AutopsyDrawerProps) {
  const [timeframe, setTimeframe] = useState<AutopsyTimeframe>('hour');
  const [payload, setPayload] = useState<AutopsyPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<'thread' | 'embed' | null>(null);
  const [receiptProof, setReceiptProof] = useState<ReceiptLookupResponse | null>(null);
  const [receiptOpen, setReceiptOpen] = useState<boolean>(false);

  const loadAutopsy = useCallback(
    async (signal?: AbortSignal) => {
      if (!poolAddress) return;
      setLoading(true);
      setNetworkError(null);
      try {
        const params = new URLSearchParams({ timeframe });
        if (mintAddress) params.set('mint', mintAddress);
        const res = await fetch(
          `/api/autopsy/${encodeURIComponent(poolAddress)}?${params.toString()}`,
          { cache: 'no-store', signal },
        );
        const json = (await res.json()) as AutopsyPayload;
        setPayload(json);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setNetworkError('Unable to reach /api/autopsy endpoint.');
      } finally {
        setLoading(false);
      }
    },
    [poolAddress, mintAddress, timeframe],
  );

  useEffect(() => {
    setReceiptProof(null);
    setReceiptOpen(false);
    if (!poolAddress) {
      setPayload(null);
      return;
    }
    const controller = new AbortController();
    void loadAutopsy(controller.signal);
    return () => controller.abort();
  }, [poolAddress, loadAutopsy]);

  useEffect(() => {
    if (!poolAddress) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [poolAddress, onClose]);

  const handleCopyText = async (key: 'thread' | 'embed', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 2000);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const handleDownloadMarkdown = () => {
    if (!payload?.data) return;
    const blob = new Blob([payload.data.exports.markdownBrief], {
      type: 'text/markdown;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cohortscope-${payload.data.summary.baseSymbol.toLowerCase()}-autopsy.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleInspectReceipt = async (receiptId: string) => {
    if (receiptOpen) {
      setReceiptOpen(false);
      return;
    }
    setReceiptOpen(true);
    if (receiptProof?.receipt?.id === receiptId) return;
    try {
      const res = await fetch(`/api/receipts/${encodeURIComponent(receiptId)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as ReceiptLookupResponse;
      setReceiptProof(json);
    } catch {
      setReceiptProof({ ok: false });
    }
  };

  if (!poolAddress) return null;

  const data = payload?.data ?? null;
  const embedOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://cohort-scope.vercel.app';
  const iframeSnippet = `<iframe src="${embedOrigin}/embed/autopsy/${poolAddress}" width="100%" height="440" style="border:1px solid #1F2636;border-radius:6px;background:#090C10;" loading="lazy"></iframe>`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-label="Pool Cohort Autopsy Drawer"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-2xl flex-col border-l border-[#1F2636] bg-[#090C10] text-[#EAECEF]">
        {/* Top Drawer Bar */}
        <div className="glass-header-obsidian flex h-12 shrink-0 items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="rounded border border-[#1F2636] bg-[#090C10] px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#0ECB81] uppercase">
              COHORT AUTOPSY
            </span>
            <h2 className="truncate text-sm font-semibold text-[#EAECEF]">
              {data ? `${data.summary.baseSymbol}/${data.summary.quoteSymbol}` : shortAddress(poolAddress, 6, 6)}
            </h2>
            {data && (
              <span className="hidden rounded border border-[#1F2636] bg-[#090C10] px-1.5 py-0.5 font-mono text-[10px] text-[#848E9C] sm:inline">
                {data.summary.dexName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAutopsy()}
              disabled={loading}
              aria-label="Refresh autopsy"
              className="btn-black-shiny inline-flex h-7 items-center gap-1 rounded px-2.5 font-mono text-[11px] disabled:opacity-50"
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
              Sync
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close autopsy drawer"
              className="btn-black-shiny inline-flex h-7 w-7 items-center justify-center rounded"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Error / Unavailable State */}
          {(networkError || (payload && !payload.ok)) && (
            <div className="box-panel flex flex-wrap items-center justify-between gap-3 rounded border-[#F0B90B]/40 p-3 text-xs">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#F0B90B]" />
                <span>
                  <strong className="font-mono text-[#F0B90B]">
                    {payload?.status ?? 'UNAVAILABLE'}
                  </strong>{' '}
                  : {networkError ?? payload?.message}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void loadAutopsy()}
                className="rounded border border-[#1F2636] bg-[#171C28] px-2.5 py-1 font-mono text-[11px] text-[#EAECEF]"
              >
                Retry
              </button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && !data && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="box-panel h-16 animate-pulse rounded" />
                ))}
              </div>
              <div className="box-panel h-24 animate-pulse rounded" />
              <div className="box-panel h-60 animate-pulse rounded" />
            </div>
          )}

          {data && (
            <>
              {/* Key Metrics Strip */}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="box-panel rounded p-3">
                  <div className="text-[10px] font-medium tracking-wider text-[#848E9C] uppercase">
                    Spot Price (24h)
                  </div>
                  <div className="tabular-nums mt-1 font-mono text-base font-semibold text-[#EAECEF]">
                    {formatTokenPrice(data.summary.priceUsd)}
                  </div>
                  <div
                    className={`tabular-nums font-mono text-[11px] ${
                      data.summary.priceChange24hPct >= 0
                        ? 'text-[#0ECB81]'
                        : 'text-[#F6465D]'
                    }`}
                  >
                    {formatPct(data.summary.priceChange24hPct)}
                  </div>
                </div>

                <div className="box-panel rounded p-3">
                  <div className="text-[10px] font-medium tracking-wider text-[#848E9C] uppercase">
                    24h Vol / LP
                  </div>
                  <div className="tabular-nums mt-1 font-mono text-base font-semibold text-[#EAECEF]">
                    {formatUsd(data.summary.volume24hUsd)}
                  </div>
                  <div className="tabular-nums font-mono text-[11px] text-[#848E9C]">
                    LP {formatUsd(data.summary.reserveUsd)}
                    {data.summary.netBuyVolume24hUsd !== null &&
                    data.summary.netBuyVolume24hUsd !== undefined ? (
                      <>
                        {' · Net '}
                        <span
                          className={
                            data.summary.netBuyVolume24hUsd >= 0
                              ? 'text-[#0ECB81]'
                              : 'text-[#F6465D]'
                          }
                        >
                          {data.summary.netBuyVolume24hUsd >= 0 ? '+' : ''}
                          {formatUsd(data.summary.netBuyVolume24hUsd)}
                        </span>
                      </>
                    ) : null}
                  </div>
                </div>

                <div className="box-panel rounded p-3">
                  <div className="text-[10px] font-medium tracking-wider text-[#848E9C] uppercase">
                    Wash Ratio
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getWashCellTone(
                        data.washRatio.label,
                      )}`}
                    >
                      {formatWashRatio(data.washRatio.ratio, data.summary.reserveUsd)}
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#848E9C]">
                    {data.washRatio.label}
                  </div>
                </div>

                <div className="box-panel rounded p-3">
                  <div className="text-[10px] font-medium tracking-wider text-[#848E9C] uppercase">
                    Extraction Index
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className={`tabular-nums rounded border px-1.5 py-0.5 font-mono text-xs font-semibold ${getExtractionCellTone(
                        data.extractionIndex.band,
                      )}`}
                    >
                      {data.extractionIndex.score}/100
                    </span>
                  </div>
                  <div className="mt-1 font-mono text-[11px] text-[#848E9C]">
                    {data.extractionIndex.band}
                  </div>
                </div>
              </div>

              {/* (a) 4-Cohort Horizontal Stacked Flow Bar */}
              <div className="box-panel rounded p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-[#EAECEF] uppercase">
                      4-Cohort Trade &amp; LP Flow Segmentation
                    </h3>
                    <p className="font-mono text-[11px] text-[#848E9C]">
                      {data.cohorts.analyzedTradesCount} trades ·{' '}
                      {data.summary.lpEventsTracked === false
                        ? 'LP events untracked on Solana'
                        : `${data.cohorts.analyzedLpEventsCount} LP events`}{' '}
                      · Smart/Fresh{' '}
                      <span className="text-[#EAECEF]">
                        {data.cohorts.smartVsFreshRatio}x
                      </span>
                    </p>
                  </div>
                  <span className="tabular-nums font-mono text-xs text-[#848E9C]">
                    Total Flow {formatUsd(data.cohorts.totalAnalyzedFlowUsd)}
                  </span>
                </div>

                {/* Horizontal Stacked Bar */}
                <div className="flex h-3 w-full overflow-hidden rounded border border-[#1F2636] bg-[#090C10]">
                  {data.cohorts.segments.map((seg) => (
                    <div
                      key={seg.key}
                      title={`${seg.label}: ${seg.sharePct}% (${formatUsd(seg.volumeUsd)})`}
                      style={{
                        width: `${Math.max(seg.sharePct, seg.volumeUsd > 0 ? 2 : 0)}%`,
                        backgroundColor: SEGMENT_BAR_COLORS[seg.tone],
                      }}
                    />
                  ))}
                </div>

                {/* 4 Segment Cards */}
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {data.cohorts.segments.map((seg) => {
                    const isUntrackedLp =
                      seg.key === 'net_lp_flow' &&
                      (data.summary.lpEventsTracked === false ||
                        (data.cohorts.analyzedLpEventsCount === 0 && seg.volumeUsd === 0));
                    return (
                      <div
                        key={seg.key}
                        className="rounded border border-[#1F2636] bg-[#090C10] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate text-[11px] font-medium text-[#848E9C]">
                            {seg.label}
                          </span>
                          <span
                            className={`tabular-nums font-mono text-[11px] font-semibold ${
                              isUntrackedLp ? 'text-[#848E9C]' : SEGMENT_TEXT_COLORS[seg.tone]
                            }`}
                          >
                            {isUntrackedLp ? 'Untracked' : `${seg.sharePct}%`}
                          </span>
                        </div>
                        <div className="tabular-nums mt-1 font-mono text-xs font-semibold text-[#EAECEF]">
                          {isUntrackedLp ? 'N/A' : formatUsd(seg.volumeUsd)}
                        </div>
                        <div className="tabular-nums mt-0.5 font-mono text-[10px] text-[#848E9C]">
                          {isUntrackedLp ? (
                            data.summary.netBuyVolume24hUsd !== null &&
                            data.summary.netBuyVolume24hUsd !== undefined ? (
                              <>
                                24h Flow{' '}
                                {data.summary.netBuyVolume24hUsd >= 0 ? '+' : ''}
                                {formatUsd(data.summary.netBuyVolume24hUsd)}
                              </>
                            ) : (
                              'LP events unavailable on Solana'
                            )
                          ) : (
                            <>
                              Net {seg.netUsd >= 0 ? '+' : ''}
                              {formatUsd(seg.netUsd)} · {seg.walletCount}w
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* (b) 60fps OhlcvCanvasChart with 1H | 1D Toggle */}
              <div className="box-panel rounded p-4">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold tracking-wide text-[#EAECEF] uppercase">
                      Pool Price &amp; Volume Canvas
                    </h3>
                    <p className="font-mono text-[11px] text-[#848E9C]">
                      Pool {shortAddress(data.poolAddress, 6, 6)}
                    </p>
                  </div>
                  <div className="inline-flex rounded border border-[#1F2636] bg-[#090C10] p-0.5">
                    {(['hour', 'day'] as const).map((tf) => (
                      <button
                        key={tf}
                        type="button"
                        onClick={() => setTimeframe(tf)}
                        className={`rounded px-2.5 py-0.5 font-mono text-[11px] font-medium transition-colors ${
                          timeframe === tf
                            ? 'bg-[#171C28] text-[#0ECB81]'
                            : 'text-[#848E9C] hover:text-[#EAECEF]'
                        }`}
                      >
                        {tf === 'hour' ? '1H' : '1D'}
                      </button>
                    ))}
                  </div>
                </div>

                <OhlcvCanvasChart candles={data.candles} height={240} />
              </div>

              {/* (c) Solana RPC Authority Verification & Clickable SHA-256 DataReceipt */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <div className="box-panel rounded p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[#EAECEF] uppercase">
                      Solana Mainnet RPC Check
                    </span>
                    {data.mintVerification &&
                    !data.mintVerification.mintAuthorityActive &&
                    !data.mintVerification.freezeAuthorityActive ? (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0ECB81]">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Revoked
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[#F0B90B]">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        {data.mintVerification ? 'Authority Active' : 'Unavailable'}
                      </span>
                    )}
                  </div>

                  {data.mintVerification ? (
                    <dl className="mt-2.5 space-y-1.5 font-mono text-[11px]">
                      <div className="flex justify-between">
                        <dt className="text-[#848E9C]">Mint Authority</dt>
                        <dd
                          className={
                            data.mintVerification.mintAuthorityActive
                              ? 'text-[#F6465D]'
                              : 'text-[#0ECB81]'
                          }
                        >
                          {data.mintVerification.mintAuthorityActive
                            ? 'ACTIVE'
                            : 'REVOKED'}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#848E9C]">Freeze Authority</dt>
                        <dd
                          className={
                            data.mintVerification.freezeAuthorityActive
                              ? 'text-[#F6465D]'
                              : 'text-[#0ECB81]'
                          }
                        >
                          {data.mintVerification.freezeAuthorityActive
                            ? 'ACTIVE'
                            : 'REVOKED'}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#848E9C]">Decimals / Program</dt>
                        <dd className="text-[#EAECEF]">
                          {data.mintVerification.decimals} ·{' '}
                          {data.mintVerification.isToken2022 ? 'Token-2022' : 'SPL'}
                        </dd>
                      </div>
                      {data.tokenSecurity?.holderCount !== null &&
                        data.tokenSecurity?.holderCount !== undefined && (
                          <div className="flex justify-between">
                            <dt className="text-[#848E9C]">Holders</dt>
                            <dd className="tabular-nums text-[#EAECEF]">
                              {data.tokenSecurity.holderCount.toLocaleString('en-US')}
                            </dd>
                          </div>
                        )}
                      {data.tokenSecurity?.top10HolderPct !== null &&
                        data.tokenSecurity?.top10HolderPct !== undefined && (
                          <div className="flex justify-between">
                            <dt className="text-[#848E9C]">Top-10 Holders</dt>
                            <dd className="tabular-nums text-[#EAECEF]">
                              {data.tokenSecurity.top10HolderPct.toFixed(2)}%
                            </dd>
                          </div>
                        )}
                      {data.tokenSecurity?.gtScore !== undefined &&
                        data.tokenSecurity.gtScore > 0 && (
                          <div className="flex justify-between">
                            <dt className="text-[#848E9C]">GT Score</dt>
                            <dd className="tabular-nums text-[#EAECEF]">
                              {data.tokenSecurity.gtScore.toFixed(1)}
                            </dd>
                          </div>
                        )}
                      {data.summary.lockedLiquidityPct !== null &&
                        data.summary.lockedLiquidityPct !== undefined && (
                          <div className="flex justify-between">
                            <dt className="text-[#848E9C]">Locked Liquidity</dt>
                            <dd className="tabular-nums text-[#EAECEF]">
                              {data.summary.lockedLiquidityPct.toFixed(1)}%
                            </dd>
                          </div>
                        )}
                    </dl>
                  ) : (
                    <p className="mt-2 font-mono text-[11px] text-[#848E9C]">
                      Mint verification unavailable for this pool.
                    </p>
                  )}
                </div>

                {/* Clickable SHA-256 DataReceipt Badge */}
                <div className="box-panel rounded p-3.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold tracking-wide text-[#EAECEF] uppercase">
                      Verifiable DataReceipt
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleInspectReceipt(data.primaryReceiptId)}
                      className="inline-flex items-center gap-1 rounded border border-[#1F2636] bg-[#090C10] px-2 py-0.5 font-mono text-[10px] text-[#0ECB81] hover:border-[#2E3850]"
                    >
                      {data.primaryReceiptId}
                      <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                  </div>

                  {data.mintAddress && (
                    <p className="mt-2 truncate font-mono text-[11px] text-[#848E9C]">
                      Mint: <span className="text-[#EAECEF]">{data.mintAddress}</span>
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[11px] text-[#848E9C]">
                    Receipts attached: {payload?.receipts.length ?? 0} · Click badge
                    to inspect canonical SHA-256 payload.
                  </p>

                  {receiptOpen && (
                    <div className="mt-2 rounded border border-[#1F2636] bg-[#090C10] p-2 font-mono text-[10px] text-[#848E9C]">
                      {receiptProof?.receipt ? (
                        <div className="space-y-1">
                          <div className="break-all text-[#0ECB81]">
                            SHA-256: {receiptProof.receipt.sha256}
                          </div>
                          <div>Endpoint: {receiptProof.receipt.endpoint}</div>
                          <div>UTC: {receiptProof.receipt.fetchedAtUtc}</div>
                        </div>
                      ) : (
                        <span>Loading canonical receipt…</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* (d) 1-Click Publishing Actions */}
              <div className="box-panel rounded p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold tracking-wide text-[#EAECEF] uppercase">
                    Dual-Publishing &amp; Verification
                  </h3>
                  <CoinGeckoBadge compact />
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        'thread',
                        data.exports.xThread.join('\n\n'),
                      )
                    }
                    className="btn-mint-shiny inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold"
                  >
                    {copiedKey === 'thread' ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === 'thread'
                      ? 'Copied 4-Post Thread'
                      : 'Copy 4-Post X Thread'}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadMarkdown}
                    className="btn-black-shiny inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium"
                  >
                    <Download className="h-3.5 w-3.5 text-[#0ECB81]" />
                    Download Markdown Brief
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopyText('embed', iframeSnippet)}
                    className="btn-black-shiny inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium"
                  >
                    {copiedKey === 'embed' ? (
                      <Check className="h-3.5 w-3.5 text-[#0ECB81]" />
                    ) : (
                      <Code2 className="h-3.5 w-3.5 text-[#848E9C]" />
                    )}
                    {copiedKey === 'embed'
                      ? 'Copied <iframe>'
                      : 'Copy <iframe> Embed'}
                  </button>
                </div>

                {/* Live X Thread Preview */}
                <div className="mt-3 space-y-1.5">
                  {data.exports.xThread.map((post, idx) => (
                    <pre
                      key={idx}
                      className="overflow-x-auto rounded border border-[#1F2636] bg-[#090C10] p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-[#EAECEF]"
                    >
                      {post}
                    </pre>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
