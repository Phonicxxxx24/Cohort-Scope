import {
  PublicKey,
  Transaction,
  TransactionInstruction,
} from '@solana/web3.js';
import { getReceiptById, canonicalStringify, sha256Hex } from '@/lib/receipts';
import { createSolanaConnection, parseSolanaPublicKey } from '@/lib/solana/rpc';

export const SOLANA_MEMO_PROGRAM_ID = new PublicKey(
  'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
);

export const SOLANA_ACTIONS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Authorization, Content-Encoding, Accept-Encoding, X-Accept-Action-Version, X-Accept-Blockchain-Ids',
  'Access-Control-Expose-Headers': 'X-Action-Version, X-Blockchain-Ids',
  'X-Action-Version': '2.1.3',
  'X-Blockchain-Ids': 'solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp',
  'Cache-Control': 'no-store',
};

export interface BuildAutopsyMemoTxInput {
  account: string;
  poolAddress?: string | null;
  receiptIdOrHash?: string | null;
  blockhashOverride?: { blockhash: string; lastValidBlockHeight: number };
}

export interface BuildAutopsyMemoTxResult {
  transactionBase64: string;
  memo: string;
  poolShort: string;
  sha256_16: string;
  blockhash: string;
  lastValidBlockHeight: number;
}

export function resolveReceiptHash16(
  receiptIdOrHash: string | null | undefined,
  fallbackContext: { pool: string; signer: string },
): string {
  const trimmed = receiptIdOrHash?.trim();
  if (trimmed) {
    const stored = getReceiptById(trimmed);
    if (stored) {
      return stored.receipt.sha256.slice(0, 16);
    }
    if (/^[a-f0-9]{16,64}$/i.test(trimmed)) {
      return trimmed.slice(0, 16).toLowerCase();
    }
  }

  return sha256Hex(
    canonicalStringify({
      protocol: 'COHORTSCOPE',
      pool: fallbackContext.pool,
      signer: fallbackContext.signer,
    }),
  ).slice(0, 16);
}

/**
 * Builds an unsigned Solana Memo transaction stamping
 * `COHORTSCOPE|<pool_short>|RECEIPT:<sha256_16>` onchain.
 */
export async function buildUnsignedAutopsyMemoTransaction(
  input: BuildAutopsyMemoTxInput,
): Promise<BuildAutopsyMemoTxResult> {
  const feePayer = parseSolanaPublicKey(input.account);
  if (!feePayer) {
    throw new Error('INVALID_ACCOUNT');
  }

  const cleanPool = input.poolAddress?.trim() || null;
  if (cleanPool && !parseSolanaPublicKey(cleanPool)) {
    throw new Error('INVALID_POOL');
  }

  const poolShort = cleanPool ? cleanPool.slice(0, 8) : 'SOLANA';
  const sha256_16 = resolveReceiptHash16(input.receiptIdOrHash, {
    pool: cleanPool ?? 'SOLANA',
    signer: feePayer.toBase58(),
  });

  const memo = `COHORTSCOPE|${poolShort}|RECEIPT:${sha256_16}`;

  const latestBlockhash =
    input.blockhashOverride ??
    (await createSolanaConnection().getLatestBlockhash('confirmed'));

  const instruction = new TransactionInstruction({
    programId: SOLANA_MEMO_PROGRAM_ID,
    keys: [{ pubkey: feePayer, isSigner: true, isWritable: false }],
    data: Buffer.from(memo, 'utf8'),
  });

  const tx = new Transaction({
    feePayer,
    blockhash: latestBlockhash.blockhash,
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  }).add(instruction);

  const serialized = tx.serialize({
    requireAllSignatures: false,
    verifySignatures: false,
  });

  return {
    transactionBase64: serialized.toString('base64'),
    memo,
    poolShort,
    sha256_16,
    blockhash: latestBlockhash.blockhash,
    lastValidBlockHeight: latestBlockhash.lastValidBlockHeight,
  };
}
