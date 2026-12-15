import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { formatCompactUsd } from '@/lib/analytics/cohortAutopsy';
import { getPoolAutopsyPayload } from '@/lib/api/autopsyService';
import { getOverviewPayload } from '@/lib/api/overviewService';
import {
  buildUnsignedAutopsyMemoTransaction,
  SOLANA_ACTIONS_HEADERS,
} from '@/lib/solana/actions';
import { isValidSolanaAddress } from '@/lib/solana/rpc';

export const dynamic = 'force-dynamic';

const postBodySchema = z.object({
  account: z.string().min(32).max(64),
});

export async function OPTIONS() {
  return new NextResponse(null, {
    status: 204,
    headers: SOLANA_ACTIONS_HEADERS,
  });
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const icon = `${origin}/cohortscope-icon.svg`;
  const requestedPool = request.nextUrl.searchParams.get('pool')?.trim() || null;

  if (requestedPool && isValidSolanaAddress(requestedPool)) {
    const autopsy = await getPoolAutopsyPayload({ poolAddress: requestedPool });
    if (autopsy.ok && autopsy.data) {
      const { summary, extractionIndex, washRatio, primaryReceiptId } = autopsy.data;
      return NextResponse.json(
        {
          type: 'action',
          icon,
          title: `CohortScope · ${summary.baseSymbol}/${summary.quoteSymbol} Autopsy`,
          description: `Extraction Index ${extractionIndex.score}/100 (${extractionIndex.band}) | Wash Ratio ${washRatio.ratio}x (${washRatio.label}) | 24h Vol ${formatCompactUsd(summary.volume24hUsd)} | LP ${formatCompactUsd(summary.reserveUsd)}. Powered by CoinGecko API.`,
          label: `Stamp ${summary.baseSymbol} Receipt`,
          links: {
            actions: [
              {
                type: 'transaction',
                label: `Stamp ${summary.baseSymbol} Autopsy Receipt`,
                href: `/api/actions/autopsy?pool=${encodeURIComponent(requestedPool)}&receipt=${encodeURIComponent(primaryReceiptId)}`,
              },
              {
                type: 'transaction',
                label: 'Inspect Another Pool',
                href: '/api/actions/autopsy?pool={pool}',
                parameters: [
                  {
                    name: 'pool',
                    label: 'Solana Pool Address (Base58)',
                    required: true,
                  },
                ],
              },
            ],
          },
        },
        { status: 200, headers: SOLANA_ACTIONS_HEADERS },
      );
    }
  }

  const overview = await getOverviewPayload();
  const topPool = overview.data.topAutopsyPool;
  const epochLabel = overview.data.solanaPulse
    ? `Epoch ${overview.data.solanaPulse.epoch}`
    : 'Solana Mainnet';

  const description = overview.ok && overview.data.trackedLaunchesCount !== null
    ? `Tracked Launches: ${overview.data.trackedLaunchesCount} | 7d Survival: ${overview.data.survival7dPct ?? 0}% | Avg Extraction Index: ${overview.data.avgExtractionIndex ?? 0}/100 | ${epochLabel}. Stamp verifiable CoinGecko DataReceipts onchain. Powered by CoinGecko API.`
    : `${epochLabel} | CohortScope Launch Autopsy & SHA-256 DataReceipt Stamper (${overview.message ?? 'Live CoinGecko metrics await API key configuration'}). Powered by CoinGecko API.`;

  const defaultPoolQuery = topPool
    ? `?pool=${encodeURIComponent(topPool.poolAddress)}${overview.receipts[0] ? `&receipt=${encodeURIComponent(overview.receipts[0].id)}` : ''}`
    : '';

  return NextResponse.json(
    {
      type: 'action',
      icon,
      title: 'CohortScope · Solana Launch Cohort Autopsy',
      description,
      label: topPool
        ? `Stamp ${topPool.baseTokenSymbol} Receipt`
        : 'Stamp CohortScope Receipt',
      links: {
        actions: [
          {
            type: 'transaction',
            label: topPool
              ? `Stamp ${topPool.baseTokenSymbol} (${topPool.extractionScore}/100)`
              : 'Stamp Live Market Receipt',
            href: `/api/actions/autopsy${defaultPoolQuery}`,
          },
          {
            type: 'transaction',
            label: 'Stamp Custom Pool',
            href: '/api/actions/autopsy?pool={pool}',
            parameters: [
              {
                name: 'pool',
                label: 'Solana Pool Address (Base58)',
                required: true,
              },
            ],
          },
        ],
      },
    },
    { status: 200, headers: SOLANA_ACTIONS_HEADERS },
  );
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { message: 'Invalid JSON request body.' },
      { status: 400, headers: SOLANA_ACTIONS_HEADERS },
    );
  }

  const parsed = postBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Request body must include a valid Solana account public key.' },
      { status: 400, headers: SOLANA_ACTIONS_HEADERS },
    );
  }

  const poolParam = request.nextUrl.searchParams.get('pool')?.trim() || null;
  let receiptParam = request.nextUrl.searchParams.get('receipt')?.trim() || null;

  if (poolParam && !isValidSolanaAddress(poolParam)) {
    return NextResponse.json(
      { message: 'Invalid Solana pool address query parameter.' },
      { status: 400, headers: SOLANA_ACTIONS_HEADERS },
    );
  }

  // Enrich receipt hash from live autopsy if pool provided without explicit receipt
  if (poolParam && !receiptParam) {
    const autopsy = await getPoolAutopsyPayload({ poolAddress: poolParam });
    if (autopsy.ok && autopsy.data) {
      receiptParam = autopsy.data.primaryReceiptId;
    }
  }

  try {
    const txResult = await buildUnsignedAutopsyMemoTransaction({
      account: parsed.data.account,
      poolAddress: poolParam,
      receiptIdOrHash: receiptParam,
    });

    return NextResponse.json(
      {
        type: 'transaction',
        transaction: txResult.transactionBase64,
        message: `Stamped ${txResult.memo} on Solana Mainnet`,
      },
      { status: 200, headers: SOLANA_ACTIONS_HEADERS },
    );
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_ACCOUNT') {
      return NextResponse.json(
        { message: 'Invalid Solana Base58 account address.' },
        { status: 400, headers: SOLANA_ACTIONS_HEADERS },
      );
    }
    if (err instanceof Error && err.message === 'INVALID_POOL') {
      return NextResponse.json(
        { message: 'Invalid Solana Base58 pool address.' },
        { status: 400, headers: SOLANA_ACTIONS_HEADERS },
      );
    }

    return NextResponse.json(
      {
        message:
          'Unable to fetch a recent Solana Mainnet blockhash for the Memo transaction.',
      },
      { status: 503, headers: SOLANA_ACTIONS_HEADERS },
    );
  }
}
