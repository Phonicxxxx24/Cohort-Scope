'use client';

import React, { useCallback, useState } from 'react';
import {
  AlertTriangle,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import type { WalletArchetype, WalletAutopsyResult } from '@/lib/analytics/walletAutopsy';
import type { NormalizedWalletPnl, NormalizedWalletTokenStat } from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';
import type { SolanaBalanceData } from '@/lib/solana/rpc';
import { formatTokenPrice, formatUsd, shortAddress } from '@/lib/format';

interface WalletApiResponse {
  ok: boolean;
  status: string;
  message: string | null;
  data: {
    address: string;
    solBalance: SolanaBalanceData | null;
    pnl: NormalizedWalletPnl | null;
    autopsy?: WalletAutopsyResult | null;
    summary: {
      realizedPnlUsd: number;
      unrealizedPnlUsd: number;
      netPnlUsd: number;
      totalTokens: number;
      winnersCount: number;
      losersCount: number;
      winRatePct: number;
      totalTradesCount: number;
      totalVolumeUsd: number;
    } | null;
  } | null;
  receipts: DataReceipt[];
}

function getArchetypeBadgeTone(archetype: WalletArchetype): string {
  switch (archetype) {
    case 'Smart Accumulator':
      return 'bg-[#0ECB81]/12 text-[#0ECB81] border-[#0ECB81]/30';
    case 'High-Frequency / Wash Churner':
    case 'Late Exit Liquidity':
      return 'bg-[#F6465D]/14 text-[#F6465D] border-[#F6465D]/35';
    case 'Mixed / Active Trader':
      return 'bg-[#F0B90B]/12 text-[#F0B90B] border-[#F0B90B]/30';
  }
}

interface SolanaInjectedProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: () => Promise<{ publicKey?: { toBase58: () => string; toString: () => string } }>;
}

interface WindowWithSolana extends Window {
  solana?: SolanaInjectedProvider;
  solflare?: SolanaInjectedProvider;
  phantom?: { solana?: SolanaInjectedProvider };
}

interface WalletXRayModalProps {
  open: boolean;
  onClose: () => void;
}

const WalletTokenRow = React.memo(function WalletTokenRow({
  stat,
}: {
  stat: NormalizedWalletTokenStat;
}) {
  return (
    <tr className="border-t border-[#1F2636] text-xs hover:bg-[#171C28]">
      <td className="px-3 py-2 font-medium text-[#EAECEF]">
        <div className="flex items-center gap-2">
          <span>{stat.symbol}</span>
          <span className="truncate font-mono text-[10px] text-[#848E9C]">
            {shortAddress(stat.address)}
          </span>
        </div>
      </td>
      <td
        className={`tabular-nums px-3 py-2 text-right font-mono ${
          stat.realizedPnlUsd >= 0 ? 'text-[#0ECB81]' : 'text-[#F6465D]'
        }`}
      >
        {stat.realizedPnlUsd >= 0 ? '+' : ''}
        {formatUsd(stat.realizedPnlUsd)}
      </td>
      <td className="tabular-nums px-3 py-2 text-right font-mono text-[#EAECEF]">
        {stat.unrealizedPnlUsd !== null ? formatUsd(stat.unrealizedPnlUsd) : '--'}
      </td>
      <td className="tabular-nums px-3 py-2 text-right font-mono text-[#848E9C]">
        {formatUsd(stat.totalBuyUsd)} / {formatUsd(stat.totalSellUsd)}
      </td>
      <td className="tabular-nums px-3 py-2 text-right font-mono text-[#848E9C]">
        {formatTokenPrice(stat.avgBuyPriceUsd)} → {formatTokenPrice(stat.avgSellPriceUsd)}
      </td>
      <td className="tabular-nums px-3 py-2 text-right font-mono text-[#848E9C]">
        {stat.totalBuyCount}B / {stat.totalSellCount}S
      </td>
    </tr>
  );
});

