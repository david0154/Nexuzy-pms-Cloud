import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE, adminCookieOptions, clientIp, fail, readJsonBody, store } from '../../../../lib/http.ts';
import { loginAdmin } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const result = await loginAdmin(store(), {
      email: String(body.email || ''),
      password: String(body.password || ''),
      code: body.code ? String(body.code) : undefined,
      challenge: body.challenge ? String(body.challenge) : undefined,
      ip: clientIp(req)
    });
    if (result.mfa_required) {
      return NextResponse.json({ success: true, mfa_required: true, challenge: result.challenge });
    }
    const ttl = Math.max(60, Math.floor((new Date(result.session!.expiresAt).getTime() - Date.now()) / 1000));
    const res = NextResponse.json({ success: true, mfa_required: false, session: result.session });
    res.cookies.set(ADMIN_COOKIE, result.token!, adminCookieOptions(ttl));
    return res;
  } catch (err) {
    return fail(err);
  }
}
