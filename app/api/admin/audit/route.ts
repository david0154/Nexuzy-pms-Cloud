import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireAdmin, store } from '../../../../lib/http.ts';
import { listAudit } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(store(), req);
    const limit = Number(req.nextUrl.searchParams.get('limit') || 100);
    return NextResponse.json({ success: true, audit: await listAudit(store(), limit) });
  } catch (err) {
    return fail(err);
  }
}
