import { getOverviewPayload } from '@/lib/api/overviewService';
import { httpStatusForApiStatus, jsonNoStore } from '@/lib/api/responses';

export const dynamic = 'force-dynamic';

export async function GET() {
  const payload = await getOverviewPayload();
  return jsonNoStore(payload, httpStatusForApiStatus(payload.status));
}
