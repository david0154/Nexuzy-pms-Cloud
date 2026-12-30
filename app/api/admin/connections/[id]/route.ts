import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../../lib/http.ts';
import {
  connectionHealth,
  getConnection,
  rotateEnrollmentSecret,
  setConnectionStatus
} from '../../../../../lib/connections.ts';
import { guestBaseUrlForConnection, listDomains } from '../../../../../lib/domains.ts';
import { listActiveStaffClients } from '../../../../../lib/staff.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdmin(store(), req);
    const { id } = await context.params;
    const connection = await getConnection(store(), id);
    if (!connection) return NextResponse.json({ success: false, error: 'Hotel connection was not found.' }, { status: 404 });
    return NextResponse.json({
      success: true,
      connection: {
        ...connection,
        enrollment: { expiresAt: connection.enrollment.expiresAt, usedAt: connection.enrollment.usedAt || null },
        health: await connectionHealth(store(), connection),
        guest_base_url: await guestBaseUrlForConnection(store(), id),
        active_clients: await listActiveStaffClients(store(), id),
        domains: await listDomains(store(), id)
      }
    });
  } catch (err) {
    return fail(err);
  }
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const { id } = await context.params;
    const body = await readJsonBody(req);
    const action = String(body.action || '');
    const reauthToken = String(req.headers.get('x-nxp-reauth') || body.reauth_token || '');
    if (action === 'rotate_enrollment') {
      const result = await rotateEnrollmentSecret(store(), session, id, reauthToken);
      return NextResponse.json({ success: true, ...result });
    }
    if (!['approve', 'suspend', 'resume', 'revoke'].includes(action)) {
      return NextResponse.json({ success: false, error: 'Unknown connection action.' }, { status: 400 });
    }
    const connection = await setConnectionStatus(store(), session, id, action as 'approve' | 'suspend' | 'resume' | 'revoke', reauthToken);
    return NextResponse.json({ success: true, connection });
  } catch (err) {
    return fail(err);
  }
}
