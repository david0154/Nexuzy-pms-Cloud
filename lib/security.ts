import crypto from 'node:crypto';
import type { AdminSession, AuditEntry, KeyValueStore } from './types.ts';
import { HttpError } from './errors.ts';
import { hashApiToken, hashPassword, randomId, randomToken, verifyPassword } from './crypto.ts';
import { generateTotpSecret, verifyTotp } from './totp.ts';
import { readJson, writeJson } from './store.ts';

export const PREFIX = 'nxp:';
export const ADMIN_ACCOUNT_KEY = `${PREFIX}admin:account`;

export interface AdminAccount {
  email: string;
  passwordHash: string;
  role: AdminSession['role'];
  totpEnabled: boolean;
  totpSecret?: string;
  totpPendingSecret?: string;
  totpPendingAt?: string;
  createdAt: string;
  updatedAt: string;
}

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

function envAdminConfigured(cfg = adminConfig()): boolean {
  const fallback = cfg.passwordFallback && process.env.NODE_ENV !== 'production' ? cfg.passwordFallback : '';
  return Boolean(cfg.email && (cfg.passwordHash || fallback));
}

function adminSessionTtlSeconds(): number {
  const hours = Number(process.env.CLOUD_ADMIN_SESSION_HOURS || 8);
  return (Number.isFinite(hours) && hours > 0 ? hours : 8) * 3600;
}

function checkEnvAdminPassword(password: string): boolean {
  const cfg = adminConfig();
  if (cfg.passwordHash) return verifyPassword(password, cfg.passwordHash);
  if (cfg.passwordFallback && process.env.NODE_ENV !== 'production') {
    const left = Buffer.from(String(password));
    const right = Buffer.from(cfg.passwordFallback);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
  }
  return false;
}

export async function readAdminAccount(store: KeyValueStore): Promise<AdminAccount | null> {
  return readJson<AdminAccount>(store, ADMIN_ACCOUNT_KEY);
}

async function writeAdminAccount(store: KeyValueStore, account: AdminAccount): Promise<void> {
  await writeJson(store, ADMIN_ACCOUNT_KEY, account);
}

export async function getAdminSetupStatus(store: KeyValueStore): Promise<{
  setup_required: boolean;
  env_managed: boolean;
  two_factor_enabled: boolean;
  email: string | null;
}> {
  const account = await readAdminAccount(store);
  if (account) {
    return {
      setup_required: false,
      env_managed: false,
      two_factor_enabled: Boolean(account.totpEnabled && account.totpSecret),
      email: account.email
    };
  }
  const cfg = adminConfig();
  if (envAdminConfigured(cfg)) {
    return {
      setup_required: false,
      env_managed: true,
      two_factor_enabled: Boolean(cfg.totpSecret),
      email: cfg.email
    };
  }
  return { setup_required: true, env_managed: false, two_factor_enabled: false, email: null };
}

function createSession(store: KeyValueStore, email: string, role: AdminSession['role'], mfa: boolean): Promise<{ token: string; session: AdminSession }> {
  const token = randomToken(32);
  const now = Date.now();
  const ttl = adminSessionTtlSeconds();
  const session: AdminSession = {
    email,
    role,
    mfa,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + ttl * 1000).toISOString()
  };
  return writeJson(store, `${PREFIX}admin:sess:${hashApiToken(token)}`, session, ttl).then(() => ({ token, session }));
}

export async function setupAdmin(
  store: KeyValueStore,
  input: { email: string; password: string }
): Promise<{ token: string; session: AdminSession }> {
  const status = await getAdminSetupStatus(store);
  if (!status.setup_required) {
    throw new HttpError(409, 'Cloud administrator setup is already complete. Sign in instead.', 'SETUP_ALREADY_COMPLETE');
  }
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, 'Enter a valid administrator email address.', 'INVALID_EMAIL');
  }
  if (password.length < 10) {
    throw new HttpError(400, 'Use a password with at least 10 characters.', 'WEAK_PASSWORD');
  }
  const now = new Date().toISOString();
  const account: AdminAccount = {
    email,
    passwordHash: hashPassword(password),
    role: 'owner',
    totpEnabled: false,
    createdAt: now,
    updatedAt: now
  };
  await writeAdminAccount(store, account);
  const result = await createSession(store, email, account.role, false);
  await audit(store, { actor: email, action: 'admin.setup', details: { role: 'owner' } });
  return result;
}

