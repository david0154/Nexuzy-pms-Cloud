import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, hostOf, store } from '../../../../../lib/http.ts';
import { guestBrandingOnCloud } from '../../../../../lib/relay.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';
import { normalizeBranding } from '../../../../../lib/branding.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const token = req.headers.get('x-guest-session') || req.nextUrl.searchParams.get('token') || '';
    const body = await guestBrandingOnCloud(store(), hotel, token);
    return NextResponse.json({ success: true, branding: normalizeBranding(body) });
  } catch (err) {
    return fail(err);
  }
}
