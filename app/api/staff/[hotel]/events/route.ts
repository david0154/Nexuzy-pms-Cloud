import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { STAFF_COOKIE, fail, hostOf, store } from '../../../../../lib/http.ts';
import { staffEvents } from '../../../../../lib/staff.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const token = req.cookies.get(STAFF_COOKIE)?.value || '';
    const since = Number(req.nextUrl.searchParams.get('since') || 0) || 0;
    const events = await staffEvents(store(), token, hotel, since);
    return NextResponse.json({ success: true, events });
  } catch (err) {
    return fail(err);
  }
}