export async function loginAdmin(
  store: KeyValueStore,
  input: { email: string; password: string; code?: string; challenge?: string; ip?: string }
): Promise<{ token?: string; session?: AdminSession; mfa_required?: boolean; challenge?: string }> {
  const email = String(input.email || '').trim().toLowerCase();
  const account = await readAdminAccount(store);
  const cfg = adminConfig();
  if (!account && !envAdminConfigured(cfg)) {
    throw new HttpError(409, 'Cloud setup is required. Create the cloud administrator account first.', 'SETUP_REQUIRED');
  }
  await checkRateLimit(store, `admin-login:${input.ip || 'local'}:${email}`, 10, 300);

  const expectedEmail = account ? account.email : cfg.email;
  const passwordOk = account
    ? verifyPassword(String(input.password || ''), account.passwordHash)
    : checkEnvAdminPassword(String(input.password || ''));
  if (!email || email !== expectedEmail || !passwordOk) {
    await audit(store, { actor: email || 'unknown', action: 'admin.login_failed', details: { ip: input.ip || null } });
    throw new HttpError(401, 'Email or password is not correct.', 'INVALID_CREDENTIALS');
  }

  const role = account ? account.role : cfg.role;
  const totpSecret = account ? (account.totpEnabled ? String(account.totpSecret || '') : '') : cfg.totpSecret;

  if (!totpSecret) {
    const result = await createSession(store, email, role, false);
    await audit(store, { actor: email, action: 'admin.login', details: { role, mfa: false } });
    return result;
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
  if (!verifyTotp(totpSecret, String(input.code || ''))) {
    await audit(store, { actor: email, action: 'admin.mfa_failed' });
    throw new HttpError(401, 'The authenticator code is not correct.', 'INVALID_MFA');
  }
  await store.del(`${PREFIX}admin:challenge:${challengeHash}`);

  const result = await createSession(store, email, role, true);
  await audit(store, { actor: email, action: 'admin.login', details: { role, mfa: true } });
  return result;
}

export function checkAdminConfig(): void {
  const cfg = adminConfig();
  if (!cfg.email) throw new HttpError(500, 'Cloud administrator email is not configured.');
  if (!cfg.passwordHash && !cfg.passwordFallback) throw new HttpError(500, 'Cloud administrator password is not configured.');
}

export async function verifyAdminSession(store: KeyValueStore, token: string): Promise<AdminSession | null> {
  if (!token) return null;
  const session = await readJson<AdminSession>(store, `${PREFIX}admin:sess:${hashApiToken(token)}`);
  if (!session) return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await store.del(`${PREFIX}admin:sess:${hashApiToken(token)}`);
    return null;
  }
  return session;
}

