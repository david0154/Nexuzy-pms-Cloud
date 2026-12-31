import type { GuestSessionBinding, HotelConnection, KeyValueStore, RelayRequest, RelayResponse } from './types.ts';
import { HttpError } from './errors.ts';
import { hashApiToken, randomId } from './crypto.ts';
import { PREFIX } from './security.ts';
import { readJson, writeJson } from './store.ts';
import { getConnection } from './connections.ts';

const STAFF_ALLOWED_EXACT = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/me',
  '/api/v1/auth/logout',
  '/api/v1/notifications',
  '/api/v1/notifications/read-all'
]);

const STAFF_ALLOWED_PREFIXES = [
  '/api/v1/rooms',
  '/api/v1/reservations',
  '/api/v1/groups',
  '/api/v1/stays',
  '/api/v1/folios',
  '/api/v1/restaurant',
  '/api/v1/housekeeping',
  '/api/v1/maintenance',
  '/api/v1/guest-requests',
  '/api/v1/guest',
  '/api/v1/room-qr'
];

const BLOCKED_PATHS = [
  '/api/v1/cloud',
  '/api/v1/settings',
  '/api/v1/backup',
  '/api/v1/system',
  '/api/v1/setup',
  '/api/v1/network',
  '/api/v1/dns',
  '/api/v1/website',
  '/api/v1/accounting',
  '/api/v1/gst',
  '/api/v1/properties',
  '/api/v1/auth/users',
  '/api/v1/auth/staff'
];

