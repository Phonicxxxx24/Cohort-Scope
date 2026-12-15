import { createHash } from 'node:crypto';

const MAX_STORED_RECEIPTS = 250;

export type ReceiptParamPrimitive = string | number | boolean;

export interface DataReceipt {
  id: string;
  endpoint: string;
  params: Record<string, ReceiptParamPrimitive>;
  fetchedAtUtc: string;
  sha256: string;
}

export interface StoredDataReceipt {
  receipt: DataReceipt;
  canonicalJson: string;
}

export interface CreateReceiptInput {
  endpoint: string;
  params?: Record<string, string | number | boolean | null | undefined>;
  payload: unknown;
  fetchedAtUtc?: string;
}

declare global {
  var __cohortScopeReceipts: Map<string, StoredDataReceipt> | undefined;
}

function getReceiptStore(): Map<string, StoredDataReceipt> {
  if (!globalThis.__cohortScopeReceipts) {
    globalThis.__cohortScopeReceipts = new Map<string, StoredDataReceipt>();
  }
  return globalThis.__cohortScopeReceipts;
}

function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return null;
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === 'bigint') {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sortedKeys = Object.keys(record).sort();
    const result: Record<string, unknown> = {};
    for (const key of sortedKeys) {
      const prop = record[key];
      if (prop !== undefined) {
        result[key] = canonicalizeValue(prop);
      }
    }
    return result;
  }
  return String(value);
}

/**
 * Serializes any JSON-compatible structure with deterministically sorted object keys.
 */
export function canonicalStringify(value: unknown): string {
  return JSON.stringify(canonicalizeValue(value));
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

function normalizeParams(
  raw?: Record<string, string | number | boolean | null | undefined>,
): Record<string, ReceiptParamPrimitive> {
  if (!raw) return {};
  const out: Record<string, ReceiptParamPrimitive> = {};
  for (const key of Object.keys(raw).sort()) {
    const val = raw[key];
    if (val === null || val === undefined) continue;
    if (typeof val === 'number' && !Number.isFinite(val)) continue;
    out[key] = val;
  }
  return out;
}

/**
 * Wraps an upstream response payload in a deterministic SHA-256 DataReceipt
 * and stores its canonical JSON in a bounded in-memory lookup map.
 */
export function createDataReceipt(input: CreateReceiptInput): DataReceipt {
  const params = normalizeParams(input.params);
  const fetchedAtUtc = input.fetchedAtUtc ?? new Date().toISOString();

  const canonicalJson = canonicalStringify({
    endpoint: input.endpoint,
    params,
    payload: input.payload,
  });

  const sha256 = sha256Hex(canonicalJson);
  const id = `rcpt_${sha256.slice(0, 16)}`;

  const receipt: DataReceipt = {
    id,
    endpoint: input.endpoint,
    params,
    fetchedAtUtc,
    sha256,
  };

  const store = getReceiptStore();
  if (store.has(id)) {
    store.delete(id);
  }
  while (store.size >= MAX_STORED_RECEIPTS) {
    const oldestKey = store.keys().next().value;
    if (oldestKey === undefined) break;
    store.delete(oldestKey);
  }
  store.set(id, { receipt, canonicalJson });

  return receipt;
}

export function getReceiptById(id: string): StoredDataReceipt | null {
  const store = getReceiptStore();
  return store.get(id) ?? null;
}

export function listRecentReceipts(limit = 25): DataReceipt[] {
  const store = getReceiptStore();
  const values = Array.from(store.values());
  return values
    .slice(Math.max(0, values.length - limit))
    .reverse()
    .map((entry) => entry.receipt);
}

export function clearReceipts(): void {
  getReceiptStore().clear();
}
