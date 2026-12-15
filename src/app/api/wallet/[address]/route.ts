import { NextRequest } from 'next/server';
import { roundTo } from '@/lib/analytics/cohortAutopsy';
import { buildWalletAutopsy } from '@/lib/analytics/walletAutopsy';
import {
  dedupeReceipts,
  httpStatusForApiStatus,
  jsonNoStore,
  resolveOverallCoinGeckoFailure,
  unwrapSettled,
} from '@/lib/api/responses';
import { fetchWalletPnl, fetchWalletTrades } from '@/lib/coingecko/client';
import { fetchWalletSolBalance, isValidSolanaAddress } from '@/lib/solana/rpc';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ address: string }> },
) {
  const { address: rawAddress } = await context.params;
  const address = decodeURIComponent(rawAddress).trim();

  if (!isValidSolanaAddress(address)) {
    return jsonNoStore(
      {
        ok: false,
        status: 'INVALID_ADDRESS' as const,
        message: 'Invalid Solana Base58 wallet address.',
        data: null,
        receipts: [],
      },
      400,
    );
  }

  const [pnlSettled, tradesSettled, balanceSettled] = await Promise.allSettled([
    fetchWalletPnl(address),
    fetchWalletTrades(address),
    fetchWalletSolBalance(address),
  ]);

  const pnlOutcome = unwrapSettled(pnlSettled);
  const tradesOutcome =
    tradesSettled.status === 'fulfilled' && tradesSettled.value.ok
      ? tradesSettled.value
      : null;

  const solBalance =
    balanceSettled.status === 'fulfilled' && balanceSettled.value.ok
      ? balanceSettled.value.data
      : null;

  if (!pnlOutcome.data) {
    const failure = resolveOverallCoinGeckoFailure([pnlOutcome.error]);
    return jsonNoStore(
      {
        ok: false,
        status: failure.status,
        message: failure.message,
        data: {
          address,
          solBalance,
          pnl: null,
          summary: null,
          autopsy: null,
        },
        receipts: [],
      },
      httpStatusForApiStatus(failure.status),
    );
  }

  const pnl = pnlOutcome.data;
  const trades = tradesOutcome?.data ?? [];
  const receipts = dedupeReceipts([pnlOutcome.receipt, tradesOutcome?.receipt]);
  const autopsy = buildWalletAutopsy(address, pnl, trades, solBalance, receipts);

  const winners = pnl.tokenStats.filter((t) => t.realizedPnlUsd > 0).length;
  const losers = pnl.tokenStats.filter((t) => t.realizedPnlUsd < 0).length;
  const settledPositions = winners + losers;
  const winRatePct =
    settledPositions > 0 ? roundTo((winners / settledPositions) * 100, 1) : 0;

  const totalVolumeUsd = roundTo(
    pnl.tokenStats.reduce((sum, t) => sum + t.totalBuyUsd + t.totalSellUsd, 0),
    2,
  );
  const totalTradesCount = pnl.tokenStats.reduce(
    (sum, t) => sum + t.totalBuyCount + t.totalSellCount,
    0,
  );

  return jsonNoStore({
    ok: true,
    status: 'OK' as const,
    message: null,
    data: {
      address,
      solBalance,
      pnl,
      autopsy,
      summary: {
        realizedPnlUsd: roundTo(pnl.totalRealizedPnlUsd, 2),
        unrealizedPnlUsd: roundTo(pnl.totalUnrealizedPnlUsd, 2),
        netPnlUsd: roundTo(pnl.totalRealizedPnlUsd + pnl.totalUnrealizedPnlUsd, 2),
        totalTokens: pnl.totalTokens,
        winnersCount: winners,
        losersCount: losers,
        winRatePct,
        totalTradesCount,
        totalVolumeUsd,
      },
    },
    receipts,
  });
}