export function validateStaffRelayPath(method: string, path: string): string {
  const raw = String(path || '').split('?')[0];
  if (!raw.startsWith('/api/v1/')) throw new HttpError(400, 'Relay path must start with /api/v1/.');
  if (raw.includes('..') || raw.includes('//') || raw.includes('\\') || raw.includes('\0')) {
    throw new HttpError(400, 'Relay path is not valid.');
  }
  const lower = raw.toLowerCase();
  if (BLOCKED_PATHS.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`))) {
    throw new HttpError(403, 'This area is not available through remote access.', 'PATH_BLOCKED');
  }
  const exact = STAFF_ALLOWED_EXACT.has(lower);
  const prefixed = STAFF_ALLOWED_PREFIXES.some((prefix) => lower === prefix || lower.startsWith(`${prefix}/`));
  if (!exact && !prefixed) throw new HttpError(403, 'This action is not supported through remote access.', 'PATH_BLOCKED');
  const upper = String(method || 'GET').toUpperCase();
  if (!['GET', 'POST', 'PATCH', 'PUT', 'DELETE'].includes(upper)) throw new HttpError(405, 'Method not allowed.');
  if (lower === '/api/v1/auth/login' && upper !== 'POST') throw new HttpError(405, 'Method not allowed.');
  return raw;
}

export function validateGuestRelayPath(method: string, suffix: string): string {
  const raw = String(suffix || '').replace(/^\/+/, '').split('?')[0];
  if (!raw || raw.includes('..') || raw.includes('//') || raw.includes('\\') || raw.includes('\0')) {
    throw new HttpError(400, 'Guest path is not valid.');
  }
  const upper = String(method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(upper)) throw new HttpError(405, 'Method not allowed.');
  return `/api/v1/guest-room/${raw}`;
}

function pendingKey(connectionId: string): string {
  return `${PREFIX}relay:${connectionId}:pending`;
}

function requestKey(connectionId: string, id: string): string {
  return `${PREFIX}relay:${connectionId}:req:${id}`;
}

function responseKey(connectionId: string, id: string): string {
  return `${PREFIX}relay:${connectionId}:resp:${id}`;
}

export async function enqueueRelay(
  store: KeyValueStore,
  connectionId: string,
  kind: 'staff' | 'guest',
  input: { method: string; path: string; headers?: Record<string, string>; body?: unknown; timeoutMs?: number }
): Promise<RelayRequest> {
  const connection = await getConnection(store, connectionId);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  if (connection.status !== 'active') throw new HttpError(503, 'Hotel cloud connection is not active.', 'CONNECTION_INACTIVE');
  const timeoutMs = Math.max(500, Math.min(25000, Number(input.timeoutMs) || 10000));
  const now = Date.now();
  const request: RelayRequest = {
    id: randomId('rel'),
    connectionId,
    kind,
    method: String(input.method || 'GET').toUpperCase(),
    path: input.path,
    headers: input.headers || {},
    body: input.body === undefined ? null : input.body,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + timeoutMs).toISOString()
  };
  await writeJson(store, requestKey(connectionId, request.id), request, Math.ceil(timeoutMs / 1000) + 30);
  const pending = (await readJson<string[]>(store, pendingKey(connectionId))) || [];
  pending.push(request.id);
  await writeJson(store, pendingKey(connectionId), pending.slice(-100), 3600);
  return request;
}

export async function pollRelay(store: KeyValueStore, connectionId: string): Promise<RelayRequest[]> {
  const pending = (await readJson<string[]>(store, pendingKey(connectionId))) || [];
  const now = Date.now();
  const out: RelayRequest[] = [];
  const keep: string[] = [];
  for (const id of pending) {
    const request = await readJson<RelayRequest>(store, requestKey(connectionId, id));
    if (!request) continue;
    if (new Date(request.expiresAt).getTime() <= now) continue;
    out.push(request);
    keep.push(id);
  }
  if (keep.length !== pending.length) await writeJson(store, pendingKey(connectionId), keep, 3600);
  return out;
}

export async function respondRelay(
  store: KeyValueStore,
  connection: HotelConnection,
  input: { requestId: string; status: number; body: unknown; headers?: Record<string, string> }
): Promise<void> {
  const request = await readJson<RelayRequest>(store, requestKey(connection.id, input.requestId));
  if (!request || request.connectionId !== connection.id) {
    throw new HttpError(404, 'Relay request was not found for this hotel.');
  }
  const response: RelayResponse = {
    id: request.id,
    connectionId: connection.id,
    status: Number.isFinite(Number(input.status)) ? Number(input.status) : 502,
    headers: input.headers || {},
    body: input.body === undefined ? null : input.body,
    completedAt: new Date().toISOString()
  };
  await writeJson(store, responseKey(connection.id, request.id), response, 180);
  const pending = (await readJson<string[]>(store, pendingKey(connection.id))) || [];
  const next = pending.filter((id) => id !== request.id);
  await writeJson(store, pendingKey(connection.id), next, 3600);
  await store.del(requestKey(connection.id, request.id));
}

export async function waitForRelayResponse(
  store: KeyValueStore,
  connectionId: string,
  requestId: string,
  timeoutMs = 10000
): Promise<RelayResponse> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const response = await readJson<RelayResponse>(store, responseKey(connectionId, requestId));
    if (response) {
      await store.del(responseKey(connectionId, requestId));
      return response;
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new HttpError(504, 'The hotel PMS did not respond. Check the hotel internet connection and try again.', 'PMS_OFFLINE');
}

// ---------------------------------------------------------------------------
// Live notification events (short-lived, never permanent hotel records)
// ---------------------------------------------------------------------------
export async function pushEvents(
  store: KeyValueStore,
  connectionId: string,
  events: Array<Record<string, unknown>>
): Promise<number> {
  if (!Array.isArray(events) || !events.length) return 0;
  const listKey = `${PREFIX}events:${connectionId}`;
  const seqKey = `${PREFIX}events:${connectionId}:seq`;
  let seq = Number((await store.get(seqKey)) || 0);
  const existing = (await readJson<Array<Record<string, unknown>>>(store, listKey)) || [];
  const now = new Date().toISOString();
  for (const event of events.slice(0, 20)) {
    seq += 1;
    existing.unshift({ ...event, seq, received_at: now });
  }
  await store.set(seqKey, String(seq), 7 * 24 * 3600);
  await writeJson(store, listKey, existing.slice(0, 120), 7 * 24 * 3600);
  return events.length;
}

export async function listEvents(
  store: KeyValueStore,
  connectionId: string,
  sinceSeq = 0
): Promise<Array<Record<string, unknown>>> {
  const existing = (await readJson<Array<Record<string, unknown>>>(store, `${PREFIX}events:${connectionId}`)) || [];
  return existing
    .filter((event) => Number(event.seq || 0) > sinceSeq)
    .sort((a, b) => Number(a.seq || 0) - Number(b.seq || 0));
}

export async function invalidateStayOnCloud(
  store: KeyValueStore,
  connectionId: string,
  stayId: string,
  reason = 'checked_out'
): Promise<void> {
  const id = String(stayId || '').trim();
  if (!id) throw new HttpError(400, 'stay_id is required.');
  await store.set(`${PREFIX}guest:revoked:${connectionId}:${id}`, JSON.stringify({ reason, at: new Date().toISOString() }), 7 * 24 * 3600);
  await pushEvents(store, connectionId, [{
    type: 'checkout_invalidation',
    stay_id: id,
    reason,
    created_at: new Date().toISOString()
  }]);
}

// ---------------------------------------------------------------------------
// Stay-bound guest sessions over the internet
// ---------------------------------------------------------------------------
function guestSessionKey(token: string): string {
  return `${PREFIX}guest:sess:${hashApiToken(token)}`;
}

export async function resolveGuestOnCloud(
  store: KeyValueStore,
  hotelId: string,
  qrToken: string,
  options: { timeoutMs?: number } = {}
): Promise<Record<string, unknown>> {
  const connection = await getConnection(store, hotelId);
  if (!connection || connection.status !== 'active') {
    throw new HttpError(404, 'Guest services for this hotel are not available.', 'HOTEL_UNAVAILABLE');
  }
  const request = await enqueueRelay(store, hotelId, 'guest', {
    method: 'POST',
    path: '/api/v1/guest-room/resolve',
    headers: { 'content-type': 'application/json' },
    body: { qr_token: qrToken },
    timeoutMs: options.timeoutMs
  });
  const response = await waitForRelayResponse(store, hotelId, request.id, options.timeoutMs || 10000);
  const body = response.body as Record<string, unknown>;
  if (response.status < 200 || response.status >= 300 || !body || !body.success) {
    const err = new HttpError(response.status || 400, String(body && body.error || 'The QR code could not be opened.'), 'QR_REJECTED');
    throw err;
  }
  const token = String(body.session_token || '');
  const stay = (body.stay || {}) as Record<string, unknown>;
  const stayId = String(stay.stay_id || body.stay_id || '');
  if (!/^[a-f0-9]{64}$/i.test(token) || !stayId) {
    throw new HttpError(502, 'The hotel PMS returned an incomplete guest session.');
  }
  const hours = Number(body.expires_in_hours) > 0 ? Number(body.expires_in_hours) : 24;
  const now = Date.now();
  const binding: GuestSessionBinding = {
    hotelId,
    stayId,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + hours * 3600 * 1000).toISOString()
  };
  await writeJson(store, guestSessionKey(token), binding, Math.ceil(hours * 3600) + 60);
  const publicStay: Record<string, unknown> = { ...stay };
  delete publicStay.stay_id;
  const publicBody: Record<string, unknown> = { ...body, stay: publicStay };
  delete publicBody.stay_id;
  return publicBody;
}

export async function guestSessionState(
  store: KeyValueStore,
  hotelId: string,
  token: string
): Promise<{ active: boolean; state: 'active' | 'expired'; stay_id?: string; expires_at?: string }> {
  if (!/^[a-f0-9]{64}$/i.test(String(token || ''))) return { active: false, state: 'expired' };
  const key = guestSessionKey(token);
  const binding = await readJson<GuestSessionBinding>(store, key);
  if (!binding || binding.hotelId !== hotelId) return { active: false, state: 'expired' };
  if (new Date(binding.expiresAt).getTime() <= Date.now()) {
    await store.del(key);
    return { active: false, state: 'expired' };
  }
  const revoked = await store.get(`${PREFIX}guest:revoked:${hotelId}:${binding.stayId}`);
  if (revoked) return { active: false, state: 'expired', stay_id: binding.stayId };
  return { active: true, state: 'active', stay_id: binding.stayId, expires_at: binding.expiresAt };
}

export async function guestRequestOnCloud(
  store: KeyValueStore,
  hotelId: string,
  input: {
    method: string;
    suffix: string;
    token: string;
    body?: unknown;
    query?: string;
    timeoutMs?: number;
  }
): Promise<{ status: number; body: unknown; headers?: Record<string, string> }> {
  const state = await guestSessionState(store, hotelId, input.token);
  if (!state.active) {
    throw new HttpError(401, 'Your guest session has ended. Please scan your room QR again.', 'GUEST_SESSION_ENDED');
  }
  const path = validateGuestRelayPath(input.method, input.suffix);
  const query = input.query ? `?${input.query}` : '';
  const request = await enqueueRelay(store, hotelId, 'guest', {
    method: input.method,
    path: `${path}${query}`,
    headers: {
      'content-type': 'application/json',
      'x-guest-session': input.token
    },
    body: input.body === undefined ? null : input.body,
    timeoutMs: input.timeoutMs
  });
  const response = await waitForRelayResponse(store, hotelId, request.id, input.timeoutMs || 10000);
  const body = response.body as Record<string, unknown> | null;
  if (response.status === 401 || response.status === 403) {
    const message = String(body && body.error || '');
    if (/stay has ended|no longer active|not currently occupied|session has ended/i.test(message)) {
      if (state.stay_id) {
        await store.set(`${PREFIX}guest:revoked:${hotelId}:${state.stay_id}`, JSON.stringify({ reason: 'stay_ended', at: new Date().toISOString() }), 7 * 24 * 3600);
      }
      throw new HttpError(401, message || 'Your guest session has ended. Please scan your room QR again.', 'GUEST_SESSION_ENDED');
    }
  }
  return { status: response.status, body: response.body, headers: response.headers };
}

export async function guestBrandingOnCloud(
  store: KeyValueStore,
  hotelId: string,
  token: string
): Promise<Record<string, unknown>> {
  const state = await guestSessionState(store, hotelId, token);
  if (!state.active) throw new HttpError(401, 'Your guest session has ended. Please scan your room QR again.', 'GUEST_SESSION_ENDED');
  const request = await enqueueRelay(store, hotelId, 'guest', {
    method: 'GET',
    path: '/api/v1/guest-room/branding',
    headers: { 'x-guest-session': token },
    body: null
  });
  const response = await waitForRelayResponse(store, hotelId, request.id);
  if (response.status >= 400) throw new HttpError(response.status, 'Branding could not be loaded.');
  return response.body as Record<string, unknown>;
}
