import crypto from 'node:crypto';
import type { AdminSession, AuditEntry, KeyValueStore } from './types.ts';
import { HttpError } from './errors.ts';
import { hashApiToken, randomId, randomToken, verifyPassword } from './crypto.ts';
import { verifyTotp } from './totp.ts';
import { readJson, writeJson } from './store.ts';

export const PREFIX = 'nxp:';

export async function audit(store: KeyValueStore, entry: Omit<AuditEntry, 'id' | 'at'>): Promise<void> {
  try {
    const list = (await readJson<AuditEntry[]>(store, `${PREFIX}audit`)) || [];
    list.unshift({ id: randomId('aud'), at: new Date().toISOString(), ...entry });
    await writeJson(store, `${PREFIX}audit`, list.slice(0, 500), 180 * 24 * 3600);
  } catch {
    // Audit storage failure must not hide the real operation result.
  }
}

export async function listAudit(store: KeyValueStore, limit = 100): Promise<AuditEntry[]> {
  const list = (await readJson<AuditEntry[]>(store, `${PREFIX}audit`)) || [];
  return list.slice(0, Math.max(1, Math.min(500, limit)));
}

export async function checkRateLimit(
  store: KeyValueStore,
  scope: string,
  limit: number,
  windowSeconds: number
): Promise<void> {
  const key = `${PREFIX}rl:${scope}`;
  const raw = await store.get(key);
  const count = raw ? Number(raw) || 0 : 0;
  if (count >= limit) throw new HttpError(429, 'Too many attempts. Wait a few minutes and try again.', 'RATE_LIMITED');
  await store.set(key, String(count + 1), windowSeconds);
}

export function adminConfig() {
  return {
    email: (process.env.CLOUD_ADMIN_EMAIL || '').trim().toLowerCase(),
    passwordHash: process.env.CLOUD_ADMIN_PASSWORD_HASH || '',
    passwordFallback: process.env.CLOUD_ADMIN_PASSWORD || '',
    totpSecret: process.env.CLOUD_ADMIN_TOTP_SECRET || '',
    role: (process.env.CLOUD_ADMIN_ROLE || 'owner') as AdminSession['role']
  };
}

function adminSessionTtlSeconds(): number {
  const hours = Number(process.env.CLOUD_ADMIN_SESSION_HOURS || 8);
  return (Number.isFinite(hours) && hours > 0 ? hours : 8) * 3600;
}

function checkAdminPassword(password: string): boolean {
  const cfg = adminConfig();
  if (cfg.passwordHash) return verifyPassword(password, cfg.passwordHash);
  if (cfg.passwordFallback && process.env.NODE_ENV !== 'production') {
    const left = Buffer.from(String(password));
    const right = Buffer.from(cfg.passwordFallback);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }
  return false;
}

export async function loginAdmin(
  store: KeyValueStore,
  input: { email: string; password: string; code?: string; challenge?: string; ip?: string }
): Promise<{ token?: string; session?: AdminSession; mfa_required?: boolean; challenge?: string }> {
  checkAdminConfig();
  const email = String(input.email || '').trim().toLowerCase();
  await checkRateLimit(store, `admin-login:${input.ip || 'local'}:${email}`, 10, 300);
  const cfg = adminConfig();
  if (!email || email !== cfg.email || !checkAdminPassword(String(input.password || ''))) {
    await audit(store, { actor: email || 'unknown', action: 'admin.login_failed', details: { ip: input.ip || null } });
    throw new HttpError(401, 'Email or password is not correct.', 'INVALID_CREDENTIALS');
  }

  if (!input.code) {
    const challenge = randomToken(24);
    await writeJson(store, `${PREFIX}admin:challenge:${hashApiToken(challenge)}`, { email }, 300);
    return { mfa_required: true, challenge };
  }

  const challengeHash = hashApiToken(String(input.challenge || ''));
  const challenge = await readJson<{ email: string }>(store, `${PREFIX}admin:challenge:${challengeHash}`);
  if (!challenge || challenge.email !== email) {
    throw new HttpError(401, 'The sign-in challenge expired. Enter your password again.', 'CHALLENGE_EXPIRED');
  }
  await checkRateLimit(store, `admin-mfa:${input.ip || 'local'}:${email}`, 8, 300);
  if (!verifyTotp(cfg.totpSecret, String(input.code || ''))) {
    await audit(store, { actor: email, action: 'admin.mfa_failed' });
    throw new HttpError(401, 'The authenticator code is not correct.', 'INVALID_MFA');
  }
  await store.del(`${PREFIX}admin:challenge:${challengeHash}`);

  const token = randomToken(32);
  const now = Date.now();
  const ttl = adminSessionTtlSeconds();
  const session: AdminSession = {
    email,
    role: cfg.role,
    mfa: true,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl * 1000).toISOString()
  };
  await writeJson(store, `${PREFIX}admin:sess:${hashApiToken(token)}`, session, ttl);
  await audit(store, { actor: email, action: 'admin.login', details: { role: cfg.role } });
  return { token, session };
}

