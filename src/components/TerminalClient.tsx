'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowDownUp,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import type { PoolCohortRow, TimeframeWindow } from '@/lib/analytics/types';
import type {
  TerminalCohortFilter,
  TerminalPayload,
  TerminalSortField,
} from '@/lib/api/terminalService';
import { AutopsyDrawer } from '@/components/AutopsyDrawer';
import { ExtractionGaugeBar, SmartFreshBar } from '@/components/charts/GaugeBar';
import { MiniSparkline } from '@/components/charts/MiniSparkline';
import { CoinGeckoBadge } from '@/components/CoinGeckoBadge';
import { CohortScopeLogo } from '@/components/CohortScopeLogo';
import { WalletXRayModal } from '@/components/WalletXRayModal';
import {
  formatAgeHours,
  formatPct,
  formatTokenPrice,
  formatUsd,
  formatWashRatio,
  getExtractionCellTone,
  getWashCellTone,
  shortAddress,
} from '@/lib/format';

interface TerminalClientProps {
  initialAutopsyMode?: string | null;
  initialPool?: string | null;
}

const COHORT_PILLS: Array<{ value: TerminalCohortFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'fresh', label: 'Fresh (0–24h)' },
  { value: 'mid', label: 'Mid (1–7d)' },
  { value: 'survivors', label: 'Survivors (7–30d)' },
  { value: 'rwa', label: 'RWA / Stocks' },
];

const DEX_PILLS: Array<{ value: string; label: string }> = [
  { value: 'raydium', label: 'Raydium' },
  { value: 'meteora', label: 'Meteora' },
  { value: 'orca', label: 'Orca' },
  { value: 'pumpswap', label: 'PumpSwap' },
];

const TIMEFRAME_PILLS: TimeframeWindow[] = ['1h', '6h', '24h'];

function getWindowChangePct(row: PoolCohortRow, win: TimeframeWindow): number {
  if (win === '1h') return row.priceChange1hPct;
  if (win === '6h') return row.priceChange6hPct;
  return row.priceChange24hPct;
}

function buildDailyBriefMarkdown(payload: TerminalPayload): string {
  const summaries = payload.data.summaries;
  const rows = payload.data.rows;
  const topOrganic = summaries?.leaders.organicSurvivors['24h'] ?? [];
  const topTraps = summaries?.leaders.washDrainTraps['24h'] ?? [];
  const narratives = summaries?.leaders.narrativeRotation ?? [];
  const receipt = payload.receipts[0];

  const lines: string[] = [
    '# CohortScope Daily Solana Launch Autopsy Brief',
    '',
    `- **Generated UTC:** ${new Date().toISOString()}`,
    `- **Tracked Pools:** ${summaries?.counts.totalPools ?? rows.length}`,
    `- **7d Liquidity Survival:** ${summaries?.metrics.survival7dPct ?? '--'}%`,
    `- **24h Liquidity Drain:** ${summaries ? formatUsd(summaries.metrics.drain24hUsd) : '--'}`,
    `- **Avg Extraction Index:** ${summaries?.metrics.avgExtractionIndex ?? '--'}/100 (${summaries?.metrics.avgExtractionBand ?? '--'})`,
    `- **Smart vs. Fresh Ratio:** ${summaries?.metrics.smartVsFreshRatio ?? '--'}x`,
    '',
    '## Top Organic Survivors (24h)',
    '',
    '| Pair | DEX | Price | 24h % | Wash Ratio | Extraction |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...topOrganic.map(
      (r) =>
        `| ${r.baseTokenSymbol}/${r.quoteTokenSymbol} | ${r.dexName} | ${formatTokenPrice(
          r.priceUsd,
        )} | ${formatPct(r.priceChange24hPct)} | ${r.washRatio.ratio}x | ${
          r.extractionIndex.score
        }/100 |`,
    ),
    '',
    '## Top Wash / Drain Traps (24h)',
    '',
    '| Pair | DEX | 24h Vol | LP Reserve | Wash Ratio | Extraction |',
    '| --- | --- | ---: | ---: | ---: | ---: |',
    ...topTraps.map(
      (r) =>
        `| ${r.baseTokenSymbol}/${r.quoteTokenSymbol} | ${r.dexName} | ${formatUsd(
          r.volume24hUsd,
        )} | ${formatUsd(r.reserveUsd)} | ${r.washRatio.ratio}x | ${
          r.extractionIndex.score
        }/100 |`,
    ),
    '',
    '## Solana Narrative Rotation',
    '',
    ...narratives.map(
      (n, idx) =>
        `${idx + 1}. **${n.name}**: ${formatPct(n.rotationDeltaPct)} (24h Vol: ${formatUsd(
          n.volume24hUsd,
        )})`,
    ),
    '',
    '## Data Provenance',
    '',
    receipt
      ? `- **Receipt ID:** \`${receipt.id}\` · **SHA-256:** \`${receipt.sha256}\``
      : '- Live CoinGecko Analyst API + Solana Mainnet RPC',
    '',
    '_Powered by [CoinGecko API](https://www.coingecko.com/en/api)_',
  ];

  return lines.join('\n');
}

