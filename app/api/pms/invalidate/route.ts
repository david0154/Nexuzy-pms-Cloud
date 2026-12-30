import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireDevice, store } from '../../../../lib/http.ts';
import { invalidateStayOnCloud } from '../../../../lib/relay.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { connection, body } = await requireDevice(store(), req, 'POST');
    const stayIds = Array.isArray(body.stay_ids)
      ? body.stay_ids.map(String)
      : [String(body.stay_id || '')];
    let count = 0;
    for (const stayId of stayIds) {
      if (!stayId) continue;
      await invalidateStayOnCloud(store(), connection.id, stayId, String(body.reason || 'checked_out'));
      count += 1;
    }
    return NextResponse.json({ success: true, invalidated: count });
  } catch (err) {
    return fail(err);
  }
}
