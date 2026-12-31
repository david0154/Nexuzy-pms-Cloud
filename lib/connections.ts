import { randomInt } from 'node:crypto';
import type { AdminSession, DeviceRecord, HotelConnection, KeyValueStore } from './types.ts';
import { HttpError } from './errors.ts';
import {
  hashSecret,
  openSecret,
  randomId,
  randomToken,
  safeEqualHex,
  sealSecret,
  verifyDeviceSignature
} from './crypto.ts';
import { PREFIX, audit, requireReauth, requireRole } from './security.ts';
import { readJson, writeJson } from './store.ts';

const CONNECTION_INDEX = `${PREFIX}conn:index`;
const ENROLLMENT_TTL_HOURS = 24;

export async function getConnection(store: KeyValueStore, id: string): Promise<HotelConnection | null> {
  return readJson<HotelConnection>(store, `${PREFIX}conn:${id}`);
}

export async function saveConnection(store: KeyValueStore, connection: HotelConnection): Promise<void> {
  connection.updatedAt = new Date().toISOString();
  await writeJson(store, `${PREFIX}conn:${connection.id}`, connection, 180 * 24 * 3600);
  for (const device of connection.devices || []) {
    await store.set(`${PREFIX}device:${device.id}`, connection.id);
  }
}

export async function listConnections(store: KeyValueStore): Promise<HotelConnection[]> {
  const index = (await readJson<string[]>(store, CONNECTION_INDEX)) || [];
  const out: HotelConnection[] = [];
  for (const id of index) {
    const connection = await getConnection(store, id);
    if (connection) out.push(connection);
  }
  const used = new Set(out.flatMap((item) => [item.staffCode, /^\d{6}$/.test(item.hotelCode || '') ? item.hotelCode : undefined]).filter((value): value is string => Boolean(value)));
  for (const connection of out) {
    if (connection.staffCode) continue;
    let code = '';
    do { code = String(randomInt(100000, 1000000)); } while (used.has(code));
    used.add(code);
    connection.staffCode = code;
    await saveConnection(store, connection);
  }
  return out;
}

export async function resolveStaffHotelId(store: KeyValueStore, identifier: string): Promise<string | null> {
  const value = String(identifier || '').trim();
  if (!value) return null;
  const direct = await getConnection(store, value);
  if (direct) return direct.id;
  if (!/^[0-9]{6}$/.test(value)) return null;
  const matches = (await listConnections(store)).filter((item) => item.staffCode === value || (!item.staffCode && item.hotelCode === value));
  if (matches.length > 1) throw new HttpError(409, 'This six-digit Hotel Login ID is assigned more than once. Contact the cloud administrator.');
  return matches[0]?.id || null;
}

function addToIndex(store: KeyValueStore, id: string): Promise<void> {
  return (async () => {
    const index = (await readJson<string[]>(store, CONNECTION_INDEX)) || [];
    if (!index.includes(id)) index.push(id);
    await writeJson(store, CONNECTION_INDEX, index, 400 * 24 * 3600);
  })();
}

export async function createConnection(
  store: KeyValueStore,
  admin: AdminSession,
  input: { name: string; hotelCode?: string; reauthToken?: string }
): Promise<{ connection: HotelConnection; enrollment_secret: string; enrollment_expires_at: string }> {
  requireRole(admin, ['owner', 'operator']);
  await requireReauth(store, admin, input.reauthToken);
  const name = String(input.name || '').trim();
  if (name.length < 2) throw new HttpError(400, 'Enter the hotel name for this connection.');
  const id = randomId('nxh');
  const existingConnections = await listConnections(store);
  const usedStaffCodes = new Set(existingConnections.flatMap((item) => [item.staffCode, /^[0-9]{6}$/.test(item.hotelCode || '') ? item.hotelCode : undefined]).filter((value): value is string => Boolean(value)));
  let staffCode = '';
  do { staffCode = String(randomInt(100000, 1000000)); } while (usedStaffCodes.has(staffCode));
  const enrollmentSecret = `nxes_${randomToken(32)}`;
  const now = Date.now();
  const expiresAt = new Date(now + ENROLLMENT_TTL_HOURS * 3600 * 1000).toISOString();
  const connection: HotelConnection = {
    id,
    name: name.slice(0, 120),
    hotelCode: input.hotelCode ? String(input.hotelCode).trim().slice(0, 40) : undefined,
    staffCode,
    status: 'pending',
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    enrollment: { secretHash: hashSecret(enrollmentSecret), expiresAt }
  };
  await saveConnection(store, connection);
  await addToIndex(store, id);
  await audit(store, { actor: admin.email, action: 'connection.create', target: id, details: { name: connection.name } });
  return { connection, enrollment_secret: enrollmentSecret, enrollment_expires_at: expiresAt };
}

