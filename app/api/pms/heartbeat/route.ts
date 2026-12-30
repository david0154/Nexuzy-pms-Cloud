import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clientIp, fail, requireDevice, store } from '../../../../lib/http.ts';
import { connectionHealth, heartbeatDevice } from '../../../../lib/connections.ts';
import { guestBaseUrlForConnection, listDomains } from '../../../../lib/domains.ts';
import { listActiveStaffClients } from '../../../../lib/staff.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { connection, device, body } = await requireDevice(store(), req, 'POST');
    await heartbeatDevice(store(), connection, device, {
      agentVersion: body.agent_version ? String(body.agent_version) : undefined,
      ip: clientIp(req),
      info: body.info && typeof body.info === 'object' ? body.info as Record<string, unknown> : undefined
    });
    const health = await connectionHealth(store(), connection);
    return NextResponse.json({
      success: true,
      connection_status: connection.status,
      guest_base_url: await guestBaseUrlForConnection(store(), connection.id),
      domains: (await listDomains(store(), connection.id)).filter((d) => d.status === 'active').map((d) => ({ hostname: d.hostname, type: d.type })),
      active_clients: await listActiveStaffClients(store(), connection.id),
      health,
      server_time: new Date().toISOString()
    });
  } catch (err) {
    return fail(err);
  }
}
