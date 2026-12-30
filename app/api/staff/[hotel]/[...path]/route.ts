import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { STAFF_COOKIE, fail, hostOf, store } from '../../../../../lib/http.ts';
import { staffRequest } from '../../../../../lib/staff.ts';
import { enforceHostHotel } from '../../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handle(req: NextRequest, context: { params: Promise<{ hotel: string; path: string[] }> }) {
  try {
    const { hotel, path } = await context.params;
    await enforceHostHotel(store(), hostOf(req), hotel);
    const token = req.cookies.get(STAFF_COOKIE)?.value || '';
    if (!token) {
      return NextResponse.json({ success: false, error: 'Staff sign-in is required.', code: 'STAFF_AUTH_REQUIRED' }, { status: 401 });
    }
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
    const result = await staffRequest(store(), token, hotel, {
      method,
      path: `/api/v1/${(path || []).join('/')}`,
      query: req.nextUrl.searchParams.toString(),
      body,
      idempotencyKey: req.headers.get('idempotency-key') || undefined
    });
    const responseBody = result.body === null || result.body === undefined ? { success: false, error: 'Empty hotel response' } : result.body;
    if (typeof responseBody === 'string') {
      return new NextResponse(responseBody, { status: result.status, headers: { 'content-type': 'application/json' } });
    }
    return NextResponse.json(responseBody, { status: result.status });
  } catch (err) {
    return fail(err);
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