export function checkAdminConfig(): void {
  const cfg = adminConfig();
  if (!cfg.email) throw new HttpError(500, 'Cloud administrator email is not configured.');
  if (!cfg.passwordHash && !cfg.passwordFallback) throw new HttpError(500, 'Cloud administrator password is not configured.');
  if (!cfg.totpSecret) throw new HttpError(500, 'Administrator MFA is not configured. Set CLOUD_ADMIN_TOTP_SECRET.');
}

export async function verifyAdminSession(store: KeyValueStore, token: string): Promise<AdminSession | null> {
  if (!token) return null;
  const session = await readJson<AdminSession>(store, `${PREFIX}admin:sess:${hashApiToken(token)}`);
  if (!session || !session.mfa) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await store.del(`${PREFIX}admin:sess:${hashApiToken(token)}`);
    return null;
  }
  return session;
}

export async function logoutAdmin(store: KeyValueStore, token: string): Promise<void> {
  if (!token) return;
  const session = await verifyAdminSession(store, token);
  await store.del(`${PREFIX}admin:sess:${hashApiToken(token)}`);
  if (session) await audit(store, { actor: session.email, action: 'admin.logout' });
}

export function requireRole(session: AdminSession, roles: AdminSession['role'][]): void {
  if (!roles.includes(session.role)) throw new HttpError(403, 'This administrator role cannot do that action.', 'FORBIDDEN');
}

export async function issueReauth(
  store: KeyValueStore,
  session: AdminSession,
  input: { password: string; code: string }
): Promise<{ reauth_token: string; expires_in: number }> {
  await checkRateLimit(store, `admin-reauth:${session.email}`, 10, 300);
  if (!checkAdminPassword(String(input.password || ''))) throw new HttpError(401, 'Password is not correct.', 'INVALID_CREDENTIALS');
  if (!verifyTotp(adminConfig().totpSecret, String(input.code || ''))) {
    throw new HttpError(401, 'The authenticator code is not correct.', 'INVALID_MFA');
  }
  const token = randomToken(24);
  await writeJson(store, `${PREFIX}admin:reauth:${hashApiToken(token)}`, { email: session.email }, 300);
  await audit(store, { actor: session.email, action: 'admin.reauth' });
  return { reauth_token: token, expires_in: 300 };
}

export async function requireReauth(
  store: KeyValueStore,
  session: AdminSession,
  reauthToken: string | null | undefined
): Promise<void> {
  const token = String(reauthToken || '').trim();
  if (!token) throw new HttpError(403, 'Confirm your password and authenticator code for this sensitive action.', 'REAUTH_REQUIRED');
  const proof = await readJson<{ email: string }>(store, `${PREFIX}admin:reauth:${hashApiToken(token)}`);
  if (!proof || proof.email !== session.email) {
    throw new HttpError(403, 'The confirmation expired. Confirm your password and authenticator code again.', 'REAUTH_REQUIRED');
  }
  await store.del(`${PREFIX}admin:reauth:${hashApiToken(token)}`);
}
