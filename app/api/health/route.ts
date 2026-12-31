import { NextResponse } from 'next/server';
import { getStore, storageInfo } from '../../../lib/store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const info = storageInfo();
  let storeOk = true;
  try {
    const store = getStore();
    await store.set('nxp:health:ping', String(Date.now()), 30);
  } catch {
    storeOk = false;
  }
  const healthy = storeOk && info.persistent;
  return NextResponse.json({
    status: healthy ? 'healthy' : 'degraded',
    product: 'Nexuzy PMS Cloud',
    version: '1.1.1',
    developer: 'Nexuzy Lab',
    storage: storeOk ? 'ok' : 'failed',
    storage_mode: info.mode,
    storage_persistent: info.persistent,
    storage_warning: info.warning || null,
    hotel_data_stored: false,
    timestamp: new Date().toISOString()
  }, { status: healthy ? 200 : 503 });
}