export async function setConnectionStatus(
  store: KeyValueStore,
  admin: AdminSession,
  id: string,
  action: 'approve' | 'suspend' | 'resume' | 'revoke',
  reauthToken?: string
): Promise<HotelConnection> {
  requireRole(admin, ['owner', 'operator']);
  const connection = await getConnection(store, id);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  if (action === 'approve') {
    if (connection.status === 'revoked') throw new HttpError(409, 'A revoked connection cannot be approved again. Create a new connection.');
    connection.status = 'active';
    connection.approvedAt = connection.approvedAt || new Date().toISOString();
  } else if (action === 'suspend') {
    if (connection.status === 'revoked') throw new HttpError(409, 'The connection is already revoked.');
    connection.status = 'suspended';
    connection.suspendedAt = new Date().toISOString();
  } else if (action === 'resume') {
    if (connection.status !== 'suspended') throw new HttpError(409, 'Only a suspended connection can be resumed.');
    connection.status = 'active';
    connection.suspendedAt = undefined;
  } else if (action === 'revoke') {
    await requireReauth(store, admin, reauthToken);
    connection.status = 'revoked';
    connection.revokedAt = new Date().toISOString();
    for (const device of connection.devices || []) {
      device.status = 'revoked';
      await store.del(`${PREFIX}device:${device.id}`);
    }
    await clearConnectionTransientState(store, connection.id);
  }
  await saveConnection(store, connection);
  await audit(store, { actor: admin.email, action: `connection.${action}`, target: id });
  return connection;
}

export async function rotateEnrollmentSecret(
  store: KeyValueStore,
  admin: AdminSession,
  id: string,
  reauthToken?: string
): Promise<{ enrollment_secret: string; enrollment_expires_at: string }> {
  requireRole(admin, ['owner', 'operator']);
  await requireReauth(store, admin, reauthToken);
  const connection = await getConnection(store, id);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  if (connection.status === 'revoked') throw new HttpError(409, 'A revoked connection cannot get a new secret.');
  const secret = `nxes_${randomToken(32)}`;
  connection.enrollment = {
    secretHash: hashSecret(secret),
    expiresAt: new Date(Date.now() + ENROLLMENT_TTL_HOURS * 3600 * 1000).toISOString()
  };
  await saveConnection(store, connection);
  await audit(store, { actor: admin.email, action: 'connection.rotate_enrollment', target: id });
  return { enrollment_secret: secret, enrollment_expires_at: connection.enrollment.expiresAt };
}

