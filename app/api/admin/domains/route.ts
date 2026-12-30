import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../lib/http.ts';
import { addDomain, listDomains } from '../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(store(), req);
    const connectionId = req.nextUrl.searchParams.get('connection') || undefined;
    return NextResponse.json({ success: true, domains: await listDomains(store(), connectionId) });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const body = await readJsonBody(req);
    const domain = await addDomain(store(), session, {
      connectionId: String(body.connection_id || ''),
      hostname: String(body.hostname || ''),
      type: body.type === 'pms' ? 'pms' : 'guest'
    });
    return NextResponse.json({ success: true, domain }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