export function WalletXRayModal({ open, onClose }: WalletXRayModalProps) {
  const [addressInput, setAddressInput] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [walletError, setWalletError] = useState<string | null>(null);
  const [result, setResult] = useState<WalletApiResponse | null>(null);

  const inspectAddress = useCallback(async (targetAddress: string) => {
    const clean = targetAddress.trim();
    if (!clean) {
      setWalletError('Enter a Solana Base58 wallet address or connect Phantom/Solflare.');
      return;
    }

    setLoading(true);
    setWalletError(null);
    try {
      const res = await fetch(`/api/wallet/${encodeURIComponent(clean)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as WalletApiResponse;
      setResult(json);
      if (!json.ok && json.message) {
        setWalletError(`${json.status}: ${json.message}`);
      }
    } catch {
      setWalletError('Failed to reach /api/wallet endpoint.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleConnectWallet = async () => {
    setWalletError(null);
    const win = window as WindowWithSolana;
    const provider = win.phantom?.solana ?? win.solana ?? win.solflare;
    if (!provider || typeof provider.connect !== 'function') {
      setWalletError(
        'No Solana browser wallet detected. Paste any Base58 address below to inspect PnL.',
      );
      return;
    }

    try {
      const resp = await provider.connect();
      const pubkeyStr =
        resp.publicKey?.toBase58?.() ?? resp.publicKey?.toString?.() ?? '';
      if (!pubkeyStr) {
        setWalletError('Connected wallet did not return a public key.');
        return;
      }
      setAddressInput(pubkeyStr);
      await inspectAddress(pubkeyStr);
    } catch {
      setWalletError('Wallet connection was cancelled or rejected.');
    }
  };

  if (!open) return null;

  const summary = result?.data?.summary ?? null;
  const solBalance = result?.data?.solBalance ?? null;
  const tokenStats = result?.data?.pnl?.tokenStats ?? [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Wallet PnL X-Ray"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="box-panel flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded">
        {/* Header */}
        <div className="glass-header-obsidian flex h-12 shrink-0 items-center justify-between px-4">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-[#0ECB81]" />
            <h2 className="text-sm font-semibold text-[#EAECEF]">
              Wallet PnL X-Ray
            </h2>
            <span className="font-mono text-[10px] text-[#848E9C]">
              CoinGecko Onchain PnL + Solana RPC
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Wallet PnL X-Ray"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#1F2636] bg-[#090C10] text-[#848E9C] hover:text-[#EAECEF]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {/* Input + Connect Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void inspectAddress(addressInput);
            }}
            className="flex flex-col gap-2 sm:flex-row"
          >
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#848E9C]" />
              <input
                type="text"
                value={addressInput}
                onChange={(e) => setAddressInput(e.target.value)}
                placeholder="Paste Solana Base58 wallet address…"
                aria-label="Solana wallet address"
                className="h-9 w-full rounded border border-[#1F2636] bg-[#11151E] pr-3 pl-9 font-mono text-xs text-[#EAECEF] placeholder-[#848E9C] focus:border-[#0ECB81] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-mint-shiny h-9 rounded px-4 text-xs font-semibold disabled:opacity-60"
            >
              {loading ? 'Scanning…' : 'Analyze Wallet'}
            </button>

            <button
              type="button"
              onClick={() => void handleConnectWallet()}
              className="btn-black-shiny h-9 rounded px-3 text-xs font-medium"
            >
              Connect Phantom / Solflare
            </button>
          </form>

          {walletError && (
            <div className="box-panel flex items-center justify-between gap-2 rounded border-[#F0B90B]/40 p-3 text-xs">
              <div className="flex items-center gap-2 text-[#EAECEF]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[#F0B90B]" />
                <span>{walletError}</span>
              </div>
              {addressInput.trim() && (
                <button
                  type="button"
                  onClick={() => void inspectAddress(addressInput)}
                  className="rounded border border-[#1F2636] bg-[#171C28] px-2.5 py-1 font-mono text-[11px]"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Summary KPI Grid */}
          {(summary || solBalance) && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="box-panel rounded p-3">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Realized PnL
                </div>
                <div
                  className={`tabular-nums mt-1 font-mono text-base font-semibold ${
                    (summary?.realizedPnlUsd ?? 0) >= 0
                      ? 'text-[#0ECB81]'
                      : 'text-[#F6465D]'
                  }`}
                >
                  {summary ? formatUsd(summary.realizedPnlUsd) : '--'}
                </div>
              </div>

              <div className="box-panel rounded p-3">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Unrealized PnL
                </div>
                <div className="tabular-nums mt-1 font-mono text-base font-semibold text-[#EAECEF]">
                  {summary ? formatUsd(summary.unrealizedPnlUsd) : '--'}
                </div>
              </div>

              <div className="box-panel rounded p-3">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Win Rate / Tokens
                </div>
                <div className="tabular-nums mt-1 font-mono text-base font-semibold text-[#EAECEF]">
                  {summary ? `${summary.winRatePct}%` : '--'}{' '}
                  <span className="text-xs text-[#848E9C]">
                    ({summary?.totalTokens ?? 0})
                  </span>
                </div>
              </div>

              <div className="box-panel rounded p-3">
                <div className="text-[10px] text-[#848E9C] uppercase">
                  Live SOL Balance
                </div>
                <div className="tabular-nums mt-1 font-mono text-base font-semibold text-[#0ECB81]">
                  {solBalance ? `${solBalance.sol.toFixed(3)} SOL` : '--'}
                </div>
              </div>
            </div>
          )}

          {/* Forensic Wallet Autopsy Archetype & Evidence */}
          {result?.data?.autopsy && (
            <div className="box-panel rounded p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold tracking-wide text-[#EAECEF] uppercase">
                    Forensic Archetype
                  </span>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${getArchetypeBadgeTone(
                      result.data.autopsy.archetype,
                    )}`}
                  >
                    {result.data.autopsy.archetype}
                  </span>
                </div>
                <span className="tabular-nums font-mono text-[11px] text-[#848E9C]">
                  {result.data.autopsy.recentTradesCount} recent trades ·{' '}
                  <span
                    className={
                      result.data.autopsy.anomalousTradeCount > 0
                        ? 'text-[#F6465D]'
                        : 'text-[#0ECB81]'
                    }
                  >
                    {result.data.autopsy.anomalousTradeCount} anomalous (
                    {result.data.autopsy.anomalousSharePct}%)
                  </span>
                </span>
              </div>
              {result.data.autopsy.evidenceBullets.length > 0 && (
                <ul className="mt-2.5 space-y-1 font-mono text-[11px] text-[#848E9C]">
                  {result.data.autopsy.evidenceBullets.map((bullet, idx) => (
                    <li key={idx} className="leading-relaxed">
                      • {bullet}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* Token PnL Table */}
          {tokenStats.length > 0 && (
            <div className="box-panel overflow-x-auto rounded">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[#1F2636] bg-[#11151E] font-mono text-[10px] tracking-wider text-[#848E9C] uppercase">
                    <th className="px-3 py-2">Token</th>
                    <th className="px-3 py-2 text-right">Realized PnL</th>
                    <th className="px-3 py-2 text-right">Unrealized</th>
                    <th className="px-3 py-2 text-right">Buy / Sell Vol</th>
                    <th className="px-3 py-2 text-right">Avg Entry → Exit</th>
                    <th className="px-3 py-2 text-right">Txns</th>
                  </tr>
                </thead>
                <tbody>
                  {tokenStats.slice(0, 40).map((stat) => (
                    <WalletTokenRow key={stat.address} stat={stat} />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {result?.receipts && result.receipts.length > 0 && (
            <div className="font-mono text-[11px] text-[#848E9C]">
              DataReceipt: <span className="text-[#EAECEF]">{result.receipts[0].id}</span> ·
              SHA-256 {result.receipts[0].sha256.slice(0, 16)}…
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
