import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE, adminCookieOptions, fail, readJsonBody, store } from '../../../../lib/http.ts';
import { getAdminSetupStatus, setupAdmin } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const status = await getAdminSetupStatus(store());
    return NextResponse.json({ success: true, ...status });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const result = await setupAdmin(store(), {
      email: String(body.email || ''),
      password: String(body.password || '')
    });
    const ttl = Math.max(60, Math.floor((new Date(result.session.expiresAt).getTime() - Date.now()) / 1000));
    const res = NextResponse.json({ success: true, mfa_required: false, session: result.session });
    res.cookies.set(ADMIN_COOKIE, result.token, adminCookieOptions(ttl));
    return res;
  } catch (err) {
    return fail(err);
  }
}
