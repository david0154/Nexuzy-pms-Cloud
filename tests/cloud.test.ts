import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FileStore, MemoryStore, storageInfo } from '../lib/store.ts';
import { hashPassword, signDeviceRequest } from '../lib/crypto.ts';
import { totpCode } from '../lib/totp.ts';
import {
  beginTotpSetup,
  enableTotp,
  getAdminSecurity,
  getAdminSetupStatus,
  loginAdmin,
  issueReauth,
  logoutAdmin,
  setupAdmin,
  verifyAdminSession,
  listAudit
} from '../lib/security.ts';
import {
  authenticateDevice,
  connectionHealth,
  createConnection,
  enrollDevice,
  getConnection,
  heartbeatDevice,
  revokeDevice,
  rotateDeviceCredentials,
  setConnectionStatus
} from '../lib/connections.ts';
import {
  activateDomain,
  addDomain,
  domainHealth,
  enforceHostHotel,
  guestBaseUrlForConnection,
  resolveHostname,
  revokeDomain,
  verifyDomain
} from '../lib/domains.ts';
import {
  guestRequestOnCloud,
  invalidateStayOnCloud,
  listEvents,
  pollRelay,
  pushEvents,
  respondRelay,
  resolveGuestOnCloud
} from '../lib/relay.ts';
import { staffEvents, staffLogin, staffRequest, listActiveStaffClients } from '../lib/staff.ts';
import { normalizeBranding, PLATFORM_BRANDING } from '../lib/branding.ts';

const TOTP_SECRET = 'JBSWY3DPEHPK3PXP';
const ADMIN_EMAIL = 'admin@nexuzy.in';
const ADMIN_PASSWORD = 'Test-Password-123!';

process.env.CLOUD_ADMIN_EMAIL = ADMIN_EMAIL;
process.env.CLOUD_ADMIN_PASSWORD_HASH = hashPassword(ADMIN_PASSWORD);
process.env.CLOUD_ADMIN_TOTP_SECRET = TOTP_SECRET;
process.env.CLOUD_ADMIN_ROLE = 'owner';
delete process.env.CLOUD_ADMIN_PASSWORD;
const TEST_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'nxp-cloud-data-'));
process.env.CLOUD_DATA_DIR = TEST_DATA_DIR;
process.on('exit', () => {
  try { fs.rmSync(TEST_DATA_DIR, { recursive: true, force: true }); } catch { /* ignore cleanup */ }
});

function signedHeaders(deviceId: string, secret: string, method: string, path: string, body: string) {
  return signDeviceRequest({ deviceId, secret, method, path, body });
}

async function adminLogin(store: MemoryStore) {
  const first = await loginAdmin(store, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, ip: '1.1.1.1' });
  assert.equal(first.mfa_required, true, 'password step must ask for MFA');
  const second = await loginAdmin(store, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
    code: totpCode(TOTP_SECRET),
    challenge: first.challenge,
    ip: '1.1.1.1'
  });
  assert.ok(second.token, 'MFA step must issue a session');
  await store.del('nxp:rl:admin-mfa:1.1.1.1:admin@nexuzy.in');
  return second;
}

async function readyHotel(store: MemoryStore, adminSession: any, name: string) {
  await store.del(`nxp:rl:admin-reauth:${ADMIN_EMAIL}`);
  const fresh = await issueReauth(store, adminSession, { password: ADMIN_PASSWORD, code: totpCode(TOTP_SECRET) });
  const created = await createConnection(store, adminSession, { name, reauthToken: fresh.reauth_token });
  await setConnectionStatus(store, adminSession, created.connection.id, 'approve');
  const enrolled = await enrollDevice(store, {
    connectionId: created.connection.id,
    enrollmentSecret: created.enrollment_secret,
    deviceName: `${name} PC`,
    agentVersion: '1.4.6',
    ip: '10.0.0.5'
  });
  return { connectionId: created.connection.id, ...enrolled };
}

