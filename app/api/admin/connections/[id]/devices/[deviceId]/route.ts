import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../../../../lib/http.ts';
import { revokeDevice, rotateDeviceCredentials } from '../../../../../../../lib/connections.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string; deviceId: string }> }
) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const { id, deviceId } = await context.params;
    const body = await readJsonBody(req);
    const action = String(body.action || 'rotate');
    const reauthToken = String(req.headers.get('x-nxp-reauth') || body.reauth_token || '');
    if (action === 'revoke') {
      await revokeDevice(store(), session, id, deviceId, reauthToken);
      return NextResponse.json({ success: true });
    }
    if (action === 'rotate') {
      const result = await rotateDeviceCredentials(store(), session, id, deviceId, reauthToken);
      return NextResponse.json({ success: true, ...result });
    }
    return NextResponse.json({ success: false, error: 'Unknown device action.' }, { status: 400 });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string; deviceId: string }> }
) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const { id, deviceId } = await context.params;
    const reauthToken = String(req.headers.get('x-nxp-reauth') || req.nextUrl.searchParams.get('reauth_token') || '');
    await revokeDevice(store(), session, id, deviceId, reauthToken);
    return NextResponse.json({ success: true });
  } catch (err) {
    return fail(err);
  }
}
