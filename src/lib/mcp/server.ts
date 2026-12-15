import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { formatCompactUsd } from '@/lib/analytics/cohortAutopsy';
import {
  buildWalletAutopsy,
  type WalletAutopsyResult,
} from '@/lib/analytics/walletAutopsy';
import { type AutopsyTimeframe, getPoolAutopsyPayload } from '@/lib/api/autopsyService';
import {
  dedupeReceipts,
  resolveOverallCoinGeckoFailure,
  unwrapSettled,
} from '@/lib/api/responses';
import {
  getTerminalPayload,
  type TerminalCohortFilter,
  type TerminalPayload,
} from '@/lib/api/terminalService';
import {
  fetchWalletPnl,
  fetchWalletTrades,
  resolveSolanaPoolForTarget,
} from '@/lib/coingecko/client';
import { getReceiptById } from '@/lib/receipts';
import {
  detectSolanaTargetType,
  fetchWalletSolBalance,
  isValidSolanaAddress,
} from '@/lib/solana/rpc';

export interface McpToolDescriptor {
  name: string;
  description: string;
  inputs: Record<string, string>;
}

export const COHORTSCOPE_MCP_MANIFEST = {
  name: 'CohortScope Solana Autopsy MCP',
  version: '1.0.0',
  endpoint: '/api/mcp',
  transport: 'streamable-http' as const,
  stateless: true,
  attribution: 'Powered by CoinGecko API',
  attributionUrl: 'https://www.coingecko.com/en/api',
  tools: [
    {
      name: 'autopsy_solana_target',
      description:
        'Auto-detects whether a Solana target is a wallet, token mint, pool address, or ticker and runs the deterministic Token or Wallet Forensic Autopsy.',
      inputs: {
        target: 'Solana wallet address, token mint, pool address, or ticker symbol',
        timeframe: "Optional OHLCV candle timeframe: 'hour' | 'day' (default 'hour')",
      },
    },
    {
      name: 'autopsy_token',
      description:
        'Resolves any Solana token mint, pool address, or ticker to its deepest Solana pool and returns the 4-cohort flow autopsy, Extraction Index, Wash Ratio, Solana RPC Mint/Freeze check, 4-post X thread, and SHA-256 DataReceipts.',
      inputs: {
        query: 'Solana token mint, pool address, or ticker/name',
        timeframe: "Optional OHLCV timeframe: 'hour' | 'day' (default 'hour')",
      },
    },
    {
      name: 'autopsy_wallet',
      description:
        'Runs a forensic Wallet PnL, recent swap behavior, anomalous trade flag, and live SOL balance autopsy classifying the wallet archetype.',
      inputs: {
        walletAddress: 'Base58 Solana wallet public key',
      },
    },
    {
      name: 'scan_solana_launches',
      description:
        'Scans Solana launch cohorts (0-24h, 1-7d, 7-30d) and RWA pools to return ranked Organic Survivors, Wash/Drain Traps, Narrative Rotation, and summary metrics.',
      inputs: {
        cohort: "Optional: 'all' | 'fresh' | 'mid' | 'survivors'",
        dex: 'Optional DEX filter (e.g. raydium, meteora, orca, pumpswap)',
        organicOnly: 'Optional boolean to return only Organic-rated pools',
      },
    },
    {
      name: 'get_daily_digest',
      description:
        'Returns the deterministic Solana Market Mechanics Daily Brief in json, markdown, or telegram format.',
      inputs: {
        format: "Optional: 'json' | 'markdown' | 'telegram' (default 'json')",
      },
    },
    {
      name: 'verify_data_receipt',
      description:
        'Verifies a CohortScope SHA-256 DataReceipt by ID, returning its canonical sorted JSON payload and cryptographic hash.',
      inputs: {
        receiptId: 'DataReceipt identifier (e.g. rcpt_0123456789abcdef)',
      },
    },
  ] satisfies McpToolDescriptor[],
  examplePrompts: [
    'Autopsy BONK on Solana and check whether recent flow is organic accumulation or wash churn.',
    'Check wallet 7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU and classify its trading archetype.',
    'Scan fresh 0-24h Solana launches on Raydium and list the top organic survivors vs. wash traps.',
    'Generate today’s Solana Market Mechanics digest in Telegram format with DataReceipt hashes.',
  ],
};

