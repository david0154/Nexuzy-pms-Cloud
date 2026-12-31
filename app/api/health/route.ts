import { NextResponse } from 'next/server';
import { signingPepperStatus } from '../../../lib/crypto.ts';
import { getStore, storageInfo } from '../../../lib/store.ts';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const info = storageInfo();
  const pepper = signingPepperStatus();
  let storeOk = true;
  try {
    const store = getStore();
    await store.set('nxp:health:ping', String(Date.now()), 30);
  } catch {
    storeOk = false;
  }
  const healthy = storeOk && info.persistent && pepper.available;
  const warnings = [
    !info.persistent ? info.warning : '',
    !pepper.available
      ? 'CLOUD_SIGNING_PEPPER is missing. Set one stable random value in the deployment environment and apply it to every Cloud API instance.'
      : ''
  ].filter(Boolean);
  return NextResponse.json({
    status: healthy ? 'healthy' : 'degraded',
    product: 'Nexuzy PMS Cloud',
    version: '1.1.1',
    developer: 'Nexuzy Lab',
    storage: storeOk ? 'ok' : 'failed',
    storage_mode: info.mode,
    storage_persistent: info.persistent,
    storage_warning: !info.persistent ? info.warning || null : null,
    signing_pepper_available: pepper.available,
    signing_pepper_mode: pepper.mode,
    signing_pepper_warning: !pepper.available
      ? 'CLOUD_SIGNING_PEPPER is missing. Set one stable random value for every Cloud API instance.'
      : null,
    warnings,
    hotel_data_stored: false,
    timestamp: new Date().toISOString()
  }, { status: healthy ? 200 : 503 });
}
