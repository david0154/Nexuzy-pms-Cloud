import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clientIp, fail, hostOf, store } from '../../../../../lib/http.ts';
import { guestRequestOnCloud, guestSessionState } from '../../../../../lib/relay.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';
import { HttpError } from '../../../../../lib/errors.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(req: NextRequest, context: { params: Promise<{ hotel: string; path: string[] }> }) {
  try {
    const { hotel, path } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const token = String(req.headers.get('x-guest-session') || req.nextUrl.searchParams.get('token') || '');
    const method = req.method.toUpperCase();
    let body: unknown = undefined;
    if (!['GET', 'HEAD'].includes(method)) {
      const raw = await req.text();
      if (raw) {
        try {
          body = JSON.parse(raw);
        } catch {
          return NextResponse.json({ success: false, error: 'Request body must be valid JSON.' }, { status: 400 });
        }
      }
    }
    const queryParams = new URLSearchParams(req.nextUrl.searchParams);
    queryParams.delete('token');
    const result = await guestRequestOnCloud(store(), hotel, {
      method,
      suffix: (path || []).join('/'),
      token,
      body,
      query: queryParams.toString()
    });
    const responseBody = result.body === null || result.body === undefined ? { success: false, error: 'Empty hotel response' } : result.body;
    return NextResponse.json(responseBody, { status: result.status });
  } catch (err) {
    if (err instanceof HttpError && err.code === 'GUEST_SESSION_ENDED') {
      return NextResponse.json({
        success: false,
        error: err.message,
        code: 'GUEST_SESSION_ENDED',
        session_state: 'expired'
      }, { status: 401 });
    }
    return fail(err);
  }
}

export const GET = handle;
export const POST = handle;
