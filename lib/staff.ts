import type { HotelConnection, KeyValueStore, StaffSession } from './types.ts';
import { HttpError } from './errors.ts';
import { hashApiToken, randomId, randomToken } from './crypto.ts';
import { PREFIX, audit, checkRateLimit } from './security.ts';
import { readJson, writeJson } from './store.ts';
import { getConnection } from './connections.ts';
import {
  enqueueRelay,
  listEvents,
  validateStaffRelayPath,
  waitForRelayResponse
} from './relay.ts';

const STAFF_SESSION_HOURS = Number(process.env.CLOUD_STAFF_SESSION_HOURS || 12) || 12;

function sessionKey(token: string): string {
  return `${PREFIX}staff:sess:${hashApiToken(token)}`;
}

function activeKey(connectionId: string): string {
  return `${PREFIX}staff:active:${connectionId}`;
}

async function touchActiveClient(store: KeyValueStore, connection: HotelConnection, session: StaffSession): Promise<void> {
  const listKey = activeKey(connection.id);
  const list = (await readJson<Array<Record<string, unknown>>>(store, listKey)) || [];
  const now = new Date().toISOString();
  const next = list.filter((item) => item.id !== session.id && Date.now() - new Date(String(item.last_seen_at || 0)).getTime() < 15 * 60 * 1000);
  next.push({
    id: session.id,
    username: session.username,
    display_name: session.displayName || session.username,
    role: session.role || null,
    last_seen_at: now,
    expires_at: session.expiresAt
  });
  await writeJson(store, listKey, next.slice(-50), 3600);
}

export async function listActiveStaffClients(store: KeyValueStore, connectionId: string): Promise<Array<Record<string, unknown>>> {
  const list = (await readJson<Array<Record<string, unknown>>>(store, activeKey(connectionId))) || [];
  return list.filter((item) => Date.now() - new Date(String(item.last_seen_at || 0)).getTime() < 15 * 60 * 1000);
}

export async function staffLogin(
  store: KeyValueStore,
  hotelId: string,
  input: { username: string; password: string; ip?: string; timeoutMs?: number }
): Promise<{ token: string; expires_at: string; user: unknown }> {
  const connection = await getConnection(store, hotelId);
  if (!connection || connection.status !== 'active') {
    throw new HttpError(404, 'Remote staff access for this hotel is not available.', 'HOTEL_UNAVAILABLE');
  }
  const username = String(input.username || '').trim();
  if (!username || !input.password) throw new HttpError(400, 'Enter your username and password.');
  await checkRateLimit(store, `staff-login:${hotelId}:${input.ip || 'local'}:${username.toLowerCase()}`, 12, 300);

  const request = await enqueueRelay(store, hotelId, 'staff', {
    method: 'POST',
    path: '/api/v1/auth/login',
    headers: { 'content-type': 'application/json' },
    body: { username, password: String(input.password) },
    timeoutMs: input.timeoutMs
  });
  const response = await waitForRelayResponse(store, hotelId, request.id, input.timeoutMs || 10000);
  const body = response.body as Record<string, unknown>;
  if (response.status !== 200 || !body || !body.success || !body.token) {
    throw new HttpError(response.status === 429 ? 429 : 401, String(body && body.error || 'Username or password is not correct.'), 'STAFF_LOGIN_FAILED');
  }
  const token = randomToken(32);
  const now = Date.now();
  const expiresAt = new Date(now + STAFF_SESSION_HOURS * 3600 * 1000).toISOString();
  const user = (body.user || {}) as Record<string, unknown>;
  const session: StaffSession = {
    id: randomId('stf'),
    connectionId: hotelId,
    pmsToken: String(body.token),
    username,
    displayName: String(user.full_name || user.name || username),
    role: user.role ? String(user.role) : undefined,
    createdAt: new Date(now).toISOString(),
    expiresAt,
    lastSeenAt: new Date(now).toISOString()
  };
  await writeJson(store, sessionKey(token), session, STAFF_SESSION_HOURS * 3600);
  await touchActiveClient(store, connection, session);
  await audit(store, { actor: `staff:${username}`, action: 'staff.login', target: hotelId, details: { role: session.role || null } });
  return { token, expires_at: expiresAt, user: body.user || null };
}

export async function verifyStaffSession(
  store: KeyValueStore,
  token: string,
  hotelId: string
): Promise<StaffSession> {
  if (!token) throw new HttpError(401, 'Staff sign-in is required.', 'STAFF_AUTH_REQUIRED');
  const session = await readJson<StaffSession>(store, sessionKey(token));
  if (!session) throw new HttpError(401, 'The remote staff session is not valid. Sign in again.', 'STAFF_AUTH_REQUIRED');
  if (session.connectionId !== hotelId) {
    throw new HttpError(403, 'This session belongs to another hotel connection.', 'TENANT_MISMATCH');
  }
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await store.del(sessionKey(token));
    throw new HttpError(401, 'The remote staff session expired. Sign in again.', 'STAFF_SESSION_EXPIRED');
  }
  const connection = await getConnection(store, hotelId);
  if (!connection || connection.status !== 'active') {
    throw new HttpError(403, 'This hotel cloud connection is not active.', 'CONNECTION_INACTIVE');
  }
  session.lastSeenAt = new Date().toISOString();
  await writeJson(store, sessionKey(token), session, Math.max(60, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000)));
  await touchActiveClient(store, connection, session);
  return session;
}

export async function staffLogout(store: KeyValueStore, token: string, hotelId: string): Promise<void> {
  if (!token) return;
  const session = await readJson<StaffSession>(store, sessionKey(token));
  if (session && session.connectionId === hotelId) {
    await audit(store, { actor: `staff:${session.username}`, action: 'staff.logout', target: hotelId });
  }
  await store.del(sessionKey(token));
}

export async function staffRequest(
  store: KeyValueStore,
  token: string,
  hotelId: string,
  input: {
    method: string;
    path: string;
    query?: string;
    body?: unknown;
    idempotencyKey?: string;
    timeoutMs?: number;
  }
): Promise<{ status: number; body: unknown; headers?: Record<string, string> }> {
  const session = await verifyStaffSession(store, token, hotelId);
  const path = validateStaffRelayPath(input.method, input.path);
  const query = input.query ? `?${input.query}` : '';
  const headers: Record<string, string> = {
    authorization: `Bearer ${session.pmsToken}`,
    'content-type': 'application/json',
    accept: 'application/json'
  };
  if (input.idempotencyKey) headers['idempotency-key'] = String(input.idempotencyKey).slice(0, 200);
  const request = await enqueueRelay(store, hotelId, 'staff', {
    method: input.method,
    path: `${path}${query}`,
    headers,
    body: input.body === undefined ? null : input.body,
    timeoutMs: input.timeoutMs
  });
  const response = await waitForRelayResponse(store, hotelId, request.id, input.timeoutMs || 10000);
  if (response.status === 401) {
    // The native PMS rejected the stored token (expired, revoked, password
    // changed). End the cloud session so the staff member signs in again.
    await store.del(sessionKey(token));
  }
  return { status: response.status, body: response.body, headers: response.headers };
}

export async function staffEvents(
  store: KeyValueStore,
  token: string,
  hotelId: string,
  sinceSeq = 0
): Promise<Array<Record<string, unknown>>> {
  await verifyStaffSession(store, token, hotelId);
  return listEvents(store, hotelId, sinceSeq);
}