export async function markAdminSessionMfa(store: KeyValueStore, token: string, mfa: boolean): Promise<void> {
  if (!token) return;
  const key = `${PREFIX}admin:sess:${hashApiToken(token)}`;
  const session = await readJson<AdminSession>(store, key);
  if (!session) return;
  session.mfa = mfa;
  const ttl = Math.max(60, Math.floor((new Date(session.expiresAt).getTime() - Date.now()) / 1000));
  await writeJson(store, key, session, ttl);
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

export async function getAdminSecurity(store: KeyValueStore, session: AdminSession): Promise<{
  email: string;
  two_factor_enabled: boolean;
  env_managed: boolean;
}> {
  const account = await readAdminAccount(store);
  if (account) {
    return {
      email: session.email,
      two_factor_enabled: Boolean(account.totpEnabled && account.totpSecret),
      env_managed: false
    };
  }
  const cfg = adminConfig();
  return {
    email: session.email,
    two_factor_enabled: Boolean(cfg.totpSecret),
    env_managed: true
  };
}

export async function beginTotpSetup(store: KeyValueStore, session: AdminSession): Promise<{
  secret: string;
  otpauth: string;
  email: string;
  issuer: string;
}> {
  const account = await readAdminAccount(store);
  if (!account) {
    throw new HttpError(400, 'Two-factor setup is available for the admin account created in the cloud panel.', 'ACCOUNT_NOT_MANAGED');
  }
  if (account.totpEnabled && account.totpSecret) {
    throw new HttpError(409, 'Two-factor authentication is already enabled.', 'TOTP_ALREADY_ENABLED');
  }
  const secret = generateTotpSecret();
  const issuer = 'Nexuzy PMS Cloud';
  const now = new Date().toISOString();
  account.totpPendingSecret = secret;
  account.totpPendingAt = now;
  account.updatedAt = now;
  await writeAdminAccount(store, account);
  const otpauth = `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account.email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  await audit(store, { actor: session.email, action: 'admin.2fa_setup_started' });
  return { secret, otpauth, email: account.email, issuer };
}

export async function enableTotp(
  store: KeyValueStore,
  session: AdminSession,
  code: string
): Promise<{ two_factor_enabled: boolean }> {
  const account = await readAdminAccount(store);
  if (!account) {
    throw new HttpError(400, 'Two-factor setup is available for the admin account created in the cloud panel.', 'ACCOUNT_NOT_MANAGED');
  }
  if (account.totpEnabled && account.totpSecret) {
    throw new HttpError(409, 'Two-factor authentication is already enabled.', 'TOTP_ALREADY_ENABLED');
  }
  if (!account.totpPendingSecret) {
    throw new HttpError(400, 'Start the authenticator setup first.', 'TOTP_SETUP_REQUIRED');
  }
  if (!verifyTotp(account.totpPendingSecret, String(code || ''))) {
    throw new HttpError(401, 'The authenticator code is not correct.', 'INVALID_MFA');
  }
  const now = new Date().toISOString();
  account.totpSecret = account.totpPendingSecret;
  account.totpEnabled = true;
  delete account.totpPendingSecret;
  delete account.totpPendingAt;
  account.updatedAt = now;
  await writeAdminAccount(store, account);
  await audit(store, { actor: session.email, action: 'admin.2fa_enabled' });
  return { two_factor_enabled: true };
}

export async function issueReauth(
  store: KeyValueStore,
  session: AdminSession,
  input: { password: string; code: string }
): Promise<{ reauth_token: string; expires_in: number }> {
  await checkRateLimit(store, `admin-reauth:${session.email}`, 10, 300);
  const account = await readAdminAccount(store);
  const passwordOk = account
    ? verifyPassword(String(input.password || ''), account.passwordHash)
    : checkEnvAdminPassword(String(input.password || ''));
  if (!passwordOk) throw new HttpError(401, 'Password is not correct.', 'INVALID_CREDENTIALS');

  const totpSecret = account
    ? (account.totpEnabled ? String(account.totpSecret || '') : '')
    : adminConfig().totpSecret;
  if (totpSecret && !verifyTotp(totpSecret, String(input.code || ''))) {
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
  if (!token) throw new HttpError(403, 'Confirm your password (and authenticator code when 2FA is on) for this sensitive action.', 'REAUTH_REQUIRED');
  const proof = await readJson<{ email: string }>(store, `${PREFIX}admin:reauth:${hashApiToken(token)}`);
  if (!proof || proof.email !== session.email) {
    throw new HttpError(403, 'The confirmation expired. Confirm your password again.', 'REAUTH_REQUIRED');
  }
  await store.del(`${PREFIX}admin:reauth:${hashApiToken(token)}`);
}
