import { NextResponse } from 'next/server';
import { getStore } from '../../../lib/store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  let storeOk = true;
  try {
    const store = getStore();
    await store.set('nxp:health:ping', String(Date.now()), 30);
  } catch {
    storeOk = false;
  }
  return NextResponse.json({
    status: storeOk ? 'healthy' : 'degraded',
    product: 'Nexuzy PMS Cloud',
    version: '1.0.0',
    developer: 'Nexuzy Lab',
    storage: storeOk ? 'ok' : 'failed',
    timestamp: new Date().toISOString()
  }, { status: storeOk ? 200 : 503 });
}
