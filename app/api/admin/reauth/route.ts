import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../lib/http.ts';
import { issueReauth } from '../../../../lib/security.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { session } = await requireAdmin(store(), req);
    const body = await readJsonBody(req);
    const result = await issueReauth(store(), session, {
      password: String(body.password || ''),
      code: String(body.code || '')
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return fail(err);
  }
}
