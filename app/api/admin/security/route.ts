import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireAdmin, store } from '../../../../lib/http.ts';
import { getAdminSecurity } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { session } = await requireAdmin(store(), req);
    const security = await getAdminSecurity(store(), session);
    return NextResponse.json({ success: true, ...security });
  } catch (err) {
    return fail(err);
  }
}
