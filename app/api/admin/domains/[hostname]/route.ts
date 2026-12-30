import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../../lib/http.ts';
import { activateDomain, domainHealth, getDomain, revokeDomain, verifyDomain } from '../../../../../lib/domains.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ hostname: string }> }) {
  try {
    await requireAdmin(store(), req);
    const { hostname } = await context.params;
    const domain = await getDomain(store(), hostname);
    if (!domain) return NextResponse.json({ success: false, error: 'Domain was not found.' }, { status: 404 });
    return NextResponse.json({ success: true, domain, health: await domainHealth(domain.hostname) });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest, context: { params: Promise<{ hostname: string }> }) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const { hostname } = await context.params;
    const body = await readJsonBody(req);
    const action = String(body.action || 'verify');
    if (action === 'verify') {
      const domain = await verifyDomain(store(), session, hostname);
      return NextResponse.json({ success: true, domain });
    }
    if (action === 'activate') {
      const domain = await activateDomain(store(), session, hostname);
      return NextResponse.json({ success: true, domain });
    }
    if (action === 'revoke') {
      const reauthToken = String(req.headers.get('x-nxp-reauth') || body.reauth_token || '');
      const domain = await revokeDomain(store(), session, hostname, reauthToken);
      return NextResponse.json({ success: true, domain });
    }
    return NextResponse.json({ success: false, error: 'Unknown domain action.' }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(req: NextRequest, context: { params: Promise<{ hostname: string }> }) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const { hostname } = await context.params;
    const reauthToken = String(req.headers.get('x-nxp-reauth') || req.nextUrl.searchParams.get('reauth_token') || '');
    const domain = await revokeDomain(store(), session, hostname, reauthToken);
    return NextResponse.json({ success: true, domain });
  } catch (err) {
    return fail(err);
  }
}
