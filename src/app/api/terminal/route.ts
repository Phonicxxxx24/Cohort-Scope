import { NextRequest } from 'next/server';
import { z } from 'zod';
import { httpStatusForApiStatus, jsonNoStore } from '@/lib/api/responses';
import {
  getTerminalPayload,
  type TerminalCohortFilter,
  type TerminalSortField,
} from '@/lib/api/terminalService';

export const dynamic = 'force-dynamic';

const terminalQuerySchema = z.object({
  cohort: z.enum(['all', 'fresh', 'mid', 'survivors', 'rwa']).optional(),
  dex: z.string().max(64).optional(),
  organicOnly: z.enum(['true', 'false', '1', '0']).optional(),
  q: z.string().max(100).optional(),
  sort: z
    .enum([
      'volume24hUsd',
      'reserveUsd',
      'extractionIndex',
      'washRatio',
      'priceChange24hPct',
      'ageHours',
    ])
    .optional(),
  order: z.enum(['asc', 'desc']).optional(),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const parsed = terminalQuerySchema.safeParse({
    cohort: sp.get('cohort') ?? undefined,
    dex: sp.get('dex') ?? undefined,
    organicOnly: sp.get('organicOnly') ?? undefined,
    q: sp.get('q') ?? undefined,
    sort: sp.get('sort') ?? undefined,
    order: sp.get('order') ?? undefined,
  });

  if (!parsed.success) {
    return jsonNoStore(
      {
        ok: false,
        status: 'INVALID_ADDRESS' as const,
        message: 'Invalid terminal query parameters.',
        issues: parsed.error.issues,
      },
      400,
    );
  }

  const opts = parsed.data;
  const payload = await getTerminalPayload({
    cohort: (opts.cohort ?? 'all') as TerminalCohortFilter,
    dex: opts.dex,
    organicOnly: opts.organicOnly === 'true' || opts.organicOnly === '1',
    q: opts.q,
    sort: (opts.sort ?? 'volume24hUsd') as TerminalSortField,
    order: opts.order ?? 'desc',
  });

  return jsonNoStore(payload, httpStatusForApiStatus(payload.status));
}
