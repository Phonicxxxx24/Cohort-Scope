import { Connection, LAMPORTS_PER_SOL, PublicKey } from '@solana/web3.js';
import { CACHE_TTL_MS, cachedFetch } from '@/lib/cache';

const DEFAULT_SOLANA_RPC_URL = 'https://api.mainnet-beta.solana.com';
const RPC_FAST_TIMEOUT_MS = 6_000;
const RPC_SUPPLY_TIMEOUT_MS = 10_000;
const SPL_TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';
const TOKEN_2022_PROGRAM_ID = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';
const SYSTEM_PROGRAM_ID = '11111111111111111111111111111111';

export type SolanaTargetType = 'ticker' | 'mint' | 'wallet' | 'pool_or_program';

export interface SolanaPulseData {
  epoch: number;
  slotIndex: number;
  slotsInEpoch: number;
  absoluteSlot: number;
  slotProgressPct: number;
  circulatingSol: number | null;
  totalSol: number | null;
  fetchedAtUtc: string;
}

export interface MintAuthorityVerification {
  mint: string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  mintAuthorityActive: boolean;
  freezeAuthorityActive: boolean;
  decimals: number;
  supplyRaw: string;
  supply: number;
  tokenProgram: string;
  isToken2022: boolean;
  fetchedAtUtc: string;
}

export interface SolanaBalanceData {
  address: string;
  lamports: number;
  sol: number;
  fetchedAtUtc: string;
}

export type SolanaRpcResult<T> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: 'INVALID_ADDRESS' | 'NOT_FOUND' | 'UNAVAILABLE';
      message: string;
    };

function getSolanaRpcUrl(): string {
  const configured = process.env.SOLANA_RPC_URL?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_SOLANA_RPC_URL;
}

function createTimeoutFetch(timeoutMs: number): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const upstreamSignal = init?.signal;
      if (upstreamSignal) {
        if (upstreamSignal.aborted) {
          controller.abort();
        } else {
          upstreamSignal.addEventListener('abort', () => controller.abort(), {
            once: true,
          });
        }
      }

      return await fetch(input, {
        ...init,
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
}

export function createSolanaConnection(timeoutMs = RPC_FAST_TIMEOUT_MS): Connection {
  return new Connection(getSolanaRpcUrl(), {
    commitment: 'confirmed',
    disableRetryOnRateLimit: true,
    fetch: createTimeoutFetch(timeoutMs),
  });
}

export function isValidSolanaAddress(address: string): boolean {
  const trimmed = address.trim();
  if (!trimmed || trimmed.length < 32 || trimmed.length > 44) {
    return false;
  }
  try {
    const pk = new PublicKey(trimmed);
    return pk.toBase58() === trimmed;
  } catch {
    return false;
  }
}

export function parseSolanaPublicKey(address: string): PublicKey | null {
  const trimmed = address.trim();
  if (!trimmed) return null;
  try {
    return new PublicKey(trimmed);
  } catch {
    return null;
  }
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    // Strip any URLs or query tokens that might appear in transport errors.
    return err.message.replace(/https?:\/\/\S+/g, '[rpc-endpoint]');
  }
  return 'Solana RPC request failed.';
}

/**
 * Fetches current epoch, slot progress %, and circulating SOL supply from Solana Mainnet RPC.
 */