export async function enrollDevice(
  store: KeyValueStore,
  input: { connectionId: string; enrollmentSecret: string; deviceName?: string; agentVersion?: string; ip?: string }
): Promise<{
  connection_id: string;
  device_id: string;
  device_secret: string;
  hotel_name: string;
  guest_base_url: string;
  cloud_api_base: string;
  heartbeat_seconds: number;
  poll_seconds: number;
}> {
  const connectionId = String(input.connectionId || '').trim();
  const secret = String(input.enrollmentSecret || '').trim();
  await checkRateLimitEnroll(store, input.ip || 'local');
  const connection = await getConnection(store, connectionId);
  if (!connection) throw new HttpError(401, 'Enrollment credentials are not valid.', 'ENROLLMENT_INVALID');
  if (connection.status !== 'active') {
    throw new HttpError(403, 'This hotel connection is not active. Ask Nexuzy Lab to approve it.', 'CONNECTION_INACTIVE');
  }
  if (connection.enrollment.usedAt) throw new HttpError(401, 'This enrollment secret was already used.', 'ENROLLMENT_USED');
  if (new Date(connection.enrollment.expiresAt).getTime() <= Date.now()) {
    throw new HttpError(401, 'This enrollment secret has expired.', 'ENROLLMENT_EXPIRED');
  }
  if (!safeEqualHex(hashSecret(secret), connection.enrollment.secretHash)) {
    throw new HttpError(401, 'Enrollment credentials are not valid.', 'ENROLLMENT_INVALID');
  }

  const deviceId = randomId('nxd');
  const deviceSecret = `nxds_${randomToken(32)}`;
  const device: DeviceRecord = {
    id: deviceId,
    name: String(input.deviceName || 'Hotel PMS computer').slice(0, 100),
    secretHash: hashSecret(deviceSecret),
    secretEnc: sealSecret(deviceSecret),
    status: 'active',
    createdAt: new Date().toISOString(),
    lastIp: input.ip || undefined,
    agentVersion: input.agentVersion ? String(input.agentVersion).slice(0, 40) : undefined
  };
  connection.enrollment.usedAt = new Date().toISOString();
  connection.devices = [...(connection.devices || []), device];
  await saveConnection(store, connection);
  await audit(store, {
    actor: `device:${deviceId}`,
    action: 'device.enroll',
    target: connection.id,
    details: { device: device.name }
  });

  const { guestBaseUrlForConnection } = await import('./domains.ts');
  return {
    connection_id: connection.id,
    device_id: deviceId,
    device_secret: deviceSecret,
    hotel_name: connection.name,
    guest_base_url: await guestBaseUrlForConnection(store, connection.id),
    cloud_api_base: (process.env.CLOUD_API_BASE || 'http://localhost:3000').replace(/\/+$/, ''),
    heartbeat_seconds: 30,
    poll_seconds: 2
  };
}

async function checkRateLimitEnroll(store: KeyValueStore, ip: string): Promise<void> {
  const { checkRateLimit } = await import('./security.ts');
  await checkRateLimit(store, `enroll:${ip}`, 20, 300);
}

export async function authenticateDevice(
  store: KeyValueStore,
  input: { headers: Record<string, string | undefined>; method: string; path: string; body: string }
): Promise<{ connection: HotelConnection; device: DeviceRecord }> {
  const deviceId = String(input.headers['x-nxp-device-id'] || '').trim();
  const timestamp = String(input.headers['x-nxp-timestamp'] || '').trim();
  const nonce = String(input.headers['x-nxp-nonce'] || '').trim();
  const signature = String(input.headers['x-nxp-signature'] || '').trim();
  if (!deviceId || !timestamp || !nonce || !signature) {
    throw new HttpError(401, 'Device signature headers are missing.', 'DEVICE_AUTH_REQUIRED');
  }
  const numericTs = Number(timestamp);
  if (!Number.isFinite(numericTs) || Math.abs(Date.now() - numericTs) > 5 * 60 * 1000) {
    throw new HttpError(401, 'Device request timestamp is outside the allowed window.', 'DEVICE_CLOCK');
  }
  const connectionId = await store.get(`${PREFIX}device:${deviceId}`);
  if (!connectionId) throw new HttpError(401, 'Device is not registered.', 'DEVICE_UNKNOWN');
  const connection = await getConnection(store, connectionId);
  if (!connection) throw new HttpError(401, 'Device is not registered.', 'DEVICE_UNKNOWN');
  if (connection.status !== 'active') throw new HttpError(403, 'This hotel connection is not active.', 'CONNECTION_INACTIVE');
  const device = (connection.devices || []).find((item) => item.id === deviceId);
  if (!device || device.status !== 'active') throw new HttpError(401, 'Device was revoked or rotated.', 'DEVICE_REVOKED');

  const nonceKey = `${PREFIX}nonce:${deviceId}:${nonce}`;
  if (await store.get(nonceKey)) throw new HttpError(401, 'Repeated device request nonce.', 'REPLAY');
  const deviceSecret = openSecret(device.secretEnc || '');
  const valid = Boolean(deviceSecret) && verifyDeviceSignature({
    secret: deviceSecret,
    method: input.method,
    path: input.path,
    timestamp,
    nonce,
    body: input.body,
    signature
  });
  if (!valid) throw new HttpError(401, 'Device signature is not valid.', 'DEVICE_SIGNATURE');
  await store.set(nonceKey, '1', 600);
  return { connection, device };
}

