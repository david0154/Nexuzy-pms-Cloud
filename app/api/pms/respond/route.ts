import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireDevice, store } from '../../../../lib/http.ts';
import { respondRelay } from '../../../../lib/relay.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { connection, body } = await requireDevice(store(), req, 'POST');
    await respondRelay(store(), connection, {
      requestId: String(body.request_id || ''),
      status: Number(body.status || 502),
      body: body.body === undefined ? null : body.body,
      headers: body.headers && typeof body.headers === 'object' ? body.headers as Record<string, string> : {}
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    return fail(err);
  }
}
