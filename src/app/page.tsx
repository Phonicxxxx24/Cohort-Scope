import React from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Code2,
  Layers,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { CoinGeckoBadge } from '@/components/CoinGeckoBadge';
import { CohortScopeLogo } from '@/components/CohortScopeLogo';
import { HeroLiveStrip } from '@/components/HeroLiveStrip';

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#080A0F] text-[#EAECEF]">
      {/* Minimal Sticky Header (56px, shiny black obsidian glass without backdrop blur) */}
      <header className="glass-header-obsidian sticky top-0 z-30 h-14">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="shrink-0 focus:outline-none">
            <CohortScopeLogo size="md" showTag />
          </Link>

          <nav
            aria-label="Primary sections"
            className="hidden items-center gap-6 text-xs font-medium text-[#848E9C] md:flex"
          >
            <a
              href="#autopsy-engine"
              className="transition-colors hover:text-[#EAECEF]"
            >
              Autopsy Engine
            </a>
            <a
              href="#market-terminal"
              className="transition-colors hover:text-[#EAECEF]"
            >
              Market Terminal
            </a>
            <a
              href="#embeds-blink"
              className="transition-colors hover:text-[#EAECEF]"
            >
              Embeds &amp; Blink
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="hidden sm:block">
              <CoinGeckoBadge compact />
            </div>
            <Link
              href="/terminal"
              prefetch={false}
              className="btn-mint-shiny inline-flex items-center gap-1.5 rounded-xl px-4 py-1.5 text-xs font-semibold"
            >
              Open Terminal
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero Section with GPU-composited ambient gradient */}
        <section className="relative overflow-hidden border-b border-[#1F2636]">
          <div
            aria-hidden="true"
            className="gpu-mesh-drift pointer-events-none absolute inset-0"
          />

          <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <div className="max-w-3xl space-y-6">
              <div className="box-panel-highlight inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-[11px] font-medium tracking-wider text-[#EAECEF] uppercase">
                <span className="inline-block h-2 w-2 rounded-full bg-[#0ECB81]" />
                SUPERTEAM EARN × COINGECKO · SOLANA ANALYTICS
              </div>

              <h1 className="text-3xl leading-[1.12] font-semibold tracking-tight text-[#EAECEF] sm:text-5xl">
                See Who’s Winning, and Who’s Exit Liquidity, on Solana.
              </h1>

              <p className="max-w-2xl text-sm leading-relaxed text-[#848E9C] sm:text-base">
                CohortScope fuses CoinGecko Analyst megafilter sweeps, pool trade
                flows, liquidity events, and live Solana Mainnet RPC authority
                checks to turn raw DEX noise into deterministic launch cohort
                autopsies, verifiable SHA-256 receipts, and publish-ready
                research.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/terminal"
                  prefetch={false}
                  className="btn-mint-shiny inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold"
                >
                  Launch Boxy Terminal
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/terminal?autopsy=top"
                  prefetch={false}
                  className="btn-black-shiny inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-medium"
                >
                  <Activity className="h-4 w-4 text-[#0ECB81]" />
                  Inspect Top Autopsy
                </Link>
              </div>
            </div>

            {/* Live Hero Telemetry Strip (4 crisp 1px-bordered live cards) */}
            <div className="mt-10">
              <HeroLiveStrip />
            </div>
          </div>
        </section>

        {/* 3-Column Feature Bento */}
        <section
          id="autopsy-engine"
          className="border-b border-[#1F2636] bg-[#080A0F] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono text-[11px] font-medium tracking-wider text-[#0ECB81] uppercase">
                  CORE ARCHITECTURE
                </p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#EAECEF] sm:text-2xl">
                  From Long-Tail Pool Noise to Verifiable Cohort Intelligence
                </h2>
              </div>
              <p className="max-w-2xl text-xs leading-relaxed text-[#848E9C]">
                Every score is computed deterministically in TypeScript from
                CoinGecko Pro/Analyst responses and Solana Mainnet RPC, with zero
                LLM guesswork and zero fabricated numbers.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
              {/* Feature 1: CoinGlass-Style Launch Scanner */}
              <article
                id="market-terminal"
                className="box-panel-interactive flex flex-col justify-between rounded p-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#1F2636] bg-[#090C10] text-[#0ECB81]">
                      <BarChart3 className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-[10px] tracking-wider text-[#848E9C] uppercase">
                      01 · TERMINAL
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[#EAECEF]">
                      CoinGlass-Style Launch Scanner
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#848E9C]">
                      Parallel megafilter sweeps across fresh{' '}
                      <span className="font-mono text-[#EAECEF]">0–24h</span>,
                      mid{' '}
                      <span className="font-mono text-[#EAECEF]">1–7d</span>,
                      survivor{' '}
                      <span className="font-mono text-[#EAECEF]">7–30d</span>,
                      and tokenized{' '}
                      <span className="font-mono text-[#EAECEF]">RWA</span>{' '}
                      pools on Raydium, Meteora, Orca, and PumpSwap.
                    </p>
                  </div>

                  <div className="rounded border border-[#1F2636] bg-[#090C10] p-3 font-mono text-[11px] text-[#848E9C]">
                    <div className="flex items-center justify-between">
                      <span>4 Mini-Metric Cards</span>
                      <span className="text-[#0ECB81]">SVG Sparklines</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between border-t border-[#1F2636] pt-1.5">
                      <span>4 Ranked Leader Boxes</span>
                      <span className="text-[#EAECEF]">1h · 6h · 24h</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#1F2636] flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] text-[#848E9C]">
                    GET /api/terminal
                  </span>
                  <Link
                    href="/terminal"
                    prefetch={false}
                    className="inline-flex items-center gap-1 font-medium text-[#0ECB81] hover:underline"
                  >
                    Open Scanner
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </article>

              {/* Feature 2: 4-Cohort Trade & Liquidity Autopsy */}
              <article className="box-panel-interactive flex flex-col justify-between rounded p-5">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#1F2636] bg-[#090C10] text-[#F0B90B]">
                      <Layers className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-[10px] tracking-wider text-[#848E9C] uppercase">
                      02 · FORENSICS
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[#EAECEF]">
                      4-Cohort Trade &amp; Liquidity Autopsy
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#848E9C]">
                      Every trade and LP event is conserved and segmented into{' '}
                      <span className="text-[#0ECB81]">Early Accumulators</span>
                      , <span className="text-[#EAECEF]">Net LP Flow</span>,{' '}
                      <span className="text-[#F0B90B]">Wash Churn</span>, and{' '}
                      <span className="text-[#F6465D]">
                        Late Exit Liquidity
                      </span>
                      , paired with a 60fps OHLCV canvas and live RPC Mint/Freeze
                      checks.
                    </p>
                  </div>

                  <div className="grid grid-cols-4 gap-1 rounded border border-[#1F2636] bg-[#090C10] p-2.5">
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-sm bg-[#0ECB81]" />
                      <span className="block font-mono text-[10px] text-[#848E9C]">
                        Early
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-sm bg-[#3B82F6]" />
                      <span className="block font-mono text-[10px] text-[#848E9C]">
                        LP
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-sm bg-[#F0B90B]" />
                      <span className="block font-mono text-[10px] text-[#848E9C]">
                        Wash
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 w-full rounded-sm bg-[#F6465D]" />
                      <span className="block font-mono text-[10px] text-[#848E9C]">
                        Exit
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#1F2636] flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] text-[#848E9C]">
                    GET /api/autopsy/[pool]
                  </span>
                  <Link
                    href="/terminal?autopsy=top"
                    prefetch={false}
                    className="inline-flex items-center gap-1 font-medium text-[#EAECEF] hover:text-[#0ECB81]"
                  >
                    Inspect Autopsy
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </article>

              {/* Feature 3: X Thread Generator, Live Embeds & Solana Blink */}
              <article
                id="embeds-blink"
                className="box-panel-interactive flex flex-col justify-between rounded p-5"
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="inline-flex h-8 w-8 items-center justify-center rounded border border-[#1F2636] bg-[#090C10] text-[#0ECB81]">
                      <Zap className="h-4 w-4" />
                    </div>
                    <span className="font-mono text-[10px] tracking-wider text-[#848E9C] uppercase">
                      03 · PUBLISHING
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-semibold text-[#EAECEF]">
                      X Thread Generator, Live{' '}
                      <code className="font-mono text-xs text-[#0ECB81]">
                        &lt;iframe&gt;
                      </code>{' '}
                      Embeds &amp; Solana Blink
                    </h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#848E9C]">
                      Export a 4-post X thread or Markdown brief stamped with
                      its SHA-256{' '}
                      <span className="font-mono text-[#EAECEF]">
                        DataReceipt
                      </span>
                      , drop live frameless{' '}
                      <span className="font-mono text-[#EAECEF]">
                        /embed/*
                      </span>{' '}
                      cards into research, or stamp receipts onchain via Solana
                      Memo Blink.
                    </p>
                  </div>

                  <div className="rounded border border-[#1F2636] bg-[#090C10] p-3 font-mono text-[11px] text-[#848E9C]">
                    <div className="flex items-center gap-1.5 text-[#EAECEF]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#0ECB81]" />
                      <span>COHORTSCOPE|&lt;pool&gt;|RECEIPT:&lt;sha256_16&gt;</span>
                    </div>
                    <p className="mt-1 text-[10px] text-[#848E9C]">
                      Solana Actions v2.1.3 · MemoSq4gqABAXKb96...
                    </p>
                  </div>
                </div>

                <div className="mt-5 pt-3 border-t border-[#1F2636] flex items-center justify-between text-xs">
                  <Link
                    href="/embed/overview"
                    prefetch={false}
                    className="inline-flex items-center gap-1 font-mono text-[11px] text-[#848E9C] hover:text-[#EAECEF]"
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    /embed/overview
                  </Link>
                  <a
                    href="/api/actions/autopsy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-[#0ECB81] hover:underline"
                  >
                    Blink JSON
                    <ArrowRight className="h-3 w-3" />
                  </a>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* Transparent Formula Strip */}
        <section
          id="methodology"
          className="border-b border-[#1F2636] bg-[#090C10] py-14 sm:py-16"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mb-8 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
              <div>
                <p className="font-mono text-[11px] font-medium tracking-wider text-[#848E9C] uppercase">
                  TRANSPARENT METHODOLOGY
                </p>
                <h2 className="mt-1 text-xl font-semibold tracking-tight text-[#EAECEF] sm:text-2xl">
                  Deterministic Equations, Auditable End to End
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#0ECB81]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Zero LLM Math · SHA-256 DataReceipts
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Formula 1: Wash Ratio */}
              <div className="box-panel flex flex-col justify-between rounded p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#EAECEF]">
                      Wash-Volume Ratio
                    </span>
                    <span className="rounded border border-[#1F2636] bg-[#090C10] px-2 py-0.5 font-mono text-[10px] text-[#F0B90B]">
                      CHURN DETECTOR
                    </span>
                  </div>
                  <div className="rounded border border-[#1F2636] bg-[#080A0F] p-3 font-mono text-xs text-[#EAECEF]">
                    WashRatio = Volume_24h_USD / Reserve_USD
                  </div>
                  <p className="text-xs leading-relaxed text-[#848E9C]">
                    Measures how aggressively volume recycles against shallow
                    pool depth. Matched wallet buy/sell legs are isolated as{' '}
                    <span className="font-mono text-[#EAECEF]">
                      2 × min(buy, sell)
                    </span>
                    .
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#1F2636] pt-3 font-mono text-[11px]">
                  <span className="rounded bg-[#0ECB81]/10 px-2 py-0.5 text-[#0ECB81]">
                    &lt;3x Organic
                  </span>
                  <span className="rounded bg-[#F0B90B]/10 px-2 py-0.5 text-[#F0B90B]">
                    3–12x Elevated
                  </span>
                  <span className="rounded bg-[#F6465D]/10 px-2 py-0.5 text-[#F6465D]">
                    &gt;12x Wash-Suspect
                  </span>
                </div>
              </div>

              {/* Formula 2: Extraction Index */}
              <div className="box-panel flex flex-col justify-between rounded p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#EAECEF]">
                      Extraction Index (0–100)
                    </span>
                    <span className="rounded border border-[#1F2636] bg-[#090C10] px-2 py-0.5 font-mono text-[10px] text-[#F6465D]">
                      COMPOSITE RISK
                    </span>
                  </div>
                  <div className="rounded border border-[#1F2636] bg-[#080A0F] p-3 font-mono text-xs text-[#EAECEF]">
                    EI = Sell(30) + Top10(25) + Wash(25) + Drain(20) + Auth
                  </div>
                  <p className="text-xs leading-relaxed text-[#848E9C]">
                    Combines sell-side share, top-10 holder concentration, wash
                    ratio penalty, net LP drain %, and live Solana RPC Mint /
                    Freeze authority flags (+6 pts each when active).
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[#1F2636] pt-3 font-mono text-[11px]">
                  <span className="rounded bg-[#0ECB81]/10 px-2 py-0.5 text-[#0ECB81]">
                    0–35 Organic
                  </span>
                  <span className="rounded bg-[#F0B90B]/10 px-2 py-0.5 text-[#F0B90B]">
                    36–65 Mixed
                  </span>
                  <span className="rounded bg-[#F6465D]/10 px-2 py-0.5 text-[#F6465D]">
                    66–100 High Extraction
                  </span>
                </div>
              </div>

              {/* Formula 3: Smart vs. Fresh Flow */}
              <div className="box-panel flex flex-col justify-between rounded p-5">
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-[#EAECEF]">
                      Smart vs. Fresh Flow
                    </span>
                    <span className="rounded border border-[#1F2636] bg-[#090C10] px-2 py-0.5 font-mono text-[10px] text-[#0ECB81]">
                      FLOW BALANCE
                    </span>
                  </div>
                  <div className="rounded border border-[#1F2636] bg-[#080A0F] p-3 font-mono text-xs text-[#EAECEF]">
                    Ratio = (EarlyAccum + LP_Add) / (LateExit + LP_Remove)
                  </div>
                  <p className="text-xs leading-relaxed text-[#848E9C]">
                    Contrasts early-window net accumulation plus liquidity
                    additions against late exit absorption and LP removals,
                    conserving 100% of observed trade and LP volume.
                  </p>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-[#1F2636] pt-3 font-mono text-[11px] text-[#848E9C]">
                  <span className="inline-flex items-center gap-1 text-[#0ECB81]">
                    <Sparkles className="h-3 w-3" />
                    &gt;1.0x Smart Skew
                  </span>
                  <span className="text-[#F6465D]">&lt;1.0x Exit Skew</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#080A0F] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="flex flex-wrap items-center gap-4">
            <CohortScopeLogo size="sm" />
            <span className="text-xs text-[#848E9C]">
              Solana Launch Cohort Autopsy &amp; Market-Mechanics Terminal
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#848E9C]">
            <Link
              href="/terminal"
              prefetch={false}
              className="transition-colors hover:text-[#EAECEF]"
            >
              Market Terminal
            </Link>
            <Link
              href="/embed/overview"
              prefetch={false}
              className="transition-colors hover:text-[#EAECEF]"
            >
              Embed Overview
            </Link>
            <a
              href="/api/actions/autopsy"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-[#EAECEF]"
            >
              Solana Blink
            </a>
            <a
              href="/actions.json"
              target="_blank"
              rel="noopener noreferrer"
              className="transition-colors hover:text-[#EAECEF]"
            >
              actions.json
            </a>
            <CoinGeckoBadge />
          </div>
        </div>
      </footer>
    </div>
  );
}
