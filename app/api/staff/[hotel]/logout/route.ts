import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { STAFF_COOKIE, fail, store } from '../../../../../lib/http.ts';
import { staffLogout } from '../../../../../lib/staff.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: Promise<{ hotel: string }> }) {
  try {
    const { hotel } = await context.params;
    const token = req.cookies.get(STAFF_COOKIE)?.value || '';
    await staffLogout(store(), token, hotel);
    const res = NextResponse.json({ success: true });
    res.cookies.set(STAFF_COOKIE, '', { httpOnly: true, path: '/', maxAge: 0 });
    return res;
  } catch (err) {
    return fail(err);
  }
}
