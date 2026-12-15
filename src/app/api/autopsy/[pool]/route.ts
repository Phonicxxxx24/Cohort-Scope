import { NextRequest } from 'next/server';
import { z } from 'zod';
import { type AutopsyTimeframe, getPoolAutopsyPayload } from '@/lib/api/autopsyService';
import { httpStatusForApiStatus, jsonNoStore } from '@/lib/api/responses';

export const dynamic = 'force-dynamic';

const querySchema = z.object({
  mint: z.string().max(64).optional(),
  timeframe: z.enum(['hour', 'day']).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ pool: string }> },
) {
  const { pool } = await context.params;
  const sp = request.nextUrl.searchParams;
  const parsed = querySchema.safeParse({
    mint: sp.get('mint') ?? undefined,
    timeframe: sp.get('timeframe') ?? undefined,
  });

  if (!parsed.success) {
    return jsonNoStore(
      {
        ok: false,
        status: 'INVALID_ADDRESS' as const,
        message: 'Invalid autopsy query parameters.',
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const payload = await getPoolAutopsyPayload({
    poolAddress: decodeURIComponent(pool).trim(),
    mintAddress: parsed.data.mint ?? null,
    timeframe: (parsed.data.timeframe ?? 'hour') as AutopsyTimeframe,
  });

  return jsonNoStore(payload, httpStatusForApiStatus(payload.status));
}
