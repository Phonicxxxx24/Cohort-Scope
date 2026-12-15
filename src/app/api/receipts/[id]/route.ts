import { NextRequest } from 'next/server';
import { jsonNoStore } from '@/lib/api/responses';
import { getReceiptById } from '@/lib/receipts';

export const dynamic = 'force-dynamic';

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const trimmed = decodeURIComponent(id).trim();
  if (!trimmed) {
    return jsonNoStore(
      {
        ok: false,
        status: 'NOT_FOUND' as const,
        message: 'Receipt ID is required.',
      },
      400,
    );
  }

  const stored = getReceiptById(trimmed);
  if (!stored) {
    return jsonNoStore(
      {
        ok: false,
        status: 'NOT_FOUND' as const,
        message: `DataReceipt '${trimmed}' was not found in the active provenance store.`,
      },
      404,
    );
  }

  return jsonNoStore({
    ok: true,
    status: 'OK' as const,
    receipt: stored.receipt,
    canonicalJson: stored.canonicalJson,
    sha256: stored.receipt.sha256,
  });
}