function startSimulator(
  store: MemoryStore,
  hotelId: string,
  options: { stayA: string; stayB: string; tokenA: string; tokenB: string; activeStays: Set<string> }
) {
  let running = true;
  let timer: ReturnType<typeof setInterval> | null = null;
  const tick = async () => {
    if (!running) return;
    try {
      const connection = await getConnection(store, hotelId);
      if (!connection) return;
      const pending = await pollRelay(store, hotelId);
      for (const request of pending) {
        let status = 200;
        let body: unknown = { success: true };
        if (request.path === '/api/v1/guest-room/resolve') {
          const qr = String((request.body as Record<string, unknown>)?.qr_token || '');
          const stayId = qr === 'a'.repeat(64) ? options.stayA : qr === 'b'.repeat(64) ? options.stayB : '';
          if (!stayId) {
            status = 404;
            body = { success: false, error: 'QR not recognised' };
          } else {
            const token = stayId === options.stayA ? options.tokenA : options.tokenB;
            body = {
              success: true,
              session_token: token,
              expires_in_hours: 24,
              hotel: { name: 'Grand Hotel', phone: '9999999999' },
              branding: {
                hotel: { name: 'Grand Hotel', tagline: 'Sea breeze', primary_color: '#0f766e', logo_data_url: 'data:image/png;base64,AAAA' }
              },
              room: { number: '101' },
              guest: { name: 'Guest One' },
              stay: { stay_id: stayId, stay_number: 'ST-1' }
            };
          }
        } else if (request.path === '/api/v1/auth/login') {
          const username = String((request.body as Record<string, unknown>)?.username || '');
          if (username === 'reception' && (request.body as Record<string, unknown>)?.password === 'secret') {
            body = { success: true, token: 'pms-jwt-token', user: { full_name: 'Reception Staff', role: 'front_desk' } };
          } else {
            status = 401;
            body = { success: false, error: 'Invalid credentials' };
          }
        } else if (request.path.startsWith('/api/v1/guest-room/')) {
          const token = String(request.headers['x-guest-session'] || '');
          const stayId = token === options.tokenA ? options.stayA : token === options.tokenB ? options.stayB : '';
          if (!stayId || !options.activeStays.has(stayId)) {
            status = 403;
            body = { success: false, error: 'This stay has ended. Please contact reception.' };
          } else if (request.path.endsWith('/branding')) {
            body = { success: true, hotel: { name: 'Grand Hotel', logo_data_url: 'data:image/png;base64,AAAA' } };
          } else if (request.path.endsWith('/menu')) {
            body = { success: true, categories: [{ name: 'Main' }], items: [{ id: 'item-1', name: 'Tea', price: 40 }] };
          } else if (request.path.endsWith('/orders') && request.method === 'GET') {
            body = { success: true, orders: [] };
          } else if (request.path.endsWith('/orders') && request.method === 'POST') {
            body = { success: true, message: 'Order sent to the kitchen.', order: { id: 'order-1' } };
          } else if (request.path.endsWith('/branding')) {
            body = { success: true, hotel: { name: 'Grand Hotel' } };
          } else {
            body = { success: true, path: request.path, stay: stayId };
          }
        } else if (request.path.startsWith('/api/v1/')) {
          if (request.headers.authorization !== 'Bearer pms-jwt-token') {
            status = 401;
            body = { success: false, error: 'Authentication required' };
          } else {
            body = { success: true, path: request.path, method: request.method, auth: request.headers.authorization };
          }
        }
        await respondRelay(store, connection, { requestId: request.id, status, body });
      }
    } catch (err) {
      // Keep polling; tests assert on the operation itself.
    }
  };
  timer = setInterval(tick, 15);
  return async () => {
    running = false;
    if (timer) clearInterval(timer);
  };
}

