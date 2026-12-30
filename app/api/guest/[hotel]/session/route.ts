import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, hostOf, store } from '../../../../../lib/http.ts';
import { guestSessionState } from '../../../../../lib/relay.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const token = req.headers.get('x-guest-session') || req.nextUrl.searchParams.get('token') || '';
    const state = await guestSessionState(store(), hotel, token);
    return NextResponse.json({
      success: true,
      active: state.active,
      state: state.state,
      expires_at: state.expires_at || null
    });
  } catch (err) {
    return fail(err);
  }
}
