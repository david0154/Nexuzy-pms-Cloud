import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, readJsonBody, requireAdmin, store } from '../../../../lib/http.ts';
import { connectionHealth, createConnection, listConnections } from '../../../../lib/connections.ts';
import { guestBaseUrlForConnection } from '../../../../lib/domains.ts';
import { listActiveStaffClients } from '../../../../lib/staff.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    await requireAdmin(store(), req);
    const connections = await listConnections(store());
    const rows = [];
    for (const connection of connections) {
      rows.push({
        ...connection,
        enrollment: {
          expiresAt: connection.enrollment.expiresAt,
          usedAt: connection.enrollment.usedAt || null
        },
        health: await connectionHealth(store(), connection),
        guest_base_url: await guestBaseUrlForConnection(store(), connection.id),
        active_clients: await listActiveStaffClients(store(), connection.id)
      });
    }
    return NextResponse.json({ success: true, connections: rows });
  } catch (err) {
    return fail(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { session } = await requireAdmin(store(), req, ['owner', 'operator']);
    const body = await readJsonBody(req);
    const reauthToken = String(req.headers.get('x-nxp-reauth') || body.reauth_token || '');
    const result = await createConnection(store(), session, {
      name: String(body.name || ''),
      hotelCode: body.hotel_code ? String(body.hotel_code) : undefined,
      reauthToken
    });
    return NextResponse.json({
      success: true,
      connection: result.connection,
      enrollment_secret: result.enrollment_secret,
      enrollment_expires_at: result.enrollment_expires_at
    }, { status: 201 });
  } catch (err) {
    return fail(err);
  }
}