export async function fetchSolanaPulse(): Promise<SolanaRpcResult<SolanaPulseData>> {
  const result = await cachedFetch<SolanaRpcResult<SolanaPulseData>>(
    'solana:pulse',
    async () => {
      try {
        const fastConn = createSolanaConnection(RPC_FAST_TIMEOUT_MS);
        const supplyConn = createSolanaConnection(RPC_SUPPLY_TIMEOUT_MS);
        const [epochSettled, supplySettled] = await Promise.allSettled([
          fastConn.getEpochInfo('confirmed'),
          supplyConn.getSupply({
            commitment: 'confirmed',
            excludeNonCirculatingAccountsList: true,
          }),
        ]);

        if (epochSettled.status !== 'fulfilled') {
          return {
            ok: false,
            code: 'UNAVAILABLE',
            message: formatErrorMessage(epochSettled.reason),
          };
        }

        const epochInfo = epochSettled.value;
        const slotProgressPct =
          epochInfo.slotsInEpoch > 0
            ? Number(((epochInfo.slotIndex / epochInfo.slotsInEpoch) * 100).toFixed(2))
            : 0;

        const supplyValue =
          supplySettled.status === 'fulfilled' ? supplySettled.value.value : null;

        return {
          ok: true,
          data: {
            epoch: epochInfo.epoch,
            slotIndex: epochInfo.slotIndex,
            slotsInEpoch: epochInfo.slotsInEpoch,
            absoluteSlot: epochInfo.absoluteSlot,
            slotProgressPct,
            circulatingSol: supplyValue
              ? Number((supplyValue.circulating / LAMPORTS_PER_SOL).toFixed(2))
              : null,
            totalSol: supplyValue
              ? Number((supplyValue.total / LAMPORTS_PER_SOL).toFixed(2))
              : null,
            fetchedAtUtc: new Date().toISOString(),
          },
        };
      } catch (err) {
        return {
          ok: false,
          code: 'UNAVAILABLE',
          message: formatErrorMessage(err),
        };
      }
    },
    {
      ttlMs: CACHE_TTL_MS.SOLANA_RPC,
      shouldCache: (res) => res.ok,
    },
  );

  return result.value;
}

