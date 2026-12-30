import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import type { AdminSession, KeyValueStore } from './types.ts';
import { HttpError, errorResponse } from './errors.ts';
import { PREFIX, verifyAdminSession } from './security.ts';
import { authenticateDevice } from './connections.ts';
import { getStore } from './store.ts';

export const ADMIN_COOKIE = 'nxp_cloud_admin';
export const STAFF_COOKIE = 'nxp_cloud_staff';

export function fail(err: unknown): NextResponse {
  const { status, body } = errorResponse(err);
  return NextResponse.json(body, { status });
}

export function ok(data: Record<string, unknown>, status = 200): NextResponse {
  return NextResponse.json({ success: true, ...data }, { status });
}

export function clientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local';
}

export function hostOf(req: NextRequest): string {
  return String(req.headers.get('host') || '').split(':')[0].toLowerCase();
}

export function requestPath(req: NextRequest): string {
  const url = new URL(req.url);
  return `${url.pathname}${url.search}`;
}

export async function readJsonBody<T = Record<string, unknown>>(req: NextRequest): Promise<T> {
  const raw = await req.text();
  if (!raw) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

export function adminTokenFromRequest(req: NextRequest): string {
  const cookie = req.cookies.get(ADMIN_COOKIE)?.value || '';
  if (cookie) return cookie;
  const auth = req.headers.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return '';
}

export async function requireAdmin(
  store: KeyValueStore,
  req: NextRequest,
  roles: AdminSession['role'][] = ['owner', 'operator', 'viewer']
): Promise<{ session: AdminSession; token: string }> {
  const token = adminTokenFromRequest(req);
  const session = await verifyAdminSession(store, token);
  if (!session) throw new HttpError(401, 'Administrator sign-in is required.', 'ADMIN_AUTH_REQUIRED');
  if (!roles.includes(session.role)) throw new HttpError(403, 'This administrator role cannot do that action.', 'FORBIDDEN');
  return { session, token };
}

export async function requireDevice(store: KeyValueStore, req: NextRequest, method: string) {
  const raw = await req.text();
  const auth = await authenticateDevice(store, {
    headers: {
      'x-nxp-device-id': req.headers.get('x-nxp-device-id') || undefined,
      'x-nxp-timestamp': req.headers.get('x-nxp-timestamp') || undefined,
      'x-nxp-nonce': req.headers.get('x-nxp-nonce') || undefined,
      'x-nxp-signature': req.headers.get('x-nxp-signature') || undefined
    },
    method,
    path: requestPath(req),
    body: raw
  });
  let parsed: Record<string, unknown> = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'Request body must be valid JSON.');
    }
  }
  return { ...auth, body: parsed, raw };
}

export function store(): KeyValueStore {
  return getStore();
}

export function adminCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds
  };
}

export function staffCookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    maxAge: maxAgeSeconds
  };
}

export const ROOT_PREFIX = PREFIX;