test('Nexuzy PMS Cloud — admin MFA, connections, relay, guest, domains and tenant isolation', async () => {
  const store = new MemoryStore();
  const admin = await adminLogin(store);
  assert.ok(await verifyAdminSession(store, admin.token!), 'admin session is valid');
  assert.equal((await verifyAdminSession(store, 'bad-token')), null, 'bad admin token is refused');

  // Wrong MFA code is refused and a used challenge cannot be replayed.
  const challenge = await loginAdmin(store, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, ip: '2.2.2.2' });
  await assert.rejects(
    () => loginAdmin(store, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD, code: '000000', challenge: challenge.challenge, ip: '2.2.2.2' }),
    /authenticator code/i,
    'wrong MFA code must be refused'
  );
  await store.del('nxp:rl:admin-mfa:2.2.2.2:admin@nexuzy.in');

  // Sensitive actions require reauthentication.
  await assert.rejects(
    () => createConnection(store, admin.session!, { name: 'No Reauth Hotel' }),
    /Confirm your password/i,
    'connection creation without reauth is refused'
  );
  const reauth = await issueReauth(store, admin.session!, { password: ADMIN_PASSWORD, code: totpCode(TOTP_SECRET) });

  const hotelA = await readyHotel(store, admin.session!, 'Grand Hotel');
  assert.match(hotelA.connectionId, /^nxh_/);
  assert.match(hotelA.device_id, /^nxd_/);

  // One-time enrollment secret cannot be used twice.
  const rawA = await getConnection(store, hotelA.connectionId);
  assert.ok(rawA?.enrollment.usedAt, 'enrollment secret is marked used');
  await assert.rejects(
    () => enrollDevice(store, { connectionId: hotelA.connectionId, enrollmentSecret: 'nxes_wrong' }),
    /already used|not valid/i
  );

  // Heartbeat with a valid signature, then reject replay and bad signature.
  const heartbeatBody = JSON.stringify({ agent_version: '1.4.6' });
  const headers = signedHeaders(hotelA.device_id, hotelA.device_secret, 'POST', '/api/pms/heartbeat', heartbeatBody);
  const firstAuth = await authenticateDevice(store, { headers, method: 'POST', path: '/api/pms/heartbeat', body: heartbeatBody });
  await heartbeatDevice(store, firstAuth.connection, firstAuth.device, { agentVersion: '1.4.6' });
  const health = await connectionHealth(store, firstAuth.connection);
  assert.equal(health.online, true, 'fresh heartbeat marks connection online');
  await assert.rejects(
    () => authenticateDevice(store, { headers, method: 'POST', path: '/api/pms/heartbeat', body: heartbeatBody }),
    /Repeated device request nonce/i,
    'replayed signed request is refused'
  );
  const badHeaders = signedHeaders(hotelA.device_id, 'wrong-secret', 'POST', '/api/pms/heartbeat', heartbeatBody);
  await assert.rejects(
    () => authenticateDevice(store, { headers: badHeaders, method: 'POST', path: '/api/pms/heartbeat', body: heartbeatBody }),
    /signature is not valid/i,
    'bad device signature is refused'
  );

  // Second hotel for tenant isolation.
  const hotelB = await readyHotel(store, admin.session!, 'Beach Hotel');

  const options = {
    stayA: 'stay-A',
    stayB: 'stay-B',
    tokenA: '1'.repeat(64),
    tokenB: '2'.repeat(64),
    activeStays: new Set(['stay-A'])
  };
  const stopA = startSimulator(store, hotelA.connectionId, options);
  const stopB = startSimulator(store, hotelB.connectionId, { ...options, activeStays: new Set() });

  try {
    // Staff remote sign-in and supported operations.
    await assert.rejects(
      () => staffLogin(store, hotelA.connectionId, { username: 'reception', password: 'wrong', ip: '3.3.3.3' }),
      /invalid credentials|not correct/i
    );
    const staff = await staffLogin(store, hotelA.connectionId, { username: 'reception', password: 'secret', ip: '3.3.3.3' });
    assert.ok(staff.token);
    const stays = await staffRequest(store, staff.token, hotelA.connectionId, { method: 'GET', path: '/api/v1/stays/in-house' });
    assert.equal(stays.status, 200);
    assert.equal((stays.body as Record<string, unknown>).path, '/api/v1/stays/in-house');
    await assert.rejects(
      () => staffRequest(store, staff.token, hotelA.connectionId, { method: 'GET', path: '/api/v1/settings' }),
      /not available through remote access/i
    );
    // Staff session from hotel A cannot be used on hotel B.
    await assert.rejects(
      () => staffRequest(store, staff.token, hotelB.connectionId, { method: 'GET', path: '/api/v1/rooms' }),
      /another hotel connection/i
    );
    assert.ok((await listActiveStaffClients(store, hotelA.connectionId)).length >= 1, 'active remote staff client is listed');

    // Native -> cloud live notification events.
    await pushEvents(store, hotelA.connectionId, [{
      type: 'notification',
      type_id: 'guest.request',
      title: 'Room 101 · Housekeeping',
      message: 'Fresh towels',
      severity: 'info',
      created_at: new Date().toISOString()
    }]);
    const events = await staffEvents(store, staff.token, hotelA.connectionId, 0);
    assert.equal(events.length, 1, 'live notification is delivered to remote staff');
    assert.equal(events[0].title, 'Room 101 · Housekeeping');
    const noNew = await staffEvents(store, staff.token, hotelA.connectionId, Number(events[0].seq));
    assert.equal(noNew.length, 0, 'event cursor prevents repeats');

    // Guest resolve over internet, stay-bound session, orders and requests.
    const resolved = await resolveGuestOnCloud(store, hotelA.connectionId, 'a'.repeat(64));
    assert.ok(resolved.session_token, 'guest receives stay-bound session token');
    assert.equal((resolved.stay as Record<string, unknown>).stay_id, undefined, 'internal stay id is not exposed to the guest');
    const menu = await guestRequestOnCloud(store, hotelA.connectionId, {
      method: 'GET', suffix: 'menu', token: options.tokenA
    });
    assert.equal(menu.status, 200);
    const order = await guestRequestOnCloud(store, hotelA.connectionId, {
      method: 'POST', suffix: 'orders', token: options.tokenA, body: { items: [{ menu_item_id: 'item-1', quantity: 1 }] }
    });
    assert.equal((order.body as Record<string, unknown>).success, true);

    // Guest token from hotel A cannot read hotel B.
    await assert.rejects(
      () => guestRequestOnCloud(store, hotelB.connectionId, { method: 'GET', suffix: 'menu', token: options.tokenA }),
      /session has ended/i
    );

    // Checkout invalidation through cloud ends old token and forces expired state.
    await invalidateStayOnCloud(store, hotelA.connectionId, options.stayA, 'checked_out');
    await assert.rejects(
      () => guestRequestOnCloud(store, hotelA.connectionId, { method: 'GET', suffix: 'menu', token: options.tokenA }),
      /session has ended/i,
      'old guest token is rejected after checkout invalidation'
    );
    assert.ok((await listEvents(store, hotelA.connectionId, 0)).some((e) => e.type === 'checkout_invalidation'));

    // New guest check-in: new stay gets a new session; old token stays refused.
    options.activeStays.add(options.stayB);
    const resolvedNew = await resolveGuestOnCloud(store, hotelA.connectionId, 'b'.repeat(64));
    assert.equal((resolvedNew.stay as Record<string, unknown>).stay_number, 'ST-1');
    const newMenu = await guestRequestOnCloud(store, hotelA.connectionId, { method: 'GET', suffix: 'menu', token: options.tokenB });
    assert.equal(newMenu.status, 200, 'new stay token works');
    await assert.rejects(
      () => guestRequestOnCloud(store, hotelA.connectionId, { method: 'GET', suffix: 'menu', token: options.tokenA }),
      /session has ended/i,
      'old stay token never authorizes the new guest'
    );

    // Native rejects an ended stay (in case the invalidation push was missed).
    options.activeStays.delete(options.stayB);
    await assert.rejects(
      () => guestRequestOnCloud(store, hotelA.connectionId, { method: 'GET', suffix: 'orders', token: options.tokenB }),
      /stay has ended|session has ended/i,
      'native ended-stay rejection forces an expired guest session'
    );
  } catch (err) {
    await stopA();
    await stopB();
    throw err;
  }

  // Domain management and host boundary.
  const domain = await addDomain(store, admin.session!, { connectionId: hotelA.connectionId, hostname: 'guest.grandhotel.com', type: 'guest' });
  assert.equal(domain.status, 'pending_dns');
  assert.ok(domain.dnsRecords.some((r) => r.type === 'TXT' && r.value.includes('nexuzy-verify=')));
  assert.ok(domain.dnsRecords.some((r) => r.type === 'CNAME'));
  await assert.rejects(
    () => addDomain(store, admin.session!, { connectionId: hotelB.connectionId, hostname: 'guest.grandhotel.com', type: 'guest' }),
    /already assigned/i,
    'same hostname cannot belong to two hotels'
  );
  await assert.rejects(
    () => activateDomain(store, admin.session!, 'guest.grandhotel.com'),
    /Verify the DNS records/i,
    'unverified domain cannot be activated'
  );
  const notReady = await verifyDomain(store, admin.session!, 'guest.grandhotel.com', { resolver: async () => [] });
  assert.equal(notReady.status, 'pending_dns');
  const ready = await verifyDomain(store, admin.session!, 'guest.grandhotel.com', {
    resolver: async (name, type) => {
      if (type === 'TXT') return [`nexuzy-verify=${domain.verificationToken}`];
      if (type === 'CNAME') return ['cname.vercel-dns.com.'];
      return [];
    }
  });
  assert.equal(ready.status, 'verified');
  const active = await activateDomain(store, admin.session!, 'guest.grandhotel.com');
  assert.equal(active.status, 'active');
  const resolvedHost = await resolveHostname(store, 'guest.grandhotel.com');
  assert.equal(resolvedHost?.connectionId, hotelA.connectionId);
  assert.equal(resolvedHost?.type, 'guest');
  assert.equal(await guestBaseUrlForConnection(store, hotelA.connectionId), 'https://guest.grandhotel.com');
  assert.equal((await domainHealth('guest.grandhotel.com', { resolver: async () => ['cname.vercel-dns.com'] })).dns_ok, true);
  await enforceHostHotel(store, 'guest.grandhotel.com', hotelA.connectionId);
  await assert.rejects(() => enforceHostHotel(store, 'guest.grandhotel.com', hotelB.connectionId), /not assigned/i);
  await assert.rejects(() => revokeDomain(store, admin.session!, 'guest.grandhotel.com', ''), /Confirm your password/i);
  const reauth2 = await issueReauth(store, admin.session!, { password: ADMIN_PASSWORD, code: totpCode(TOTP_SECRET) });
  await revokeDomain(store, admin.session!, 'guest.grandhotel.com', reauth2.reauth_token);
  assert.equal(await resolveHostname(store, 'guest.grandhotel.com'), null, 'revoked domain no longer routes');
  assert.equal(await guestBaseUrlForConnection(store, hotelA.connectionId), `https://guest.nexuzy.in/g/${hotelA.connectionId}`);

  // Suspend blocks remote access; resume restores it.
  await setConnectionStatus(store, admin.session!, hotelA.connectionId, 'suspend');
  await assert.rejects(
    () => staffLogin(store, hotelA.connectionId, { username: 'reception', password: 'secret' }),
    /not available/i
  );
  await setConnectionStatus(store, admin.session!, hotelA.connectionId, 'resume');
  const back = await staffLogin(store, hotelA.connectionId, { username: 'reception', password: 'secret', ip: '4.4.4.4' });
  assert.ok(back.token);
  await stopA();
  await stopB();

  // Credential rotation: old device key is refused, new key works.
  const reauth3 = await issueReauth(store, admin.session!, { password: ADMIN_PASSWORD, code: totpCode(TOTP_SECRET) });
  const rotated = await rotateDeviceCredentials(store, admin.session!, hotelA.connectionId, hotelA.device_id, reauth3.reauth_token);
  const oldKeyHeaders = signedHeaders(hotelA.device_id, hotelA.device_secret, 'POST', '/api/pms/heartbeat', '{}');
  await assert.rejects(
    () => authenticateDevice(store, { headers: oldKeyHeaders, method: 'POST', path: '/api/pms/heartbeat', body: '{}' }),
    /signature is not valid/i
  );
  const newKeyHeaders = signedHeaders(rotated.device_id, rotated.device_secret, 'POST', '/api/pms/heartbeat', '{}');
  const afterRotate = await authenticateDevice(store, { headers: newKeyHeaders, method: 'POST', path: '/api/pms/heartbeat', body: '{}' });
  assert.equal(afterRotate.connection.id, hotelA.connectionId);

  // Device revocation blocks the device.
  const reauth4 = await issueReauth(store, admin.session!, { password: ADMIN_PASSWORD, code: totpCode(TOTP_SECRET) });
  await revokeDevice(store, admin.session!, hotelA.connectionId, rotated.device_id, reauth4.reauth_token);
  const revokedHeaders = signedHeaders(rotated.device_id, rotated.device_secret, 'POST', '/api/pms/heartbeat', '{}');
  await assert.rejects(
    () => authenticateDevice(store, { headers: revokedHeaders, method: 'POST', path: '/api/pms/heartbeat', body: '{}' }),
    /not registered|revoked/i
  );

  // Dual branding is fixed per contract and never shared.
  const branding = normalizeBranding({
    hotel: { name: 'Grand Hotel', tagline: 'Sea breeze', primary_color: '#0f766e', logo_data_url: 'data:image/png;base64,AAAA' }
  });
  assert.equal(branding.platform.name, 'Nexuzy PMS');
  assert.equal(branding.platform.attribution, 'Powered by Nexuzy PMS');
  assert.equal(branding.platform.developer, 'Developed by Nexuzy Lab');
  assert.equal(branding.hotel.name, 'Grand Hotel');
  assert.equal(branding.platform.logo_url, PLATFORM_BRANDING.logo_url);

  // Audit trail exists and logout revokes the admin session.
  const audit = await listAudit(store, 200);
  assert.ok(audit.some((entry) => entry.action === 'connection.create'));
  assert.ok(audit.some((entry) => entry.action === 'device.enroll'));
  assert.ok(audit.some((entry) => entry.action === 'domain.activate'));
  await logoutAdmin(store, admin.token!);
  assert.equal(await verifyAdminSession(store, admin.token!), null);

  // Easy first-run setup: one admin account in the browser, no admin env variables.
  const savedEnv = {
    email: process.env.CLOUD_ADMIN_EMAIL,
    hash: process.env.CLOUD_ADMIN_PASSWORD_HASH,
    totp: process.env.CLOUD_ADMIN_TOTP_SECRET,
    role: process.env.CLOUD_ADMIN_ROLE
  };
  delete process.env.CLOUD_ADMIN_EMAIL;
  delete process.env.CLOUD_ADMIN_PASSWORD_HASH;
  delete process.env.CLOUD_ADMIN_TOTP_SECRET;
  delete process.env.CLOUD_ADMIN_ROLE;
  try {
    const guiStore = new MemoryStore();
    const freshStatus = await getAdminSetupStatus(guiStore);
    assert.equal(freshStatus.setup_required, true, 'fresh cloud asks for one admin account');
    const guiEmail = 'owner@cloud.test';
    const guiPassword = 'Owner-Password-123!';
    const created = await setupAdmin(guiStore, { email: guiEmail, password: guiPassword });
    assert.ok(created.token, 'creating the admin signs the user in');
    assert.equal(created.session.email, guiEmail);
    assert.equal(created.session.role, 'owner');
    assert.equal((await getAdminSetupStatus(guiStore)).setup_required, false);
    await assert.rejects(() => setupAdmin(guiStore, { email: 'second@cloud.test', password: guiPassword }), /already complete/i);
    assert.equal((await getAdminSecurity(guiStore, created.session)).two_factor_enabled, false);

    const before2fa = await loginAdmin(guiStore, { email: guiEmail, password: guiPassword, ip: '7.7.7.7' });
    assert.ok(before2fa.token, 'password-only login works when 2FA is off');
    assert.equal(before2fa.session?.mfa, false);
    const reauthNo2fa = await issueReauth(guiStore, before2fa.session!, { password: guiPassword, code: '' });
    assert.ok(reauthNo2fa.reauth_token, 're-auth works with password only when 2FA is off');

    const started = await beginTotpSetup(guiStore, created.session);
    assert.ok(started.secret.length >= 20, 'GUI 2FA setup generates a secret');
    assert.match(started.otpauth, /^otpauth:\/\/totp\//);
    const enabled = await enableTotp(guiStore, created.session, totpCode(started.secret));
    assert.equal(enabled.two_factor_enabled, true);
    assert.equal((await getAdminSecurity(guiStore, created.session)).two_factor_enabled, true);

    const challenge = await loginAdmin(guiStore, { email: guiEmail, password: guiPassword, ip: '8.8.8.8' });
    assert.equal(challenge.mfa_required, true, 'enabled 2FA is required on next sign-in');
    const second = await loginAdmin(guiStore, {
      email: guiEmail,
      password: guiPassword,
      code: totpCode(started.secret),
      challenge: challenge.challenge,
      ip: '8.8.8.8'
    });
    assert.ok(second.token, '2FA code from GUI setup signs in');
    assert.equal(second.session?.mfa, true);
  } finally {
    if (savedEnv.email === undefined) delete process.env.CLOUD_ADMIN_EMAIL; else process.env.CLOUD_ADMIN_EMAIL = savedEnv.email;
    if (savedEnv.hash === undefined) delete process.env.CLOUD_ADMIN_PASSWORD_HASH; else process.env.CLOUD_ADMIN_PASSWORD_HASH = savedEnv.hash;
    if (savedEnv.totp === undefined) delete process.env.CLOUD_ADMIN_TOTP_SECRET; else process.env.CLOUD_ADMIN_TOTP_SECRET = savedEnv.totp;
    if (savedEnv.role === undefined) delete process.env.CLOUD_ADMIN_ROLE; else process.env.CLOUD_ADMIN_ROLE = savedEnv.role;
  }
});