interface ParsedMintInfoShape {
  mintAuthority?: unknown;
  freezeAuthority?: unknown;
  decimals?: unknown;
  supply?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function scaleTokenSupply(rawSupply: string, decimals: number): number {
  const numeric = Number(rawSupply);
  if (!Number.isFinite(numeric)) return 0;
  return numeric / Math.pow(10, Math.max(0, Math.min(18, decimals)));
}

/**
 * Verifies SPL / Token-2022 Mint & Freeze authorities directly on Solana Mainnet RPC.
 */
export async function verifyMintAuthoritiesOnchain(
  mintAddress: string,
): Promise<SolanaRpcResult<MintAuthorityVerification>> {
  const pubkey = parseSolanaPublicKey(mintAddress);
  if (!pubkey) {
    return {
      ok: false,
      code: 'INVALID_ADDRESS',
      message: 'Invalid Solana mint address.',
    };
  }

  const normalizedMint = pubkey.toBase58();

  const result = await cachedFetch<SolanaRpcResult<MintAuthorityVerification>>(
    `solana:mint:${normalizedMint}`,
    async () => {
      try {
        const connection = createSolanaConnection();
        const accountInfo = await connection.getParsedAccountInfo(pubkey, 'confirmed');
        if (!accountInfo.value) {
          return {
            ok: false,
            code: 'NOT_FOUND',
            message: 'Mint account not found on Solana Mainnet.',
          };
        }

        const data = accountInfo.value.data;
        if (!isRecord(data) || !('parsed' in data) || !isRecord(data.parsed)) {
          return {
            ok: false,
            code: 'UNAVAILABLE',
            message: 'Account is not a parsed SPL Mint account.',
          };
        }

        const parsed = data.parsed;
        if (parsed.type !== 'mint' || !isRecord(parsed.info)) {
          return {
            ok: false,
            code: 'UNAVAILABLE',
            message: 'Parsed account data does not describe an SPL Mint.',
          };
        }

        const info = parsed.info as ParsedMintInfoShape;
        const mintAuthority =
          typeof info.mintAuthority === 'string' && info.mintAuthority.length > 0
            ? info.mintAuthority
            : null;
        const freezeAuthority =
          typeof info.freezeAuthority === 'string' && info.freezeAuthority.length > 0
            ? info.freezeAuthority
            : null;
        const decimals = typeof info.decimals === 'number' ? info.decimals : 0;
        const supplyRaw = typeof info.supply === 'string' ? info.supply : '0';
        const tokenProgram = accountInfo.value.owner.toBase58();

        return {
          ok: true,
          data: {
            mint: normalizedMint,
            mintAuthority,
            freezeAuthority,
            mintAuthorityActive: mintAuthority !== null,
            freezeAuthorityActive: freezeAuthority !== null,
            decimals,
            supplyRaw,
            supply: scaleTokenSupply(supplyRaw, decimals),
            tokenProgram,
            isToken2022: tokenProgram === TOKEN_2022_PROGRAM_ID,
            fetchedAtUtc: new Date().toISOString(),
          },
        };
      } catch (err) {
        return {
          ok: false,
          code: 'UNAVAILABLE',
          message: formatErrorMessage(err),
        };
      }
    },
    {
      ttlMs: CACHE_TTL_MS.SOLANA_RPC,
      shouldCache: (res) => res.ok,
    },
  );

  return result.value;
}

/**
 * Fetches live native SOL balance for a validated wallet address.
 */
export async function fetchWalletSolBalance(
  walletAddress: string,
): Promise<SolanaRpcResult<SolanaBalanceData>> {
  const pubkey = parseSolanaPublicKey(walletAddress);
  if (!pubkey) {
    return {
      ok: false,
      code: 'INVALID_ADDRESS',
      message: 'Invalid Solana wallet address.',
    };
  }

  const normalized = pubkey.toBase58();
  const result = await cachedFetch<SolanaRpcResult<SolanaBalanceData>>(
    `solana:balance:${normalized}`,
    async () => {
      try {
        const connection = createSolanaConnection();
        const lamports = await connection.getBalance(pubkey, 'confirmed');
        return {
          ok: true,
          data: {
            address: normalized,
            lamports,
            sol: Number((lamports / LAMPORTS_PER_SOL).toFixed(6)),
            fetchedAtUtc: new Date().toISOString(),
          },
        };
      } catch (err) {
        return {
          ok: false,
          code: 'UNAVAILABLE',
          message: formatErrorMessage(err),
        };
      }
    },
    {
      ttlMs: CACHE_TTL_MS.SOLANA_RPC,
      shouldCache: (res) => res.ok,
    },
  );

  return result.value;
}

/**
 * Classifies an arbitrary target string as 'ticker', 'mint', 'wallet', or 'pool_or_program'
 * by validating Base58 and inspecting the onchain Solana account owner via getAccountInfo().
 */
export async function detectSolanaTargetType(
  target: string,
): Promise<SolanaTargetType> {
  const trimmed = target.trim();
  if (!isValidSolanaAddress(trimmed)) {
    return 'ticker';
  }

  const cached = await cachedFetch<{ ok: boolean; type: SolanaTargetType }>(
    `solana:target-type:${trimmed}`,
    async () => {
      try {
        const pubkey = new PublicKey(trimmed);
        const connection = createSolanaConnection(RPC_FAST_TIMEOUT_MS);
        const info = await connection.getAccountInfo(pubkey, 'confirmed');
        if (!info) {
          return { ok: true, type: 'wallet' };
        }
        const owner = info.owner.toBase58();
        if (owner === SPL_TOKEN_PROGRAM_ID || owner === TOKEN_2022_PROGRAM_ID) {
          return { ok: true, type: 'mint' };
        }
        if (owner === SYSTEM_PROGRAM_ID) {
          return { ok: true, type: 'wallet' };
        }
        return { ok: true, type: 'pool_or_program' };
      } catch {
        return { ok: false, type: 'pool_or_program' };
      }
    },
    {
      ttlMs: CACHE_TTL_MS.SOLANA_RPC,
      shouldCache: (res) => res.ok,
    },
  );

  return cached.value.type;
}
