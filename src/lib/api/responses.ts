import { NextResponse } from 'next/server';
import type { CoinGeckoErrorCode, CoinGeckoResult } from '@/lib/coingecko/client';
import type { DataReceipt } from '@/lib/receipts';

export type ApiHealthStatus =
  | 'OK'
  | 'PARTIAL'
  | 'API_KEY_MISSING'
  | 'RATE_LIMITED'
  | 'UNAVAILABLE'
  | 'INVALID_ADDRESS'
  | 'NOT_FOUND';

export function jsonNoStore<T>(body: T, status = 200, extraHeaders?: HeadersInit): NextResponse<T> {
  return NextResponse.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

export function httpStatusForApiStatus(status: ApiHealthStatus): number {
  switch (status) {
    case 'OK':
    case 'PARTIAL':
      return 200;
    case 'INVALID_ADDRESS':
      return 400;
    case 'NOT_FOUND':
      return 404;
    case 'RATE_LIMITED':
      return 429;
    case 'API_KEY_MISSING':
    case 'UNAVAILABLE':
      return 503;
  }
}

export function mapCoinGeckoErrorToApiStatus(code: CoinGeckoErrorCode): ApiHealthStatus {
  if (code === 'API_KEY_MISSING') return 'API_KEY_MISSING';
  if (code === 'RATE_LIMITED') return 'RATE_LIMITED';
  return 'UNAVAILABLE';
}

export function unwrapSettled<T>(
  settled: PromiseSettledResult<CoinGeckoResult<T>>,
): {
  data: T | null;
  receipt: DataReceipt | null;
  error: { code: CoinGeckoErrorCode; message: string } | null;
} {
  if (settled.status === 'rejected') {
    return {
      data: null,
      receipt: null,
      error: {
        code: 'UPSTREAM_UNAVAILABLE',
        message:
          settled.reason instanceof Error
            ? settled.reason.message
            : 'Upstream request failed.',
      },
    };
  }
  const res = settled.value;
  if (!res.ok) {
    return {
      data: null,
      receipt: null,
      error: { code: res.code, message: res.message },
    };
  }
  return {
    data: res.data,
    receipt: res.receipt,
    error: null,
  };
}

export function dedupeReceipts(receipts: Array<DataReceipt | null | undefined>): DataReceipt[] {
  const seen = new Map<string, DataReceipt>();
  for (const r of receipts) {
    if (r && !seen.has(r.id)) {
      seen.set(r.id, r);
    }
  }
  return Array.from(seen.values());
}

export function resolveOverallCoinGeckoFailure(
  errors: Array<{ code: CoinGeckoErrorCode; message: string } | null>,
): { status: ApiHealthStatus; message: string } {
  const nonNull = errors.filter(
    (e): e is { code: CoinGeckoErrorCode; message: string } => e !== null,
  );
  if (nonNull.length === 0) {
    return {
      status: 'UNAVAILABLE',
      message: 'CoinGecko upstream data is temporarily unavailable.',
    };
  }
  const keyMissing = nonNull.find((e) => e.code === 'API_KEY_MISSING');
  if (keyMissing) {
    return { status: 'API_KEY_MISSING', message: keyMissing.message };
  }
  const rateLimited = nonNull.find((e) => e.code === 'RATE_LIMITED');
  if (rateLimited) {
    return { status: 'RATE_LIMITED', message: rateLimited.message };
  }
  return { status: 'UNAVAILABLE', message: nonNull[0].message };
}