export async function heartbeatDevice(
  store: KeyValueStore,
  connection: HotelConnection,
  device: DeviceRecord,
  input: { agentVersion?: string; ip?: string; info?: Record<string, unknown> }
): Promise<HotelConnection> {
  device.lastHeartbeat = new Date().toISOString();
  device.lastIp = input.ip || device.lastIp;
  if (input.agentVersion) device.agentVersion = String(input.agentVersion).slice(0, 40);
  await saveConnection(store, connection);
  return connection;
}

export async function rotateDeviceCredentials(
  store: KeyValueStore,
  admin: AdminSession,
  connectionId: string,
  deviceId: string,
  reauthToken?: string
): Promise<{ device_id: string; device_secret: string }> {
  requireRole(admin, ['owner', 'operator']);
  await requireReauth(store, admin, reauthToken);
  const connection = await getConnection(store, connectionId);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  const device = (connection.devices || []).find((item) => item.id === deviceId);
  if (!device) throw new HttpError(404, 'Device was not found.');
  const secret = `nxds_${randomToken(32)}`;
  device.secretHash = hashSecret(secret);
  device.secretEnc = sealSecret(secret);
  device.rotatedAt = new Date().toISOString();
  device.status = 'active';
  await saveConnection(store, connection);
  await audit(store, { actor: admin.email, action: 'device.rotate', target: `${connectionId}/${deviceId}` });
  return { device_id: device.id, device_secret: secret };
}

export async function revokeDevice(
  store: KeyValueStore,
  admin: AdminSession,
  connectionId: string,
  deviceId: string,
  reauthToken?: string
): Promise<void> {
  requireRole(admin, ['owner', 'operator']);
  await requireReauth(store, admin, reauthToken);
  const connection = await getConnection(store, connectionId);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  const device = (connection.devices || []).find((item) => item.id === deviceId);
  if (!device) throw new HttpError(404, 'Device was not found.');
  device.status = 'revoked';
  await saveConnection(store, connection);
  await store.del(`${PREFIX}device:${device.id}`);
  await clearConnectionTransientState(store, connection.id);
  await audit(store, { actor: admin.email, action: 'device.revoke', target: `${connectionId}/${deviceId}` });
}

export async function clearConnectionTransientState(store: KeyValueStore, connectionId: string): Promise<void> {
  const prefixes = [
    `${PREFIX}relay:${connectionId}:`,
    `${PREFIX}events:${connectionId}`,
    `${PREFIX}staff:sess:`,
    `${PREFIX}staff:active:${connectionId}`,
    `${PREFIX}guest:`
  ];
  for (const prefix of prefixes) {
    const keys = await store.keys(prefix);
    for (const key of keys) {
      if (prefix === `${PREFIX}staff:sess:`) {
        const raw = await store.get(key);
        if (raw && raw.includes(`"connectionId":"${connectionId}"`)) await store.del(key);
      } else if (prefix === `${PREFIX}guest:`) {
        const raw = await store.get(key);
        if (raw && raw.includes(`"hotelId":"${connectionId}"`)) await store.del(key);
      } else {
        await store.del(key);
      }
    }
  }
}

export async function connectionHealth(store: KeyValueStore, connection: HotelConnection): Promise<{
  status: string;
  online: boolean;
  devices_active: number;
  last_heartbeat: string | null;
}> {
  const activeDevices = (connection.devices || []).filter((d) => d.status === 'active');
  const latest = activeDevices
    .map((d) => d.lastHeartbeat || '')
    .filter(Boolean)
    .sort()
    .pop() || null;
  const online = Boolean(latest && Date.now() - new Date(latest).getTime() < 120000);
  return {
    status: connection.status,
    online,
    devices_active: activeDevices.length,
    last_heartbeat: latest
  };
}
