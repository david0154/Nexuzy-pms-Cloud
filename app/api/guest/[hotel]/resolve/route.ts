import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, hostOf, readJsonBody, store } from '../../../../../lib/http.ts';
import { resolveGuestOnCloud } from '../../../../../lib/relay.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';
import { PLATFORM_BRANDING } from '../../../../../lib/branding.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const body = await readJsonBody(req);
    const result = await resolveGuestOnCloud(store(), hotel, String(body.qr_token || body.token || ''));
    return NextResponse.json({ success: true, ...result, platform_branding: PLATFORM_BRANDING });
  } catch (err) {
    return fail(err);
  }
}