function toolJson(payload: unknown, isError = false) {
  return {
    isError,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

export async function runWalletAutopsyForMcp(
  walletAddress: string,
): Promise<
  | { ok: true; data: WalletAutopsyResult }
  | { ok: false; status: string; message: string }
> {
  const clean = walletAddress.trim();
  if (!isValidSolanaAddress(clean)) {
    return {
      ok: false,
      status: 'INVALID_ADDRESS',
      message: 'Invalid Solana Base58 wallet address.',
    };
  }

  const [pnlSettled, tradesSettled, balanceSettled] = await Promise.allSettled([
    fetchWalletPnl(clean),
    fetchWalletTrades(clean),
    fetchWalletSolBalance(clean),
  ]);

  const pnlOutcome = unwrapSettled(pnlSettled);
  const tradesOutcome = unwrapSettled(tradesSettled);
  const solBalance =
    balanceSettled.status === 'fulfilled' && balanceSettled.value.ok
      ? balanceSettled.value.data
      : null;

  if (!pnlOutcome.data) {
    const failure = resolveOverallCoinGeckoFailure([
      pnlOutcome.error,
      tradesOutcome.error,
    ]);
    return {
      ok: false,
      status: failure.status,
      message: failure.message,
    };
  }

  const receipts = dedupeReceipts([pnlOutcome.receipt, tradesOutcome.receipt]);
  const autopsy = buildWalletAutopsy(
    clean,
    pnlOutcome.data,
    tradesOutcome.data ?? [],
    solBalance,
    receipts,
  );

  return { ok: true, data: autopsy };
}

export async function runTokenAutopsyForMcp(
  query: string,
  timeframe: AutopsyTimeframe = 'hour',
) {
  const resolved = await resolveSolanaPoolForTarget(query);
  if (!resolved.ok) {
    return {
      ok: false as const,
      status: resolved.code,
      message: resolved.message,
    };
  }

  const autopsy = await getPoolAutopsyPayload({
    poolAddress: resolved.data.poolAddress,
    mintAddress: resolved.data.mintAddress,
    timeframe,
  });

  if (!autopsy.ok || !autopsy.data) {
    return {
      ok: false as const,
      status: autopsy.status,
      message: autopsy.message ?? 'Pool autopsy unavailable.',
    };
  }

  return {
    ok: true as const,
    data: {
      resolvedPoolAddress: resolved.data.poolAddress,
      resolvedMintAddress: resolved.data.mintAddress,
      ...autopsy.data,
      receipts: dedupeReceipts([resolved.receipt, ...autopsy.receipts]),
      attribution: 'Powered by CoinGecko API',
    },
  };
}

function formatDigestText(
  payload: TerminalPayload,
  format: 'markdown' | 'telegram',
): string {
  const summaries = payload.data.summaries;
  if (!summaries) {
    return 'CohortScope Daily Digest unavailable: missing upstream metrics.';
  }

  const organic = summaries.leaders.organicSurvivors['24h'].slice(0, 5);
  const traps = summaries.leaders.washDrainTraps['24h'].slice(0, 5);
  const narratives = summaries.leaders.narrativeRotation.slice(0, 5);
  const receipt = payload.receipts[0] ?? null;

  if (format === 'telegram') {
    const lines = [
      'CohortScope Solana Market Mechanics Digest',
      `Tracked Pools: ${summaries.counts.totalPools} | 7d Survival: ${summaries.metrics.survival7dPct}%`,
      `Avg Extraction Index: ${summaries.metrics.avgExtractionIndex}/100 (${summaries.metrics.avgExtractionBand}) | 24h Drain: ${formatCompactUsd(summaries.metrics.drain24hUsd)}`,
      `SOL: ${summaries.leaders.marketPulse.solPriceUsd ? `$${summaries.leaders.marketPulse.solPriceUsd.toFixed(2)}` : '--'} | Epoch: ${summaries.leaders.marketPulse.mainnetEpoch ?? '--'}`,
      '',
      'Top Organic Survivors (24h):',
      ...organic.map(
        (r, i) =>
          `${i + 1}. ${r.baseTokenSymbol}/${r.quoteTokenSymbol} (${r.dexName}): EI ${r.extractionIndex.score}/100, Wash ${r.washRatio.ratio}x, 24h ${r.priceChange24hPct >= 0 ? '+' : ''}${r.priceChange24hPct.toFixed(1)}%`,
      ),
      '',
      'Top Wash / Drain Traps (24h):',
      ...traps.map(
        (r, i) =>
          `${i + 1}. ${r.baseTokenSymbol}/${r.quoteTokenSymbol}: EI ${r.extractionIndex.score}/100, Wash ${r.washRatio.ratio}x`,
      ),
      '',
      'Narrative Rotation:',
      ...narratives.map(
        (n, i) =>
          `${i + 1}. ${n.name}: ${n.rotationDeltaPct >= 0 ? '+' : ''}${n.rotationDeltaPct.toFixed(1)}% (${formatCompactUsd(n.volume24hUsd)})`,
      ),
      '',
      receipt ? `Receipt ${receipt.id} (${receipt.sha256.slice(0, 16)}...)` : '',
      'Powered by CoinGecko API (https://www.coingecko.com/en/api)',
    ].filter(Boolean);
    return lines.join('\n');
  }

  return [
    '# CohortScope Solana Market Mechanics Daily Digest',
    '',
    `- **Tracked Pools:** ${summaries.counts.totalPools}`,
    `- **7d Liquidity Survival:** ${summaries.metrics.survival7dPct}%`,
    `- **24h Liquidity Drain:** ${formatCompactUsd(summaries.metrics.drain24hUsd)} (${summaries.metrics.drain24hPct}%)`,
    `- **Avg Extraction Index:** ${summaries.metrics.avgExtractionIndex}/100 (${summaries.metrics.avgExtractionBand})`,
    `- **Smart vs. Fresh Flow:** ${summaries.metrics.smartVsFreshRatio}x`,
    `- **SOL Spot / Epoch:** ${summaries.leaders.marketPulse.solPriceUsd ? `$${summaries.leaders.marketPulse.solPriceUsd.toFixed(2)}` : '--'} / ${summaries.leaders.marketPulse.mainnetEpoch ?? '--'}`,
    '',
    '## Top Organic Survivors (24h)',
    ...organic.map(
      (r, i) =>
        `${i + 1}. **${r.baseTokenSymbol}/${r.quoteTokenSymbol}** (${r.dexName}): EI **${r.extractionIndex.score}/100**, Wash **${r.washRatio.ratio}x**, 24h **${r.priceChange24hPct >= 0 ? '+' : ''}${r.priceChange24hPct.toFixed(1)}%**`,
    ),
    '',
    '## Top Wash / Drain Traps (24h)',
    ...traps.map(
      (r, i) =>
        `${i + 1}. **${r.baseTokenSymbol}/${r.quoteTokenSymbol}** (${r.dexName}): EI **${r.extractionIndex.score}/100**, Wash **${r.washRatio.ratio}x**`,
    ),
    '',
    '## Narrative Rotation',
    ...narratives.map(
      (n, i) =>
        `${i + 1}. **${n.name}**: ${n.rotationDeltaPct >= 0 ? '+' : ''}${n.rotationDeltaPct.toFixed(1)}% (24h Vol ${formatCompactUsd(n.volume24hUsd)})`,
    ),
    '',
    receipt
      ? `- **DataReceipt:** \`${receipt.id}\` · \`${receipt.sha256}\``
      : '- Verified via CoinGecko Analyst API & Solana Mainnet RPC',
    '',
    '_Powered by [CoinGecko API](https://www.coingecko.com/en/api)_',
  ].join('\n');
}

/**
 * Creates a stateless McpServer instance registered with all 6 CohortScope research tools.
 */
export function createCohortScopeMcpServer(): McpServer {
  const server = new McpServer({
    name: 'cohortscope-solana-autopsy',
    version: '1.0.0',
  });

  server.registerTool(
    'autopsy_solana_target',
    {
      description:
        'Auto-detects whether a Solana target is a wallet, token mint, pool address, or ticker and runs a deterministic Token or Wallet Forensic Autopsy.',
      inputSchema: {
        target: z.string().min(1),
        timeframe: z.enum(['hour', 'day']).optional(),
      },
    },
    async ({ target, timeframe }) => {
      const targetType = await detectSolanaTargetType(target);
      if (targetType === 'wallet') {
        const walletRes = await runWalletAutopsyForMcp(target);
        if (!walletRes.ok) {
          return toolJson(
            {
              ok: false,
              targetType,
              status: walletRes.status,
              message: walletRes.message,
              attribution: 'Powered by CoinGecko API',
            },
            true,
          );
        }
        return toolJson({
          ok: true,
          targetType,
          ...walletRes.data,
        });
      }

      const tokenRes = await runTokenAutopsyForMcp(target, timeframe ?? 'hour');
      if (!tokenRes.ok) {
        return toolJson(
          {
            ok: false,
            targetType,
            status: tokenRes.status,
            message: tokenRes.message,
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }

      return toolJson({
        ok: true,
        targetType,
        ...tokenRes.data,
      });
    },
  );

  server.registerTool(
    'autopsy_token',
    {
      description:
        'Resolves any Solana token mint, pool address, or ticker to its primary pool and returns the 4-cohort autopsy, Extraction Index, Wash Ratio, Mint/Freeze check, X thread, and DataReceipts.',
      inputSchema: {
        query: z.string().min(1),
        timeframe: z.enum(['hour', 'day']).optional(),
      },
    },
    async ({ query, timeframe }) => {
      const res = await runTokenAutopsyForMcp(query, timeframe ?? 'hour');
      if (!res.ok) {
        return toolJson(
          {
            ok: false,
            status: res.status,
            message: res.message,
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }
      return toolJson({ ok: true, ...res.data });
    },
  );

  server.registerTool(
    'autopsy_wallet',
    {
      description:
        'Runs a forensic Wallet PnL, recent trades, anomalous trade flag, and live SOL balance autopsy for a Solana wallet address.',
      inputSchema: {
        walletAddress: z.string().min(1),
      },
    },
    async ({ walletAddress }) => {
      const res = await runWalletAutopsyForMcp(walletAddress);
      if (!res.ok) {
        return toolJson(
          {
            ok: false,
            status: res.status,
            message: res.message,
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }
      return toolJson({ ok: true, ...res.data });
    },
  );

  server.registerTool(
    'scan_solana_launches',
    {
      description:
        'Scans Solana launch cohorts and returns ranked organic survivors, wash traps, summary metrics, and DataReceipts.',
      inputSchema: {
        cohort: z.enum(['all', 'fresh', 'mid', 'survivors']).optional(),
        dex: z.string().optional(),
        organicOnly: z.boolean().optional(),
      },
    },
    async ({ cohort, dex, organicOnly }) => {
      const terminal = await getTerminalPayload({
        cohort: (cohort ?? 'all') as TerminalCohortFilter,
        dex,
        organicOnly,
      });

      if (!terminal.ok || !terminal.data.summaries) {
        return toolJson(
          {
            ok: false,
            status: terminal.status,
            message: terminal.message ?? 'Solana launch scan unavailable.',
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }

      return toolJson({
        ok: true,
        status: terminal.status,
        filters: terminal.filters,
        metrics: terminal.data.summaries.metrics,
        marketPulse: terminal.data.summaries.leaders.marketPulse,
        organicSurvivors: terminal.data.summaries.leaders.organicSurvivors['24h'],
        washDrainTraps: terminal.data.summaries.leaders.washDrainTraps['24h'],
        narrativeRotation: terminal.data.summaries.leaders.narrativeRotation,
        pools: terminal.data.rows.slice(0, 25),
        totalRowsCount: terminal.data.totalRowsCount,
        filteredRowsCount: terminal.data.filteredRowsCount,
        receipts: terminal.receipts,
        attribution: 'Powered by CoinGecko API',
      });
    },
  );

  server.registerTool(
    'get_daily_digest',
    {
      description:
        'Returns today’s synthesized Solana Market Mechanics Brief in json, markdown, or telegram format.',
      inputSchema: {
        format: z.enum(['json', 'markdown', 'telegram']).optional(),
      },
    },
    async ({ format }) => {
      const selectedFormat = format ?? 'json';
      const terminal = await getTerminalPayload({ cohort: 'all' });

      if (!terminal.ok || !terminal.data.summaries) {
        return toolJson(
          {
            ok: false,
            status: terminal.status,
            message: terminal.message ?? 'Daily digest unavailable.',
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }

      if (selectedFormat === 'markdown' || selectedFormat === 'telegram') {
        const text = formatDigestText(terminal, selectedFormat);
        return {
          isError: false,
          content: [
            {
              type: 'text' as const,
              text,
            },
          ],
        };
      }

      return toolJson({
        ok: true,
        format: 'json',
        generatedAtUtc: new Date().toISOString(),
        metrics: terminal.data.summaries.metrics,
        marketPulse: terminal.data.summaries.leaders.marketPulse,
        organicSurvivors: terminal.data.summaries.leaders.organicSurvivors['24h'],
        washDrainTraps: terminal.data.summaries.leaders.washDrainTraps['24h'],
        narrativeRotation: terminal.data.summaries.leaders.narrativeRotation,
        receipts: terminal.receipts,
        attribution: 'Powered by CoinGecko API',
      });
    },
  );

  server.registerTool(
    'verify_data_receipt',
    {
      description:
        'Returns canonical sorted JSON and SHA-256 hash for any stored CohortScope DataReceipt.',
      inputSchema: {
        receiptId: z.string().min(1),
      },
    },
    async ({ receiptId }) => {
      const cleanId = receiptId.trim();
      const stored = getReceiptById(cleanId);
      if (!stored) {
        return toolJson(
          {
            ok: false,
            error: 'RECEIPT_NOT_FOUND',
            message: `DataReceipt '${cleanId}' was not found in the active provenance store.`,
            attribution: 'Powered by CoinGecko API',
          },
          true,
        );
      }

      return toolJson({
        ok: true,
        receipt: stored.receipt,
        sha256: stored.receipt.sha256,
        canonicalJson: stored.canonicalJson,
        attribution: 'Powered by CoinGecko API',
      });
    },
  );

  return server;
}
