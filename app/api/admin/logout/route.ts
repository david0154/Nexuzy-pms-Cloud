import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { ADMIN_COOKIE, adminTokenFromRequest, fail, store } from '../../../../lib/http.ts';
import { logoutAdmin } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    await logoutAdmin(store(), adminTokenFromRequest(req));
    const res = NextResponse.json({ success: true });
    res.cookies.set(ADMIN_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    return res;
  } catch (err) {
    return fail(err);
  }
}