test('Nexuzy PMS Cloud — serverless storage is reported as non-persistent and needs a shared store', () => {
  const saved = {
    vercel: process.env.VERCEL,
    url: process.env.UPSTASH_REDIS_REST_URL,
    token: process.env.UPSTASH_REDIS_REST_TOKEN,
    kvUrl: process.env.KV_REST_API_URL,
    kvToken: process.env.KV_REST_API_TOKEN,
    store: process.env.CLOUD_STORE
  };
  try {
    process.env.VERCEL = '1';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    delete process.env.CLOUD_STORE;
    const serverless = storageInfo();
    assert.equal(serverless.mode, 'memory', 'serverless without KV does not pretend local files are persistent');
    assert.equal(serverless.persistent, false);
    assert.match(serverless.warning, /UPSTASH_REDIS_REST_URL/);
    process.env.UPSTASH_REDIS_REST_URL = 'https://example.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'token';
    const shared = storageInfo();
    assert.equal(shared.mode, 'upstash');
    assert.equal(shared.persistent, true);
  } finally {
    const restore = (key: string, value: string | undefined) => {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    };
    restore('VERCEL', saved.vercel);
    restore('UPSTASH_REDIS_REST_URL', saved.url);
    restore('UPSTASH_REDIS_REST_TOKEN', saved.token);
    restore('KV_REST_API_URL', saved.kvUrl);
    restore('KV_REST_API_TOKEN', saved.kvToken);
    restore('CLOUD_STORE', saved.store);
  }
});

test('Nexuzy PMS Cloud — built-in file storage persists across restarts', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nxp-cloud-store-'));
  const file = path.join(dir, 'store.json');
  try {
    const first = new FileStore(file);
    await first.set('nxp:test:value', 'saved', 60);
    await first.set('nxp:test:short', 'old', 0.05);
    const second = new FileStore(file);
    assert.equal(await second.get('nxp:test:value'), 'saved', 'file store reloads saved data');
    assert.deepEqual(await second.keys('nxp:test:'), ['nxp:test:value', 'nxp:test:short']);
    await second.del('nxp:test:value');
    await new Promise((resolve) => setTimeout(resolve, 80));
    const third = new FileStore(file);
    assert.equal(await third.get('nxp:test:value'), null, 'deleted data stays deleted');
    assert.equal(await third.get('nxp:test:short'), null, 'expired data is removed');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
