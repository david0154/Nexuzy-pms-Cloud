import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fail, requireDevice, store } from '../../../../lib/http.ts';
import { pollRelay } from '../../../../lib/relay.ts';
import { guestBaseUrlForConnection, listDomains } from '../../../../lib/domains.ts';
import { listActiveStaffClients } from '../../../../lib/staff.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { connection } = await requireDevice(store(), req, 'POST');
    const requests = await pollRelay(store(), connection.id);
    return NextResponse.json({
      success: true,
      requests,
      directives: {
        guest_base_url: await guestBaseUrlForConnection(store(), connection.id),
        domains: (await listDomains(store(), connection.id)).filter((d) => d.status === 'active').map((d) => ({ hostname: d.hostname, type: d.type })),
        active_clients: await listActiveStaffClients(store(), connection.id)
      }
    });
  } catch (err) {
    return fail(err);
  }
}
