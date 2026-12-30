import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { clientIp, fail, readJsonBody, store } from '../../../../lib/http.ts';
import { enrollDevice } from '../../../../lib/connections.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await readJsonBody(req);
    const result = await enrollDevice(store(), {
      connectionId: String(body.connection_id || ''),
      enrollmentSecret: String(body.enrollment_secret || ''),
      deviceName: body.device_name ? String(body.device_name) : undefined,
      agentVersion: body.agent_version ? String(body.agent_version) : undefined,
      ip: clientIp(req)
    });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    return fail(err);
  }
}
