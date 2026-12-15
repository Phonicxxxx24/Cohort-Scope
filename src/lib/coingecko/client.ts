import Coingecko, {
  APIConnectionError,
  APIError,
  AuthenticationError,
  PermissionDeniedError,
  RateLimitError,
} from '@coingecko/coingecko-typescript';
import type { CategoryGetResponse } from '@coingecko/coingecko-typescript/resources/coins/categories';
import type { GlobalGetResponse } from '@coingecko/coingecko-typescript/resources/global/global';
import type { LiquidityEventGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/pools/liquidity-events';
import type { OhlcvGetTimeframeResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/pools/ohlcv';
import type { TradeGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/pools/trades';
import type { InfoGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/tokens/info';
import type {
  MegafilterGetParams,
  MegafilterGetResponse,
} from '@coingecko/coingecko-typescript/resources/onchain/pools/megafilter';
import type {
  PoolAddressItem,
  PoolGetAddressResponse,
} from '@coingecko/coingecko-typescript/resources/onchain/networks/pools/pools';
import type { PoolGetResponse as TokenPoolsGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/tokens/pools';
import type { TradeGetResponse as WalletTradeGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/networks/wallets/trades';
import type { PoolGetResponse as SearchPoolsGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/search/pools';
import type { PnlGetResponse } from '@coingecko/coingecko-typescript/resources/onchain/wallets/pnl';
import type { PriceGetResponse } from '@coingecko/coingecko-typescript/resources/simple/price';
import type {
  CohortBucket,
  NormalizedCategory,
  NormalizedLiquidityEvent,
  NormalizedOhlcvCandle,
  NormalizedPool,
  NormalizedTrade,
} from '@/lib/analytics/types';
import { CACHE_TTL_MS, cachedFetch } from '@/lib/cache';
import { createDataReceipt, type DataReceipt } from '@/lib/receipts';
import { isValidSolanaAddress } from '@/lib/solana/rpc';

export type CoinGeckoEnvMode = 'pro' | 'demo';

export type CoinGeckoErrorCode =
  | 'API_KEY_MISSING'
  | 'RATE_LIMITED'
  | 'UPSTREAM_UNAVAILABLE';

export type CoinGeckoResult<T> =
  | {
      ok: true;
      data: T;
      receipt: DataReceipt;
      cacheStatus: 'HIT' | 'STALE' | 'MISS';
    }
  | {
      ok: false;
      code: CoinGeckoErrorCode;
      message: string;
      status?: number;
    };

export interface CoinGeckoClientConfig {
  apiKey: string;
  env: CoinGeckoEnvMode;
}

export interface MegafilterQueryOptions {
  poolCreatedHourMin?: number;
  poolCreatedHourMax?: number;
  reserveInUsdMin?: number;
  dexes?: string;
  checks?: string;
  quoteTokenPreset?: 'rwa_stock';
  sort?: MegafilterGetParams['sort'];
  page?: number;
  cohortOverride?: CohortBucket;
}

export interface NormalizedTokenSecurityInfo {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
  description: string | null;
  imageUrl: string | null;
  coingeckoCoinId: string | null;
  gtScore: number;
  gtVerified: boolean;
  isHoneypot: boolean | string;
  mintAuthority: string | null;
  freezeAuthority: string | null;
  holderCount: number | null;
  top10HolderPct: number | null;
  developerHoldingPct: number | null;
  twitterHandle: string | null;
  websites: string[];
}

export interface NormalizedGlobalMarketStats {
  activeCryptocurrencies: number;
  markets: number;
  totalMarketCapUsd: number;
  totalVolume24hUsd: number;
  marketCapChange24hPct: number;
  volumeChange24hPct: number;
  solDominancePct: number;
  updatedAtEpochSec: number;
}

export interface NormalizedWalletTokenStat {
  address: string;
  symbol: string;
  name: string;
  network: string;
  realizedPnlUsd: number;
  unrealizedPnlUsd: number | null;
  totalBuyUsd: number;
  totalSellUsd: number;
  totalBuyCount: number;
  totalSellCount: number;
  avgBuyPriceUsd: number;
  avgSellPriceUsd: number;
}

export interface NormalizedWalletPnl {
  walletAddress: string;
  totalRealizedPnlUsd: number;
  totalUnrealizedPnlUsd: number;
  totalTokens: number;
  tokenStats: NormalizedWalletTokenStat[];
}

export interface NormalizedSolPrice {
  priceUsd: number;
  change24hPct: number;
  volume24hUsd: number;
  marketCapUsd: number;
}

export interface NormalizedWalletTrade {
  txHash: string;
  timestampMs: number;
  kind: 'buy' | 'sell';
  volumeUsd: number;
  isAnomalous: boolean;
  poolAddress: string;
  poolDex: string;
  fromTokenAddress: string;
  toTokenAddress: string;
  priceFromUsd: number;
  priceToUsd: number;
}

export interface ResolvedSolanaPoolTarget {
  poolAddress: string;
  mintAddress: string | null;
  pool: NormalizedPool;
}

function assertServerSide(): void {
  if (typeof window !== 'undefined') {
    throw new Error('CoinGecko Analyst client must execute on the server only.');
  }
}

export function getCoinGeckoEnvMode(): CoinGeckoEnvMode {
  const raw = process.env.COINGECKO_ENV?.trim().toLowerCase();
  return raw === 'demo' ? 'demo' : 'pro';
}

export function hasCoinGeckoApiKey(): boolean {
  const key = process.env.COINGECKO_PRO_API_KEY?.trim();
  return Boolean(key && key.length > 0);
}

function resolveCoinGeckoConfig(): CoinGeckoClientConfig | null {
  assertServerSide();
  const apiKey = process.env.COINGECKO_PRO_API_KEY?.trim();
  if (!apiKey) {
    return null;
  }
  return {
    apiKey,
    env: getCoinGeckoEnvMode(),
  };
}

export function createCoinGeckoSdkClient(config: CoinGeckoClientConfig): Coingecko {
  if (config.env === 'demo') {
    return new Coingecko({
      environment: 'demo',
      proAPIKey: null,
      demoAPIKey: config.apiKey,
      timeout: 12_000,
      maxRetries: 1,
    });
  }

  return new Coingecko({
    environment: 'pro',
    proAPIKey: config.apiKey,
    demoAPIKey: null,
    timeout: 12_000,
    maxRetries: 1,
  });
}

function parseFiniteNumber(value: string | number | null | undefined, fallback = 0): number {
  if (value === null || value === undefined) return fallback;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function parseNullableNumber(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function stripSolanaPrefix(id: string | undefined): string {
  if (!id) return '';
  return id.startsWith('solana_') ? id.slice('solana_'.length) : id;
}

function deriveCohortBucket(
  ageHours: number | null,
  isRwa: boolean,
  override?: CohortBucket,
): CohortBucket {
  if (override) return override;
  if (isRwa) return 'rwa';
  if (ageHours !== null && ageHours <= 24) return 'fresh';
  if (ageHours !== null && ageHours <= 168) return 'mid';
  return 'survivors';
}

function normalizeError(err: unknown): {
  ok: false;
  code: CoinGeckoErrorCode;
  message: string;
  status?: number;
} {
  if (err instanceof RateLimitError) {
    return {
      ok: false,
      code: 'RATE_LIMITED',
      message: 'CoinGecko API rate limit reached. Please retry shortly.',
      status: 429,
    };
  }
  if (err instanceof AuthenticationError || err instanceof PermissionDeniedError) {
    return {
      ok: false,
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'CoinGecko API rejected credentials or plan permissions.',
      status: err.status,
    };
  }
  if (err instanceof APIConnectionError) {
    return {
      ok: false,
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Unable to reach CoinGecko API upstream.',
    };
  }
  if (err instanceof APIError) {
    if (err.status === 429) {
      return {
        ok: false,
        code: 'RATE_LIMITED',
        message: 'CoinGecko API rate limit reached. Please retry shortly.',
        status: 429,
      };
    }
    return {
      ok: false,
      code: 'UPSTREAM_UNAVAILABLE',
      message: `CoinGecko API returned HTTP ${err.status ?? 'error'}.`,
      status: err.status,
    };
  }
  const msg = err instanceof Error ? err.message : 'CoinGecko upstream request failed.';
  return {
    ok: false,
    code: 'UPSTREAM_UNAVAILABLE',
    message: msg,
  };
}

async function executeCachedCoinGecko<TRaw, TNormalized>(options: {
  cacheKey: string;
  ttlMs: number;
  endpoint: string;
  params: Record<string, string | number | boolean | null | undefined>;
  fetcher: (client: Coingecko) => Promise<TRaw>;
  normalize: (raw: TRaw) => TNormalized;
  sdkClient?: Coingecko;
}): Promise<CoinGeckoResult<TNormalized>> {
  let client = options.sdkClient;
  if (!client) {
    const config = resolveCoinGeckoConfig();
    if (!config) {
      return {
        ok: false,
        code: 'API_KEY_MISSING',
        message:
          'COINGECKO_PRO_API_KEY is not configured. Add it to .env to stream live CoinGecko Analyst data.',
      };
    }
    client = createCoinGeckoSdkClient(config);
  }

  const cached = await cachedFetch<CoinGeckoResult<TNormalized>>(
    options.cacheKey,
    async () => {
      try {
        const raw = await options.fetcher(client);
        const receipt = createDataReceipt({
          endpoint: options.endpoint,
          params: options.params,
          payload: raw,
        });
        const data = options.normalize(raw);
        return {
          ok: true,
          data,
          receipt,
          cacheStatus: 'MISS',
        };
      } catch (err) {
        return normalizeError(err);
      }
    },
    {
      ttlMs: options.ttlMs,
      shouldCache: (res) => res.ok,
    },
  );

  if (!cached.value.ok) {
    return cached.value;
  }

  return {
    ...cached.value,
    cacheStatus: cached.cacheStatus,
  };
}

interface GenericPoolShape {
  attributes: {
    address: string;
    name: string;
    pool_created_at: string;
    base_token_price_usd: string;
    fdv_usd: string | null;
    market_cap_usd: string | null;
    reserve_in_usd: string | null;
    price_change_percentage: { h1?: string; h6?: string; h24?: string };
    volume_usd: { h1?: string; h6?: string; h24?: string };
    transactions: {
      h24?: { buys?: number; sells?: number; buyers?: number; sellers?: number };
    };
    buy_volume_usd?: { h24?: string };
    sell_volume_usd?: { h24?: string };
    net_buy_volume_usd?: { h24?: string };
    locked_liquidity_percentage?: string | null;
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
}

interface GenericIncludedItem {
  id?: string;
  type?: string;
  attributes?: {
    address?: string;
    name?: string;
    symbol?: string;
  };
}

function buildIncludedMap(
  included: GenericIncludedItem[] | undefined,
): Map<string, GenericIncludedItem> {
  const includedMap = new Map<string, GenericIncludedItem>();
  for (const item of included ?? []) {
    if (item.id && item.type) {
      includedMap.set(`${item.type}:${item.id}`, item);
    } else if (item.id) {
      includedMap.set(item.id, item);
    }
  }
  return includedMap;
}

function normalizePoolItem(
  entry: GenericPoolShape,
  includedMap: Map<string, GenericIncludedItem>,
  options: { isRwa?: boolean; cohortOverride?: CohortBucket; nowMs?: number } = {},
): NormalizedPool {
  const nowMs = options.nowMs ?? Date.now();
  const isRwa = Boolean(options.isRwa);
  const attrs = entry.attributes;
  const baseRelId = entry.relationships?.base_token?.data?.id;
  const quoteRelId = entry.relationships?.quote_token?.data?.id;
  const dexRelId = entry.relationships?.dex?.data?.id;

  const baseInc =
    baseRelId ? includedMap.get(`token:${baseRelId}`) ?? includedMap.get(baseRelId) : undefined;
  const quoteInc =
    quoteRelId ? includedMap.get(`token:${quoteRelId}`) ?? includedMap.get(quoteRelId) : undefined;
  const dexInc =
    dexRelId ? includedMap.get(`dex:${dexRelId}`) ?? includedMap.get(dexRelId) : undefined;

  const createdMs = attrs.pool_created_at ? Date.parse(attrs.pool_created_at) : Number.NaN;
  const ageHours =
    Number.isFinite(createdMs) && createdMs > 0
      ? Math.max(0, Number(((nowMs - createdMs) / 3_600_000).toFixed(2)))
      : null;

  const nameParts = attrs.name.split('/').map((s) => s.trim());
  const fallbackBaseSym = nameParts[0] || 'TOKEN';
  const fallbackQuoteSym = nameParts[1]?.split(' ')[0] || 'SOL';

  const dexId = dexRelId ?? 'unknown';
  const dexName = dexInc?.attributes?.name ?? dexId;

  return {
    poolAddress: attrs.address,
    poolName: attrs.name,
    dexId,
    dexName,
    cohort: deriveCohortBucket(ageHours, isRwa, options.cohortOverride),
    createdAtIso: attrs.pool_created_at || null,
    ageHours,
    baseTokenAddress:
      baseInc?.attributes?.address ?? stripSolanaPrefix(baseRelId),
    baseTokenSymbol: baseInc?.attributes?.symbol ?? fallbackBaseSym,
    baseTokenName: baseInc?.attributes?.name ?? fallbackBaseSym,
    quoteTokenSymbol: quoteInc?.attributes?.symbol ?? fallbackQuoteSym,
    priceUsd: parseFiniteNumber(attrs.base_token_price_usd, 0),
    fdvUsd: parseNullableNumber(attrs.fdv_usd),
    marketCapUsd: parseNullableNumber(attrs.market_cap_usd),
    reserveUsd: parseFiniteNumber(attrs.reserve_in_usd, 0),
    volume1hUsd: parseFiniteNumber(attrs.volume_usd?.h1, 0),
    volume6hUsd: parseFiniteNumber(attrs.volume_usd?.h6, 0),
    volume24hUsd: parseFiniteNumber(attrs.volume_usd?.h24, 0),
    priceChange1hPct: parseFiniteNumber(attrs.price_change_percentage?.h1, 0),
    priceChange6hPct: parseFiniteNumber(attrs.price_change_percentage?.h6, 0),
    priceChange24hPct: parseFiniteNumber(attrs.price_change_percentage?.h24, 0),
    buys24h: attrs.transactions?.h24?.buys ?? 0,
    sells24h: attrs.transactions?.h24?.sells ?? 0,
    buyers24h: attrs.transactions?.h24?.buyers ?? null,
    sellers24h: attrs.transactions?.h24?.sellers ?? null,
    buyVolume24hUsd: parseNullableNumber(attrs.buy_volume_usd?.h24),
    sellVolume24hUsd: parseNullableNumber(attrs.sell_volume_usd?.h24),
    netBuyVolume24hUsd: parseNullableNumber(attrs.net_buy_volume_usd?.h24),
    lockedLiquidityPct: parseNullableNumber(attrs.locked_liquidity_percentage),
    isRwa,
  };
}

export function normalizeMegafilterPools(
  raw: MegafilterGetResponse,
  options: { isRwa?: boolean; cohortOverride?: CohortBucket; nowMs?: number } = {},
): NormalizedPool[] {
  const includedMap = buildIncludedMap(raw.included);
  return (raw.data ?? []).map((entry) => normalizePoolItem(entry, includedMap, options));
}

export function normalizePoolDetail(
  raw: PoolGetAddressResponse,
): NormalizedPool {
  const includedMap = buildIncludedMap(raw.included);
  const item: PoolAddressItem = raw.data;
  return normalizePoolItem(item, includedMap, {});
}

export async function fetchPoolDetails(
  poolAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedPool>> {
  const endpoint = `/onchain/networks/solana/pools/${poolAddress}`;
  return executeCachedCoinGecko<PoolGetAddressResponse, NormalizedPool>({
    cacheKey: `cg:pool-detail:${poolAddress}`,
    ttlMs: CACHE_TTL_MS.POOLS_GLOBAL,
    endpoint,
    params: { network: 'solana', poolAddress, include: 'base_token,quote_token,dex' },
    fetcher: (client) =>
      client.onchain.networks.pools.getAddress(poolAddress, {
        network: 'solana',
        include: 'base_token,quote_token,dex',
        include_volume_breakdown: true,
      }),
    normalize: normalizePoolDetail,
    sdkClient,
  });
}

export async function fetchSolanaPoolsMegafilter(
  options: MegafilterQueryOptions = {},
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedPool[]>> {
  const query: MegafilterGetParams = {
    networks: 'solana',
    include: 'base_token,quote_token,dex',
    ...(options.poolCreatedHourMin !== undefined
      ? { pool_created_hour_min: options.poolCreatedHourMin }
      : {}),
    ...(options.poolCreatedHourMax !== undefined
      ? { pool_created_hour_max: options.poolCreatedHourMax }
      : {}),
    ...(options.reserveInUsdMin !== undefined
      ? { reserve_in_usd_min: options.reserveInUsdMin }
      : {}),
    ...(options.dexes ? { dexes: options.dexes } : {}),
    ...(options.checks ? { checks: options.checks } : {}),
    ...(options.quoteTokenPreset
      ? { quote_token_preset: options.quoteTokenPreset }
      : {}),
    ...(options.sort ? { sort: options.sort } : {}),
    ...(options.page !== undefined ? { page: options.page } : {}),
  };

  const isRwa = options.quoteTokenPreset === 'rwa_stock';
  const ttlMs = isRwa ? CACHE_TTL_MS.CATEGORIES_RWA : CACHE_TTL_MS.POOLS_GLOBAL;

  const cacheKey = `cg:megafilter:${JSON.stringify(query)}:${options.cohortOverride ?? ''}`;

  return executeCachedCoinGecko<MegafilterGetResponse, NormalizedPool[]>({
    cacheKey,
    ttlMs,
    endpoint: '/onchain/pools/megafilter',
    params: {
      networks: query.networks,
      include: query.include,
      pool_created_hour_min: query.pool_created_hour_min,
      pool_created_hour_max: query.pool_created_hour_max,
      reserve_in_usd_min: query.reserve_in_usd_min,
      dexes: query.dexes,
      checks: query.checks,
      quote_token_preset: query.quote_token_preset,
      sort: query.sort,
      page: query.page,
    },
    fetcher: (client) => client.onchain.pools.megafilter.get(query),
    normalize: (raw) =>
      normalizeMegafilterPools(raw, {
        isRwa,
        cohortOverride: options.cohortOverride,
      }),
    sdkClient,
  });
}

export async function fetchPoolTrades(
  poolAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedTrade[]>> {
  const endpoint = `/onchain/networks/solana/pools/${poolAddress}/trades`;
  return executeCachedCoinGecko<TradeGetResponse, NormalizedTrade[]>({
    cacheKey: `cg:trades:${poolAddress}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { network: 'solana', poolAddress },
    fetcher: (client) =>
      client.onchain.networks.pools.trades.get(poolAddress, { network: 'solana' }),
    normalize: (raw) =>
      (raw.data ?? []).map((item): NormalizedTrade => {
        const attrs = item.attributes;
        const parsedTs = Date.parse(attrs.block_timestamp);
        const kind = attrs.kind.toLowerCase() === 'sell' ? 'sell' : 'buy';
        const priceUsd =
          kind === 'buy'
            ? parseFiniteNumber(attrs.price_to_in_usd, 0)
            : parseFiniteNumber(attrs.price_from_in_usd, 0);

        return {
          txHash: attrs.tx_hash,
          timestampMs: Number.isFinite(parsedTs) ? parsedTs : 0,
          kind,
          volumeUsd: parseFiniteNumber(attrs.volume_in_usd, 0),
          priceUsd,
          traderAddress: attrs.tx_from_address,
        };
      }),
    sdkClient,
  });
}

export async function fetchPoolLiquidityEvents(
  poolAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedLiquidityEvent[]>> {
  const endpoint = `/onchain/networks/solana/pools/${poolAddress}/liquidity_events`;
  return executeCachedCoinGecko<LiquidityEventGetResponse, NormalizedLiquidityEvent[]>({
    cacheKey: `cg:liquidity:${poolAddress}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { network: 'solana', poolAddress, per_page: 50 },
    fetcher: (client) =>
      client.onchain.networks.pools.liquidityEvents.get(poolAddress, {
        network: 'solana',
        per_page: 50,
      }),
    normalize: (raw) =>
      (raw.data ?? []).map((item): NormalizedLiquidityEvent => {
        const attrs = item.attributes;
        const parsedTs = Date.parse(attrs.block_timestamp);
        return {
          txHash: attrs.tx_hash,
          timestampMs: Number.isFinite(parsedTs) ? parsedTs : 0,
          kind: attrs.kind === 'remove' ? 'remove' : 'add',
          amountUsd: parseFiniteNumber(attrs.volume_in_usd, 0),
          providerAddress: attrs.tx_from_address,
        };
      }),
    sdkClient,
  });
}

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: 'hour' | 'day' = 'hour',
  limit = 100,
  sdkClient?: Coingecko,
): Promise<
  CoinGeckoResult<{
    candles: NormalizedOhlcvCandle[];
    baseSymbol: string | null;
    quoteSymbol: string | null;
    baseAddress: string | null;
  }>
> {
  const endpoint = `/onchain/networks/solana/pools/${poolAddress}/ohlcv/${timeframe}`;
  return executeCachedCoinGecko<
    OhlcvGetTimeframeResponse,
    {
      candles: NormalizedOhlcvCandle[];
      baseSymbol: string | null;
      quoteSymbol: string | null;
      baseAddress: string | null;
    }
  >({
    cacheKey: `cg:ohlcv:${poolAddress}:${timeframe}:${limit}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { network: 'solana', poolAddress, timeframe, limit, currency: 'usd' },
    fetcher: (client) =>
      client.onchain.networks.pools.ohlcv.getTimeframe(timeframe, {
        network: 'solana',
        pool_address: poolAddress,
        aggregate: '1',
        currency: 'usd',
        limit,
      }),
    normalize: (raw) => {
      const deduped = new Map<number, NormalizedOhlcvCandle>();
      for (const row of raw.data?.attributes?.ohlcv_list ?? []) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const rawTs = Number(row[0]);
        if (!Number.isFinite(rawTs)) continue;
        const unixSec = rawTs > 1_000_000_000_000 ? Math.floor(rawTs / 1000) : Math.floor(rawTs);
        const open = Number(row[1]);
        const high = Number(row[2]);
        const low = Number(row[3]);
        const close = Number(row[4]);
        const volume = Number(row[5]);
        if (
          !Number.isFinite(open) ||
          !Number.isFinite(high) ||
          !Number.isFinite(low) ||
          !Number.isFinite(close)
        ) {
          continue;
        }
        deduped.set(unixSec, {
          time: unixSec,
          open,
          high,
          low,
          close,
          volume: Number.isFinite(volume) ? volume : 0,
        });
      }

      const candles = Array.from(deduped.values()).sort((a, b) => a.time - b.time);

      return {
        candles,
        baseSymbol: raw.meta?.base?.symbol ?? null,
        quoteSymbol: raw.meta?.quote?.symbol ?? null,
        baseAddress: raw.meta?.base?.address ?? null,
      };
    },
    sdkClient,
  });
}

export async function fetchTokenSecurityInfo(
  tokenAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedTokenSecurityInfo>> {
  const endpoint = `/onchain/networks/solana/tokens/${tokenAddress}/info`;
  return executeCachedCoinGecko<InfoGetResponse, NormalizedTokenSecurityInfo>({
    cacheKey: `cg:token-info:${tokenAddress}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { network: 'solana', tokenAddress },
    fetcher: (client) =>
      client.onchain.networks.tokens.info.get(tokenAddress, { network: 'solana' }),
    normalize: (raw) => {
      const attrs = raw.data.attributes;
      const top10Raw = attrs.holders?.distribution_percentage?.top_10;
      return {
        address: attrs.address,
        name: attrs.name,
        symbol: attrs.symbol,
        decimals: attrs.decimals,
        description: attrs.description ?? null,
        imageUrl: attrs.image_url ?? attrs.image?.small ?? null,
        coingeckoCoinId: attrs.coingecko_coin_id ?? null,
        gtScore: attrs.gt_score ?? 0,
        gtVerified: attrs.gt_verified ?? false,
        isHoneypot: attrs.is_honeypot ?? 'unknown',
        mintAuthority: attrs.mint_authority ?? null,
        freezeAuthority: attrs.freeze_authority ?? null,
        holderCount: attrs.holders?.count ?? null,
        top10HolderPct: parseNullableNumber(top10Raw),
        developerHoldingPct: parseNullableNumber(attrs.developer_holding_percentage),
        twitterHandle: attrs.twitter_handle ?? null,
        websites: attrs.websites ?? [],
      };
    },
    sdkClient,
  });
}

export async function fetchCoinCategories(
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedCategory[]>> {
  return executeCachedCoinGecko<CategoryGetResponse, NormalizedCategory[]>({
    cacheKey: 'cg:categories:market_cap_desc',
    ttlMs: CACHE_TTL_MS.CATEGORIES_RWA,
    endpoint: '/coins/categories',
    params: { order: 'market_cap_desc' },
    fetcher: (client) => client.coins.categories.get({ order: 'market_cap_desc' }),
    normalize: (raw) =>
      (raw ?? []).map((cat): NormalizedCategory => ({
        id: cat.id,
        name: cat.name,
        marketCapUsd: parseNullableNumber(cat.market_cap),
        marketCapChange24hPct: parseNullableNumber(cat.market_cap_change_24h),
        volume24hUsd: parseNullableNumber(cat.volume_24h),
        top3CoinsSymbols: cat.top_3_coins_id ?? [],
      })),
    sdkClient,
  });
}

export async function fetchGlobalMarketStats(
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedGlobalMarketStats>> {
  return executeCachedCoinGecko<GlobalGetResponse, NormalizedGlobalMarketStats>({
    cacheKey: 'cg:global',
    ttlMs: CACHE_TTL_MS.POOLS_GLOBAL,
    endpoint: '/global',
    params: {},
    fetcher: (client) => client.global.get(),
    normalize: (raw) => {
      const d = raw.data;
      return {
        activeCryptocurrencies: d.active_cryptocurrencies ?? 0,
        markets: d.markets ?? 0,
        totalMarketCapUsd: d.total_market_cap?.usd ?? 0,
        totalVolume24hUsd: d.total_volume?.usd ?? 0,
        marketCapChange24hPct: d.market_cap_change_percentage_24h_usd ?? 0,
        volumeChange24hPct: d.volume_change_percentage_24h_usd ?? 0,
        solDominancePct: d.market_cap_percentage?.sol ?? 0,
        updatedAtEpochSec: d.updated_at ?? 0,
      };
    },
    sdkClient,
  });
}

export async function fetchSolSpotPrice(
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedSolPrice>> {
  return executeCachedCoinGecko<PriceGetResponse, NormalizedSolPrice>({
    cacheKey: 'cg:simple:solana',
    ttlMs: CACHE_TTL_MS.POOLS_GLOBAL,
    endpoint: '/simple/price',
    params: { ids: 'solana', vs_currencies: 'usd' },
    fetcher: (client) =>
      client.simple.price.get({
        ids: 'solana',
        vs_currencies: 'usd',
        include_24hr_change: true,
        include_24hr_vol: true,
        include_market_cap: true,
      }),
    normalize: (raw) => {
      const sol = raw.solana ?? {};
      return {
        priceUsd: sol.usd ?? 0,
        change24hPct: sol.usd_24h_change ?? 0,
        volume24hUsd: sol.usd_24h_vol ?? 0,
        marketCapUsd: sol.usd_market_cap ?? 0,
      };
    },
    sdkClient,
  });
}

export async function fetchWalletPnl(
  walletAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedWalletPnl>> {
  const endpoint = `/onchain/wallets/${walletAddress}/pnl`;
  return executeCachedCoinGecko<PnlGetResponse, NormalizedWalletPnl>({
    cacheKey: `cg:wallet-pnl:${walletAddress}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { networks: 'solana', walletAddress },
    fetcher: (client) =>
      client.onchain.wallets.pnl.get(walletAddress, {
        networks: 'solana',
        per_page: 100,
        sort: 'realized_pnl_usd_desc',
      }),
    normalize: (raw) => {
      const attrs = raw.data.attributes;
      return {
        walletAddress: attrs.wallet_address,
        totalRealizedPnlUsd: parseFiniteNumber(attrs.total_realized_pnl_usd, 0),
        totalUnrealizedPnlUsd: parseFiniteNumber(attrs.total_unrealized_pnl_usd, 0),
        totalTokens: attrs.total_tokens ?? 0,
        tokenStats: (attrs.token_stats ?? []).map((ts) => ({
          address: ts.address,
          symbol: ts.symbol,
          name: ts.name,
          network: ts.network,
          realizedPnlUsd: parseFiniteNumber(ts.realized_pnl_usd, 0),
          unrealizedPnlUsd: parseNullableNumber(ts.unrealized_pnl_usd),
          totalBuyUsd: parseFiniteNumber(ts.total_buy_usd, 0),
          totalSellUsd: parseFiniteNumber(ts.total_sell_usd, 0),
          totalBuyCount: ts.total_buy_count ?? 0,
          totalSellCount: ts.total_sell_count ?? 0,
          avgBuyPriceUsd: parseFiniteNumber(ts.average_buy_price_usd, 0),
          avgSellPriceUsd: parseFiniteNumber(ts.average_sell_price_usd, 0),
        })),
      };
    },
    sdkClient,
  });
}

export async function fetchWalletTrades(
  walletAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedWalletTrade[]>> {
  const endpoint = `/onchain/networks/solana/wallets/${walletAddress}/trades`;
  return executeCachedCoinGecko<WalletTradeGetResponse, NormalizedWalletTrade[]>({
    cacheKey: `cg:wallet-trades:${walletAddress}`,
    ttlMs: CACHE_TTL_MS.POOL_DETAIL,
    endpoint,
    params: { network: 'solana', walletAddress, include_anomalous: true, per_page: 100 },
    fetcher: (client) =>
      client.onchain.networks.wallets.trades.get(walletAddress, {
        network: 'solana',
        include_anomalous: true,
        per_page: 100,
      }),
    normalize: (raw) =>
      (raw.data ?? []).map((item): NormalizedWalletTrade => {
        const attrs = item.attributes;
        const parsedTs = Date.parse(attrs.block_timestamp);
        return {
          txHash: attrs.tx_hash,
          timestampMs: Number.isFinite(parsedTs) ? parsedTs : 0,
          kind: attrs.kind.toLowerCase() === 'sell' ? 'sell' : 'buy',
          volumeUsd: parseFiniteNumber(attrs.volume_in_usd, 0),
          isAnomalous: Boolean(attrs.is_anomalous),
          poolAddress: attrs.pool_address,
          poolDex: attrs.pool_dex,
          fromTokenAddress: attrs.from_token_address,
          toTokenAddress: attrs.to_token_address,
          priceFromUsd: parseFiniteNumber(attrs.price_from_in_usd, 0),
          priceToUsd: parseFiniteNumber(attrs.price_to_in_usd, 0),
        };
      }),
    sdkClient,
  });
}

export async function fetchTokenPools(
  tokenAddress: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedPool[]>> {
  const endpoint = `/onchain/networks/solana/tokens/${tokenAddress}/pools`;
  return executeCachedCoinGecko<TokenPoolsGetResponse, NormalizedPool[]>({
    cacheKey: `cg:token-pools:${tokenAddress}`,
    ttlMs: CACHE_TTL_MS.POOLS_GLOBAL,
    endpoint,
    params: {
      network: 'solana',
      tokenAddress,
      include: 'base_token,quote_token,dex',
      sort: 'h24_volume_usd_liquidity_desc',
    },
    fetcher: (client) =>
      client.onchain.networks.tokens.pools.get(tokenAddress, {
        network: 'solana',
        include: 'base_token,quote_token,dex',
        sort: 'h24_volume_usd_liquidity_desc',
      }),
    normalize: (raw) => {
      const includedMap = buildIncludedMap(raw.included);
      return (raw.data ?? []).map((entry) => normalizePoolItem(entry, includedMap, {}));
    },
    sdkClient,
  });
}

export async function searchSolanaPools(
  query: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<NormalizedPool[]>> {
  const trimmed = query.trim();
  const endpoint = '/onchain/search/pools';
  return executeCachedCoinGecko<SearchPoolsGetResponse, NormalizedPool[]>({
    cacheKey: `cg:search-pools:solana:${trimmed.toLowerCase()}`,
    ttlMs: CACHE_TTL_MS.POOLS_GLOBAL,
    endpoint,
    params: {
      query: trimmed,
      network: 'solana',
      include: 'base_token,quote_token,dex',
    },
    fetcher: (client) =>
      client.onchain.search.pools.get({
        query: trimmed,
        network: 'solana',
        include: 'base_token,quote_token,dex',
      }),
    normalize: (raw) => {
      const includedMap = buildIncludedMap(raw.included);
      return (raw.data ?? [])
        .filter((entry) => {
          const netId = entry.relationships?.network?.data?.id;
          return !netId || netId === 'solana' || entry.id.startsWith('solana_');
        })
        .map((entry) => normalizePoolItem(entry, includedMap, {}));
    },
    sdkClient,
  });
}

function pickDeepestPool(pools: NormalizedPool[], symbolHint?: string): NormalizedPool | null {
  if (pools.length === 0) return null;
  let candidates = pools;
  if (symbolHint) {
    const cleanHint = symbolHint.trim().replace(/^\$/, '').toLowerCase();
    const exactMatches = pools.filter(
      (p) =>
        p.baseTokenSymbol.toLowerCase() === cleanHint &&
        p.reserveUsd > 0,
    );
    if (exactMatches.length > 0) {
      candidates = exactMatches;
    }
  }
  return [...candidates].sort((a, b) => {
    if (b.reserveUsd !== a.reserveUsd) return b.reserveUsd - a.reserveUsd;
    return b.volume24hUsd - a.volume24hUsd;
  })[0];
}

/**
 * Resolves any Solana token mint, pool address, or ticker/name into its primary
 * Solana pool address and base token mint address using CoinGecko Onchain APIs.
 */
export async function resolveSolanaPoolForTarget(
  query: string,
  sdkClient?: Coingecko,
): Promise<CoinGeckoResult<ResolvedSolanaPoolTarget>> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: 'UPSTREAM_UNAVAILABLE',
      message: 'Token mint, pool address, or ticker query is required.',
    };
  }

  if (isValidSolanaAddress(trimmed)) {
    const tokenPoolsRes = await fetchTokenPools(trimmed, sdkClient);
    if (tokenPoolsRes.ok && tokenPoolsRes.data.length > 0) {
      const best = pickDeepestPool(tokenPoolsRes.data);
      if (best) {
        return {
          ok: true,
          data: {
            poolAddress: best.poolAddress,
            mintAddress: trimmed,
            pool: best,
          },
          receipt: tokenPoolsRes.receipt,
          cacheStatus: tokenPoolsRes.cacheStatus,
        };
      }
    } else if (
      !tokenPoolsRes.ok &&
      (tokenPoolsRes.code === 'API_KEY_MISSING' || tokenPoolsRes.code === 'RATE_LIMITED')
    ) {
      return tokenPoolsRes;
    }

    const poolDetailRes = await fetchPoolDetails(trimmed, sdkClient);
    if (poolDetailRes.ok) {
      return {
        ok: true,
        data: {
          poolAddress: poolDetailRes.data.poolAddress,
          mintAddress: poolDetailRes.data.baseTokenAddress || null,
          pool: poolDetailRes.data,
        },
        receipt: poolDetailRes.receipt,
        cacheStatus: poolDetailRes.cacheStatus,
      };
    }

    return poolDetailRes;
  }

  const searchRes = await searchSolanaPools(trimmed, sdkClient);
  if (!searchRes.ok) {
    return searchRes;
  }

  const best = pickDeepestPool(searchRes.data, trimmed);
  if (!best) {
    return {
      ok: false,
      code: 'UPSTREAM_UNAVAILABLE',
      message: `No matching Solana pool found for '${trimmed}'.`,
    };
  }

  return {
    ok: true,
    data: {
      poolAddress: best.poolAddress,
      mintAddress: best.baseTokenAddress || null,
      pool: best,
    },
    receipt: searchRes.receipt,
    cacheStatus: searchRes.cacheStatus,
  };
}
