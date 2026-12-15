import { beforeEach, describe, expect, it } from 'vitest';
import {
  canonicalStringify,
  clearReceipts,
  createDataReceipt,
  getReceiptById,
  listRecentReceipts,
  sha256Hex,
} from '@/lib/receipts';

describe('SHA-256 DataReceipts', () => {
  beforeEach(() => {
    clearReceipts();
  });

  it('produces identical canonical JSON and SHA-256 regardless of key insertion order', () => {
    const payloadA = {
      z: [1, { b: 2, a: 1 }],
      a: 'solana',
      nested: { second: true, first: false, ignored: undefined },
    };
    const payloadB = {
      nested: { first: false, second: true },
      a: 'solana',
      z: [1, { a: 1, b: 2 }],
    };

    expect(canonicalStringify(payloadA)).toBe(canonicalStringify(payloadB));

    const r1 = createDataReceipt({
      endpoint: '/onchain/pools/megafilter',
      params: { sort: 'h24_volume_usd_desc', networks: 'solana' },
      payload: payloadA,
      fetchedAtUtc: '2026-12-15T00:00:00.000Z',
    });

    const r2 = createDataReceipt({
      endpoint: '/onchain/pools/megafilter',
      params: { networks: 'solana', sort: 'h24_volume_usd_desc' },
      payload: payloadB,
      fetchedAtUtc: '2026-12-15T00:05:00.000Z',
    });

    expect(r1.sha256).toBe(r2.sha256);
    expect(r1.id).toBe(r2.id);
    expect(r1.sha256).toHaveLength(64);
  });

  it('stores canonical JSON retrievable by getReceiptById and verifiable against sha256', () => {
    const receipt = createDataReceipt({
      endpoint: '/global',
      payload: { market_cap: 3_100_000_000_000, sol_dominance: 4.2 },
    });

    const stored = getReceiptById(receipt.id);
    expect(stored).not.toBeNull();
    expect(stored?.receipt.sha256).toBe(receipt.sha256);
    expect(sha256Hex(stored!.canonicalJson)).toBe(receipt.sha256);
  });

  it('bounds stored receipts to 250 entries via FIFO eviction', () => {
    for (let i = 0; i < 260; i++) {
      createDataReceipt({
        endpoint: '/test',
        params: { i },
        payload: { index: i },
      });
    }

    const recent = listRecentReceipts(300);
    expect(recent).toHaveLength(250);
  });
});
