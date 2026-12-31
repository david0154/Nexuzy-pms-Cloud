import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../../lib/http.ts';
import { enableTotp, markAdminSessionMfa } from '../../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const activeStore = store();
    const { session, token } = await requireAdmin(activeStore, req);
    const body = await readJsonBody(req);
    const result = await enableTotp(activeStore, session, String(body.code || ''));
    await markAdminSessionMfa(activeStore, token, true);
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return fail(err);
  }
}