interface TerminalTableRowProps {
  row: PoolCohortRow;
  onSelect: (row: PoolCohortRow) => void;
}

const TerminalTableRow = React.memo(function TerminalTableRow({
  row,
  onSelect,
}: TerminalTableRowProps) {
  return (
    <tr
      onClick={() => onSelect(row)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(row);
        }
      }}
      tabIndex={0}
      className="cursor-pointer border-t border-[#1F2636] text-xs transition-colors hover:bg-[#171C28] focus:bg-[#171C28] focus:outline-none"
    >
      <td className="px-3 py-2.5 whitespace-nowrap">
        <div className="flex items-center gap-2">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#1F2636] bg-[#090C10] font-mono text-[10px] font-semibold text-[#EAECEF]">
            {row.baseTokenSymbol.slice(0, 3)}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-medium text-[#EAECEF]">
              <span className="truncate">{row.baseTokenSymbol}</span>
              <span className="text-[#848E9C]">/{row.quoteTokenSymbol}</span>
              {row.isRwa && (
                <span className="rounded border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-1 py-0.2 font-mono text-[9px] text-[#60A5FA]">
                  RWA
                </span>
              )}
            </div>
            <div className="font-mono text-[10px] text-[#848E9C]">
              {row.dexName} · {shortAddress(row.poolAddress, 4, 4)}
            </div>
          </div>
        </div>
      </td>

      <td className="tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap text-[#EAECEF]">
        {formatTokenPrice(row.priceUsd)}
      </td>

      <td
        className={`tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap ${
          row.priceChange24hPct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
        }`}
      >
        {formatPct(row.priceChange24hPct)}
      </td>

      <td className="tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap text-[#EAECEF]">
        {formatUsd(row.volume24hUsd)}
      </td>

      <td className="tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap text-[#EAECEF]">
        {formatUsd(row.reserveUsd)}
      </td>

      <td className="tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap">
        <span className="text-[#0ECB81]">{row.buys24h}</span>
        <span className="text-[#848E9C]"> / </span>
        <span className="text-[#F6465D]">{row.sells24h}</span>
      </td>

      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <span
          className={`tabular-nums inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-medium ${getWashCellTone(
            row.washRatio.label,
          )}`}
        >
          {formatWashRatio(row.washRatio.ratio, row.reserveUsd)}
        </span>
      </td>

      <td className="px-3 py-2.5 text-right whitespace-nowrap">
        <span
          className={`tabular-nums inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${getExtractionCellTone(
            row.extractionIndex.band,
          )}`}
        >
          {row.extractionIndex.score} · {row.extractionIndex.band}
        </span>
      </td>

      <td className="tabular-nums px-3 py-2.5 text-right font-mono whitespace-nowrap text-[#848E9C]">
        {formatAgeHours(row.ageHours)}
      </td>
    </tr>
  );
});

