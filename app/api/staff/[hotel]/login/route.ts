import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import {
  STAFF_COOKIE,
  clientIp,
  fail,
  hostOf,
  readJsonBody,
  staffCookieOptions,
  store
} from '../../../../../lib/http.ts';
import { staffLogin } from '../../../../../lib/staff.ts';
import { resolveStaffHotelId } from '../../../../../lib/connections.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    const hotelId = await resolveStaffHotelId(store(), hotel);
    if (!hotelId) return NextResponse.json({ success: false, error: 'Hotel Login ID was not found. Check the six-digit ID and try again.' }, { status: 404 });
    await enforceHostHotel(store(), hostOf(req), hotelId);
    const body = await readJsonBody(req);
    const result = await staffLogin(store(), hotelId, {
      username: String(body.username || ''),
      password: String(body.password || ''),
      ip: clientIp(req)
    });
    const ttl = Math.max(60, Math.floor((new Date(result.expires_at).getTime() - Date.now()) / 1000));
    const res = NextResponse.json({ success: true, connection_id: hotelId, user: result.user, expires_at: result.expires_at });
    res.cookies.set(STAFF_COOKIE, result.token, staffCookieOptions(ttl));
    return res;
  } catch (err) {
    return fail(err);
  }
}
