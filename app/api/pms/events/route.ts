import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireDevice, store } from '../../../../lib/http.ts';
import { pushEvents } from '../../../../lib/relay.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { connection, body } = await requireDevice(store(), req, 'POST');
    const events = Array.isArray(body.events) ? body.events as Array<Record<string, unknown>> : [];
    const accepted = await pushEvents(store(), connection.id, events);
    return NextResponse.json({ success: true, accepted });
  } catch (err) {
    return fail(err);
  }
}