export function TerminalClient({
  initialAutopsyMode,
  initialPool,
}: TerminalClientProps) {
  const [payload, setPayload] = useState<TerminalPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [cohortFilter, setCohortFilter] = useState<TerminalCohortFilter>('all');
  const [dexFilter, setDexFilter] = useState<string | null>(null);
  const [organicOnly, setOrganicOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortField, setSortField] = useState<TerminalSortField>('volume24hUsd');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  const [organicWindow, setOrganicWindow] = useState<TimeframeWindow>('24h');
  const [trapWindow, setTrapWindow] = useState<TimeframeWindow>('24h');

  const [activeMode, setActiveMode] = useState<'terminal' | 'embeds'>('terminal');
  const [walletModalOpen, setWalletModalOpen] = useState<boolean>(false);
  const [selectedPool, setSelectedPool] = useState<{
    poolAddress: string;
    mintAddress: string | null;
  } | null>(initialPool ? { poolAddress: initialPool, mintAddress: null } : null);

  const [copiedEmbed, setCopiedEmbed] = useState<'overview' | 'autopsy' | 'mcp' | null>(null);
  const autoOpenedTopRef = useRef<boolean>(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadTerminal = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setNetworkError(null);
      try {
        const params = new URLSearchParams({
          cohort: cohortFilter,
          sort: sortField,
          order: sortOrder,
        });
        if (dexFilter) params.set('dex', dexFilter);
        if (organicOnly) params.set('organicOnly', 'true');
        if (searchQuery.trim()) params.set('q', searchQuery.trim());

        const res = await fetch(`/api/terminal?${params.toString()}`, {
          cache: 'no-store',
          signal,
        });
        const json = (await res.json()) as TerminalPayload;
        setPayload(json);

        if (
          initialAutopsyMode === 'top' &&
          !autoOpenedTopRef.current &&
          json.ok &&
          json.data.rows.length > 0
        ) {
          autoOpenedTopRef.current = true;
          const top =
            json.data.rows.find(
              (r) => r.buys24h + r.sells24h >= 500 && r.reserveUsd >= 10_000,
            ) ?? json.data.rows[0];
          setSelectedPool({
            poolAddress: top.poolAddress,
            mintAddress: top.baseTokenAddress || null,
          });
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setNetworkError('Unable to reach /api/terminal endpoint.');
      } finally {
        setLoading(false);
      }
    },
    [cohortFilter, dexFilter, organicOnly, searchQuery, sortField, sortOrder, initialAutopsyMode],
  );

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadTerminal(controller.signal);
    }, 120);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [loadTerminal]);

  // '/' keyboard shortcut focuses the search input cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (e.key === '/' && !isEditable) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleSort = (field: TerminalSortField) => {
    if (sortField === field) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const handleInspectRow = useCallback((row: PoolCohortRow) => {
    setSelectedPool({
      poolAddress: row.poolAddress,
      mintAddress: row.baseTokenAddress || null,
    });
  }, []);

  const handleInspectTopAutopsy = () => {
    const rowsList = payload?.data.rows ?? [];
    const first =
      rowsList.find(
        (r) => r.buys24h + r.sells24h >= 500 && r.reserveUsd >= 10_000,
      ) ?? rowsList[0];
    if (!first) return;
    handleInspectRow(first);
  };

  const handleExportDailyBrief = () => {
    if (!payload) return;
    const md = buildDailyBriefMarkdown(payload);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cohortscope-daily-brief-${new Date().toISOString().slice(0, 10)}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const summaries = payload?.data.summaries ?? null;
  const rows = useMemo(() => payload?.data.rows ?? [], [payload]);
  const solanaPulse = payload?.data.solanaPulse ?? null;

  const topPoolForEmbed = rows[0]?.poolAddress ?? null;
  const embedOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://cohort-scope.vercel.app';

  const copyEmbedCode = async (kind: 'overview' | 'autopsy' | 'mcp', html: string) => {
    try {
      await navigator.clipboard.writeText(html);
      setCopiedEmbed(kind);
      setTimeout(() => setCopiedEmbed((c) => (c === kind ? null : c)), 2000);
    } catch {
      // Clipboard API restricted
    }
  };

  return (
    <div className="min-h-screen bg-[#090C10] text-[#EAECEF]">
      {/* Row 0a: 32px Micro-Ticker Strip */}
      <div className="border-b border-[#1F2636] bg-[#080A0F]">
        <div className="mx-auto flex min-h-8 max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-1 font-mono text-[11px] text-[#848E9C]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              24h Solana Vol:{' '}
              <strong className="tabular-nums text-[#EAECEF]">
                {summaries ? formatUsd(summaries.counts.trackedVolume24hUsd) : '--'}
              </strong>
            </span>
            <span>
              Tracked Launches:{' '}
              <strong className="tabular-nums text-[#EAECEF]">
                {summaries ? summaries.counts.totalPools : '--'}
              </strong>
            </span>
            <span>
              Avg Extraction Index:{' '}
              <strong
                className={`tabular-nums ${
                  !summaries
                    ? 'text-[#EAECEF]'
                    : summaries.metrics.avgExtractionIndex <= 35
                      ? 'text-[#0ECB81]'
                      : summaries.metrics.avgExtractionIndex <= 65
                        ? 'text-[#F0B90B]'
                        : 'text-[#F6465D]'
                }`}
              >
                {summaries ? `${summaries.metrics.avgExtractionIndex}/100` : '--'}
              </strong>
            </span>
            <span>
              Mainnet:{' '}
              <strong className="tabular-nums text-[#0ECB81]">
                {solanaPulse
                  ? solanaPulse.circulatingSol !== null
                    ? `Epoch ${solanaPulse.epoch} · ${(
                        solanaPulse.circulatingSol / 1_000_000
                      ).toFixed(1)}M SOL`
                    : `Epoch ${solanaPulse.epoch} · ${solanaPulse.slotProgressPct.toFixed(1)}%`
                  : '--'}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTerminal()}
              disabled={loading}
              className="btn-black-shiny inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-[10px] disabled:opacity-50"
            >
              <RefreshCw className={`h-2.5 w-2.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <CoinGeckoBadge compact />
          </div>
        </div>
      </div>

      {/* Row 0b: 48px Header Bar */}
      <header className="glass-header-obsidian sticky top-0 z-30">
        <div className="mx-auto flex min-h-12 max-w-[1440px] flex-wrap items-center justify-between gap-3 px-3 py-1.5">
          <div className="flex items-center gap-4">
            <Link href="/" className="shrink-0">
              <CohortScopeLogo size="sm" showTag />
            </Link>

            <nav aria-label="Terminal Modes" className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveMode('terminal')}
                className={`rounded-xl px-3 py-1 text-xs font-medium transition-colors ${
                  activeMode === 'terminal'
                    ? 'btn-black-shiny text-[#0ECB81]'
                    : 'text-[#848E9C] hover:text-[#EAECEF]'
                }`}
              >
                Market Terminal
              </button>
              <button
                type="button"
                onClick={() => setWalletModalOpen(true)}
                className="btn-black-shiny inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-medium text-[#848E9C] hover:text-[#EAECEF]"
              >
                <Wallet className="h-3.5 w-3.5" />
                Wallet PnL X-Ray
              </button>
              <button
                type="button"
                onClick={() =>
                  setActiveMode((m) => (m === 'embeds' ? 'terminal' : 'embeds'))
                }
                className={`inline-flex items-center gap-1 rounded-xl px-3 py-1 text-xs font-medium transition-colors ${
                  activeMode === 'embeds'
                    ? 'btn-black-shiny text-[#0ECB81]'
                    : 'text-[#848E9C] hover:text-[#EAECEF]'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Embeds &amp; Brief
              </button>
            </nav>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2 sm:flex-initial">
            <div className="relative w-full max-w-[240px]">
              <Search className="pointer-events-none absolute top-2 left-2.5 h-3.5 w-3.5 text-[#848E9C]" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search symbol, pool, mint…"
                aria-label="Filter pools by symbol, pool address, or mint"
                className="h-8 w-full rounded-xl border border-[#1F2636] bg-[#11151E] pr-7 pl-8 font-mono text-xs text-[#EAECEF] placeholder-[#848E9C] focus:border-[#0ECB81] focus:outline-none"
              />
              <kbd className="pointer-events-none absolute top-2 right-2 rounded border border-[#1F2636] bg-[#090C10] px-1 font-mono text-[9px] text-[#848E9C]">
                /
              </kbd>
            </div>

            <button
              type="button"
              onClick={handleInspectTopAutopsy}
              disabled={rows.length === 0}
              className="btn-mint-shiny inline-flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Inspect Top Autopsy
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-2 p-3">
        {/* Error / API_KEY_MISSING Banner */}
        {(networkError || (payload && !payload.ok)) && (
          <div
            role="status"
            className="box-panel flex flex-wrap items-center justify-between gap-3 rounded border-[#F0B90B]/40 px-4 py-2.5 text-xs"
          >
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
              onClick={() => void loadTerminal()}
              className="inline-flex items-center gap-1.5 rounded border border-[#1F2636] bg-[#171C28] px-2.5 py-1 font-mono text-[11px] text-[#EAECEF]"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        )}

        {/* Embeds & Brief Panel (when toggled from Row 0b) */}
        {activeMode === 'embeds' && (
          <section className="box-panel space-y-3 rounded p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2636] pb-3">
              <div>
                <h2 className="text-sm font-semibold text-[#EAECEF]">
                  Embeddable &lt;iframe&gt; Widgets, Solana Blink &amp; Daily Brief
                </h2>
                <p className="text-xs text-[#848E9C]">
                  Drop frameless live CoinGlass-style CohortScope cards into
                  research threads, Notion docs, or dashboards.
                </p>
              </div>
              <button
                type="button"
                onClick={handleExportDailyBrief}
                disabled={!payload}
                className="btn-mint-shiny inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download Daily Brief (.md)
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              <div className="rounded border border-[#1F2636] bg-[#090C10] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#EAECEF]">
                    /embed/overview
                  </span>
                  <div className="flex items-center gap-2">
                    <Link
                      href="/embed/overview"
                      target="_blank"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-[#848E9C] hover:text-[#EAECEF]"
                    >
                      Preview <ExternalLink className="h-3 w-3" />
                    </Link>
                    <button
                      type="button"
                      onClick={() =>
                        void copyEmbedCode(
                          'overview',
                          `<iframe src="${embedOrigin}/embed/overview" width="100%" height="240" style="border:1px solid #1F2636;border-radius:6px;background:#090C10;" loading="lazy"></iframe>`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#1F2636] bg-[#11151E] px-2 py-0.5 font-mono text-[11px] text-[#0ECB81]"
                    >
                      {copiedEmbed === 'overview' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedEmbed === 'overview' ? 'Copied' : 'Copy iframe'}
                    </button>
                  </div>
                </div>
                <pre className="mt-2 overflow-x-auto font-mono text-[10px] text-[#848E9C]">
                  {`<iframe src="${embedOrigin}/embed/overview" width="100%" height="240" ... />`}
                </pre>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#EAECEF]">
                    /embed/autopsy/[pool] &amp; Solana Blink
                  </span>
                  <div className="flex items-center gap-2">
                    {topPoolForEmbed && (
                      <Link
                        href={`/embed/autopsy/${topPoolForEmbed}`}
                        target="_blank"
                        className="inline-flex items-center gap-1 font-mono text-[11px] text-[#848E9C] hover:text-[#EAECEF]"
                      >
                        Preview <ExternalLink className="h-3 w-3" />
                      </Link>
                    )}
                    <button
                      type="button"
                      disabled={!topPoolForEmbed}
                      onClick={() =>
                        topPoolForEmbed &&
                        void copyEmbedCode(
                          'autopsy',
                          `<iframe src="${embedOrigin}/embed/autopsy/${topPoolForEmbed}" width="100%" height="440" style="border:1px solid #1F2636;border-radius:6px;background:#090C10;" loading="lazy"></iframe>`,
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#1F2636] bg-[#11151E] px-2 py-0.5 font-mono text-[11px] text-[#0ECB81] disabled:opacity-50"
                    >
                      {copiedEmbed === 'autopsy' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedEmbed === 'autopsy' ? 'Copied' : 'Copy iframe'}
                    </button>
                  </div>
                </div>
                <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-[#848E9C]">
                  <span>Action Endpoint: /api/actions/autopsy</span>
                  <a
                    href="/api/actions/autopsy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#0ECB81] hover:underline"
                  >
                    Inspect Blink JSON
                  </a>
                </div>
              </div>

              <div className="rounded border border-[#1F2636] bg-[#090C10] p-3">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-[#EAECEF]">
                    Agent / MCP Endpoint
                  </span>
                  <div className="flex items-center gap-2">
                    <a
                      href="/api/mcp"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-[11px] text-[#848E9C] hover:text-[#EAECEF]"
                    >
                      Manifest <ExternalLink className="h-3 w-3" />
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void copyEmbedCode(
                          'mcp',
                          JSON.stringify(
                            {
                              mcpServers: {
                                cohortscope: {
                                  type: 'http',
                                  url: `${embedOrigin}/api/mcp`,
                                },
                              },
                            },
                            null,
                            2,
                          ),
                        )
                      }
                      className="inline-flex items-center gap-1 rounded border border-[#1F2636] bg-[#11151E] px-2 py-0.5 font-mono text-[11px] text-[#0ECB81]"
                    >
                      {copiedEmbed === 'mcp' ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedEmbed === 'mcp' ? 'Copied' : 'Copy /api/mcp'}
                    </button>
                  </div>
                </div>
                <pre className="mt-2 overflow-x-auto font-mono text-[10px] text-[#848E9C]">
                  {`POST ${embedOrigin}/api/mcp (Streamable HTTP · 6 Tools)`}
                </pre>
              </div>
            </div>
          </section>
        )}

        {/* Row 1: 4 Top Mini-Metric Boxes (equal 4-column grid, 8px gap) */}
        <section
          aria-label="Key Market Metrics"
          className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4"
        >
          {/* Box 1: 7d Liquidity Survival + area sparkline */}
          <div className="box-panel-highlight flex h-[116px] flex-col justify-between rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#848E9C] uppercase">
                7d Liquidity Survival
              </span>
              <span className="tabular-nums font-mono text-base font-semibold text-[#0ECB81]">
                {summaries ? `${summaries.metrics.survival7dPct.toFixed(1)}%` : '--'}
              </span>
            </div>
            <MiniSparkline
              values={summaries?.metrics.survivalSparkline ?? []}
              variant="area"
              strokeColor="#0ECB81"
              fillColor="rgba(14, 203, 129, 0.14)"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#848E9C]">
              <span>Mid + Survivor healthy share</span>
              <span>1–30d</span>
            </div>
          </div>

          {/* Box 2: 24h Liquidity Drain + spike sparkline */}
          <div className="box-panel-highlight flex h-[116px] flex-col justify-between rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#848E9C] uppercase">
                24h Liquidity Drain
              </span>
              <span className="tabular-nums font-mono text-base font-semibold text-[#F6465D]">
                {summaries ? formatUsd(summaries.metrics.drain24hUsd) : '--'}
              </span>
            </div>
            <MiniSparkline
              values={summaries?.metrics.drainSparkline ?? []}
              variant="spike"
              strokeColor="#F6465D"
            />
            <div className="flex justify-between font-mono text-[10px] text-[#848E9C]">
              <span>Net sell-imbalance outflow pressure</span>
              <span className="tabular-nums text-[#F6465D]">
                {summaries
                  ? summaries.metrics.drain24hPct > 0 && summaries.metrics.drain24hPct < 0.01
                    ? '<0.01% LP'
                    : `${summaries.metrics.drain24hPct.toFixed(2)}% LP`
                  : '--'}
              </span>
            </div>
          </div>

          {/* Box 3: Avg Extraction Index (0-100) + 4-segment gauge bar */}
          <div className="box-panel-highlight flex h-[116px] flex-col justify-between rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#848E9C] uppercase">
                Avg Extraction Index
              </span>
              <span className="tabular-nums font-mono text-base font-semibold text-[#EAECEF]">
                {summaries ? `${summaries.metrics.avgExtractionIndex}/100` : '--'}
              </span>
            </div>
            <ExtractionGaugeBar
              score={summaries?.metrics.avgExtractionIndex ?? 0}
            />
            <div className="flex justify-between font-mono text-[10px] text-[#848E9C]">
              <span>0 Organic · 100 Extractive</span>
              <span className="text-[#EAECEF]">
                {summaries ? summaries.metrics.avgExtractionBand : '--'}
              </span>
            </div>
          </div>

          {/* Box 4: Smart vs. Fresh Flow + gradient bar */}
          <div className="box-panel-highlight flex h-[116px] flex-col justify-between rounded-2xl p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#848E9C] uppercase">
                Smart vs. Fresh Flow
              </span>
              <span className="tabular-nums font-mono text-base font-semibold text-[#0ECB81]">
                {summaries ? `${summaries.metrics.smartVsFreshRatio.toFixed(2)}x` : '--'}
              </span>
            </div>
            <SmartFreshBar
              smartSharePct={summaries?.metrics.smartFlowSharePct ?? 50}
            />
            <div className="flex justify-between font-mono text-[10px] text-[#848E9C]">
              <span className="text-[#F6465D]">Fresh Exit</span>
              <span className="tabular-nums text-[#EAECEF]">
                {summaries ? `${summaries.metrics.smartFlowSharePct}% Smart` : '--'}
              </span>
              <span className="text-[#0ECB81]">Smart</span>
            </div>
          </div>
        </section>

        {/* Row 2: 4 Ranked Leader Boxes (equal 4-column grid, 8px gap) */}
        <section
          aria-label="Ranked Leader Boards"
          className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-4"
        >
          {/* Leader 1: Solana Market Pulse */}
          <div className="box-panel flex flex-col justify-between rounded p-3">
            <div className="mb-2 flex items-center justify-between border-b border-[#1F2636] pb-2">
              <h2 className="text-xs font-semibold text-[#EAECEF] uppercase">
                Solana Market Pulse
              </h2>
              <span className="font-mono text-[10px] text-[#0ECB81]">LIVE</span>
            </div>
            <dl className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <dt className="text-[#848E9C]">SOL Price</dt>
                <dd className="tabular-nums font-mono font-medium text-[#EAECEF]">
                  {summaries?.leaders.marketPulse.solPriceUsd
                    ? formatTokenPrice(summaries.leaders.marketPulse.solPriceUsd)
                    : '--'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#848E9C]">Solana Ecosystem MCap</dt>
                <dd className="tabular-nums font-mono font-medium text-[#EAECEF]">
                  {summaries?.leaders.marketPulse.solanaDefiMcapUsd
                    ? formatUsd(summaries.leaders.marketPulse.solanaDefiMcapUsd)
                    : '--'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#848E9C]">Tokenized RWA Vol</dt>
                <dd className="tabular-nums font-mono font-medium text-[#EAECEF]">
                  {summaries
                    ? formatUsd(summaries.leaders.marketPulse.tokenizedRwaVol24hUsd)
                    : '--'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#848E9C]">0–24h Survival</dt>
                <dd className="tabular-nums font-mono font-medium text-[#0ECB81]">
                  {summaries
                    ? `${summaries.leaders.marketPulse.freshSurvivalPct.toFixed(1)}%`
                    : '--'}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#848E9C]">Mainnet Epoch</dt>
                <dd className="tabular-nums font-mono font-medium text-[#EAECEF]">
                  {summaries?.leaders.marketPulse.mainnetEpoch !== null &&
                  summaries?.leaders.marketPulse.mainnetEpoch !== undefined
                    ? `#${summaries.leaders.marketPulse.mainnetEpoch}`
                    : '--'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Leader 2: Organic Survivors */}
          <div className="box-panel rounded p-3">
            <div className="mb-2 flex items-center justify-between border-b border-[#1F2636] pb-2">
              <h2 className="text-xs font-semibold text-[#EAECEF] uppercase">
                Organic Survivors
              </h2>
              <div className="flex gap-1">
                {TIMEFRAME_PILLS.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setOrganicWindow(tf)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      organicWindow === tf
                        ? 'bg-[#171C28] text-[#0ECB81]'
                        : 'text-[#848E9C] hover:text-[#EAECEF]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
            <ul className="space-y-1.5 text-xs">
              {(summaries?.leaders.organicSurvivors[organicWindow] ?? []).map((item, i) => {
                const chg = getWindowChangePct(item, organicWindow);
                return (
                  <li key={item.poolAddress}>
                    <button
                      type="button"
                      onClick={() => handleInspectRow(item)}
                      className="flex w-full items-center justify-between rounded px-1.5 py-1 text-left transition-colors hover:bg-[#171C28]"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="tabular-nums font-mono text-[10px] text-[#848E9C]">
                          {i + 1}
                        </span>
                        <span className="truncate font-medium text-[#EAECEF]">
                          {item.baseTokenSymbol}
                        </span>
                        <span className="font-mono text-[10px] text-[#848E9C]">
                          EI {item.extractionIndex.score}
                        </span>
                      </span>
                      <span
                        className={`tabular-nums font-mono text-[11px] font-medium ${
                          chg >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
                        }`}
                      >
                        {formatPct(chg)}
                      </span>
                    </button>
                  </li>
                );
              })}
              {!summaries && (
                <li className="py-4 text-center font-mono text-[11px] text-[#848E9C]">
                  {loading ? 'Loading cohorts…' : 'No data'}
                </li>
              )}
            </ul>
          </div>

          {/* Leader 3: Wash / Drain Traps */}
          <div className="box-panel rounded p-3">
            <div className="mb-2 flex items-center justify-between border-b border-[#1F2636] pb-2">
              <h2 className="text-xs font-semibold text-[#EAECEF] uppercase">
                Wash / Drain Traps
              </h2>
              <div className="flex gap-1">
                {TIMEFRAME_PILLS.map((tf) => (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTrapWindow(tf)}
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      trapWindow === tf
                        ? 'bg-[#171C28] text-[#F6465D]'
                        : 'text-[#848E9C] hover:text-[#EAECEF]'
                    }`}
                  >
                    {tf}
                  </button>
                ))}
              </div>
            </div>
            <ul className="space-y-1.5 text-xs">
              {(summaries?.leaders.washDrainTraps[trapWindow] ?? []).map((item, i) => (
                <li key={item.poolAddress}>
                  <button
                    type="button"
                    onClick={() => handleInspectRow(item)}
                    className="flex w-full items-center justify-between rounded px-1.5 py-1 text-left transition-colors hover:bg-[#171C28]"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="tabular-nums font-mono text-[10px] text-[#848E9C]">
                        {i + 1}
                      </span>
                      <span className="truncate font-medium text-[#EAECEF]">
                        {item.baseTokenSymbol}
                      </span>
                      <span className="tabular-nums font-mono text-[10px] text-[#F0B90B]">
                        {formatWashRatio(item.washRatio.ratio, item.reserveUsd)}
                      </span>
                    </span>
                    <span className="tabular-nums font-mono text-[11px] font-semibold text-[#F6465D]">
                      EI {item.extractionIndex.score}
                    </span>
                  </button>
                </li>
              ))}
              {!summaries && (
                <li className="py-4 text-center font-mono text-[11px] text-[#848E9C]">
                  {loading ? 'Scanning traps…' : 'No data'}
                </li>
              )}
            </ul>
          </div>

          {/* Leader 4: Narrative Rotation */}
          <div className="box-panel rounded p-3">
            <div className="mb-2 flex items-center justify-between border-b border-[#1F2636] pb-2">
              <h2 className="text-xs font-semibold text-[#EAECEF] uppercase">
                Narrative Rotation
              </h2>
              <span className="font-mono text-[10px] text-[#848E9C]">24H Δ</span>
            </div>
            <ul className="space-y-1.5 text-xs">
              {(summaries?.leaders.narrativeRotation ?? []).map((n, i) => (
                <li
                  key={n.id}
                  className="flex items-center justify-between rounded px-1.5 py-1"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="tabular-nums font-mono text-[10px] text-[#848E9C]">
                      {i + 1}
                    </span>
                    <span className="truncate text-[#EAECEF]">{n.name}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
                    <span className="tabular-nums text-[#848E9C]">
                      {formatUsd(n.volume24hUsd)}
                    </span>
                    <span
                      className={`tabular-nums font-medium ${
                        n.rotationDeltaPct >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
                      }`}
                    >
                      {formatPct(n.rotationDeltaPct)}
                    </span>
                  </span>
                </li>
              ))}
              {!summaries && (
                <li className="py-4 text-center font-mono text-[11px] text-[#848E9C]">
                  {loading ? 'Ranking categories…' : 'No data'}
                </li>
              )}
            </ul>
          </div>
        </section>

        {/* Row 3: Section Title + Filter Pill Strip + Dense React.memo Table */}
        <section className="box-panel rounded">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1F2636] px-3 py-2.5">
            <div>
              <h2 className="text-xs font-semibold tracking-wide text-[#EAECEF] uppercase">
                Solana Launch Cohort Scanner
              </h2>
              <p className="font-mono text-[11px] text-[#848E9C]">
                Click any pool row to open its 4-Cohort Autopsy Drawer ·{' '}
                <span className="tabular-nums text-[#EAECEF]">
                  {rows.length}
                </span>{' '}
                pools shown
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setOrganicOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 font-mono text-[11px] font-medium transition-colors ${
                  organicOnly
                    ? 'border-[#0ECB81]/60 bg-[#0ECB81]/15 text-[#0ECB81]'
                    : 'border-[#1F2636] bg-[#090C10] text-[#848E9C] hover:text-[#EAECEF]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Organic Only
              </button>

              <button
                type="button"
                onClick={handleExportDailyBrief}
                disabled={!payload}
                className="btn-black-shiny inline-flex items-center gap-1.5 rounded px-2.5 py-1 font-mono text-[11px] font-medium disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-[#0ECB81]" />
                Export Daily Brief
              </button>
            </div>
          </div>

          {/* Filter Pill Strip */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[#1F2636] bg-[#090C10] px-3 py-2">
            {COHORT_PILLS.map((pill) => (
              <button
                key={pill.value}
                type="button"
                onClick={() => setCohortFilter(pill.value)}
                className={`rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  cohortFilter === pill.value
                    ? 'border-[#0ECB81]/60 bg-[#0ECB81]/15 text-[#0ECB81]'
                    : 'border-[#1F2636] bg-[#11151E] text-[#848E9C] hover:text-[#EAECEF]'
                }`}
              >
                {pill.label}
              </button>
            ))}

            <span aria-hidden="true" className="mx-1 h-4 w-px bg-[#1F2636]" />

            {DEX_PILLS.map((pill) => {
              const active = dexFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() =>
                    setDexFilter((cur) => (cur === pill.value ? null : pill.value))
                  }
                  className={`rounded border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 text-[#60A5FA]'
                      : 'border-[#1F2636] bg-[#11151E] text-[#848E9C] hover:text-[#EAECEF]'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Dense Tabular-Nums Data Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#1F2636] bg-[#11151E] font-mono text-[10px] tracking-wider text-[#848E9C] uppercase">
                  <th className="px-3 py-2.5">Token / DEX Pool</th>
                  <th className="px-3 py-2.5 text-right">Price</th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('priceChange24hPct')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      24h %
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('volume24hUsd')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      24h Vol
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('reserveUsd')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      LP Reserve
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">24h Buys/Sells</th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('washRatio')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      Wash Ratio
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('extractionIndex')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      Extraction Index
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => handleSort('ageHours')}
                      className="inline-flex items-center gap-1 hover:text-[#EAECEF]"
                    >
                      Age
                      <ArrowDownUp className="h-3 w-3" />
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <TerminalTableRow
                    key={row.poolAddress}
                    row={row}
                    onSelect={handleInspectRow}
                  />
                ))}

                {loading && rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-3 py-10 text-center font-mono text-xs text-[#848E9C]"
                    >
                      Scanning Solana pools across CoinGecko Analyst megafilter…
                    </td>
                  </tr>
                )}

                {!loading && rows.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-3 py-10 text-center font-mono text-xs text-[#848E9C]"
                    >
                      No pools match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      {/* Terminal Footer */}
      <footer className="mt-4 border-t border-[#1F2636] bg-[#080A0F] px-4 py-4">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 text-xs text-[#848E9C]">
          <div className="flex flex-wrap items-center gap-3">
            <Link href="/" className="hover:text-[#EAECEF]">
              Overview
            </Link>
            <Link href="/embed/overview" className="hover:text-[#EAECEF]">
              Embed Widget
            </Link>
            <a
              href="/api/actions/autopsy"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#EAECEF]"
            >
              Solana Blink
            </a>
            {payload?.receipts && payload.receipts.length > 0 && (
              <span className="font-mono text-[11px]">
                Receipt {payload.receipts[0].id} ({payload.receipts[0].sha256.slice(0, 12)}…)
              </span>
            )}
          </div>
          <CoinGeckoBadge />
        </div>
      </footer>

      {/* Visual Cohort Autopsy Drawer */}
      <AutopsyDrawer
        poolAddress={selectedPool?.poolAddress ?? null}
        mintAddress={selectedPool?.mintAddress ?? null}
        onClose={() => setSelectedPool(null)}
      />

      {/* Wallet PnL X-Ray Modal */}
      <WalletXRayModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
      />
    </div>
  );
}
