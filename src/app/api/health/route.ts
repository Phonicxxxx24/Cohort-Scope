import { getCoinGeckoEnvMode, hasCoinGeckoApiKey } from '@/lib/coingecko/client';
import { jsonNoStore } from '@/lib/api/responses';

export const dynamic = 'force-dynamic';

export async function GET() {
  return jsonNoStore({
    status: 'ok' as const,
    hasCoinGeckoKey: hasCoinGeckoApiKey(),
    envMode: getCoinGeckoEnvMode(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
}
