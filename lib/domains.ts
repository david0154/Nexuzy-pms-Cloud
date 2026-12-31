import type { AdminSession, DomainRecord, KeyValueStore } from './types.ts';
import { HttpError } from './errors.ts';
import { randomToken } from './crypto.ts';
import { PREFIX, audit, requireReauth, requireRole } from './security.ts';
import { getConnection } from './connections.ts';
import { readJson, writeJson } from './store.ts';

const DOMAIN_INDEX = `${PREFIX}domain:index`;
const HOSTNAME_RE = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;

export function baseHosts(): string[] {
  const configured = (process.env.CLOUD_BASE_HOSTS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return [...new Set([
    ...configured,
    'cloudpms.nexuzy.in',
    'apipms.nexuzy.in',
    'guest.nexuzy.in',
    'cloudpms.devilone.in',
    'apipms.devilone.in',
    'guest.devilone.in'
  ])];
}

export function isBaseHost(host: string): boolean {
  const clean = String(host || '').split(':')[0].toLowerCase();
  if (!clean) return true;
  if (clean === 'localhost' || clean === '127.0.0.1') return true;
  if (clean.endsWith('.vercel.app')) return true;
  return baseHosts().includes(clean);
}

function normalizeHostname(value: string): string {
  let host = String(value || '').trim().toLowerCase();
  host = host.replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.$/, '');
  if (!HOSTNAME_RE.test(host)) throw new HttpError(400, 'Enter a valid domain such as guest.hotelname.com.');
  return host;
}

function vercelTarget(): string {
  return (process.env.VERCEL_CNAME_TARGET || 'e498b5523b7c4b0d.vercel-dns-017.com').trim();
}

function buildDnsRecords(hostname: string, token: string): Array<{ type: string; name: string; value: string }> {
  return [
    { type: 'CNAME', name: hostname, value: vercelTarget() },
    { type: 'TXT', name: `_nexuzy-verify.${hostname}`, value: `nexuzy-verify=${token}` }
  ];
}

export async function listDomains(store: KeyValueStore, connectionId?: string): Promise<DomainRecord[]> {
  const index = (await readJson<string[]>(store, DOMAIN_INDEX)) || [];
  const out: DomainRecord[] = [];
  for (const hostname of index) {
    const record = await readJson<DomainRecord>(store, `${PREFIX}domain:${hostname}`);
    if (!record || isBaseHost(hostname)) continue;
    if (connectionId && record.connectionId !== connectionId) continue;
    out.push(record);
  }
  return out;
}

export async function getDomain(store: KeyValueStore, hostname: string): Promise<DomainRecord | null> {
  return readJson<DomainRecord>(store, `${PREFIX}domain:${normalizeHostname(hostname)}`);
}

export async function addDomain(
  store: KeyValueStore,
  admin: AdminSession,
  input: { connectionId: string; hostname: string; type: 'guest' | 'pms' }
): Promise<DomainRecord> {
  requireRole(admin, ['owner', 'operator']);
  const hostname = normalizeHostname(input.hostname);
  const type = input.type === 'pms' ? 'pms' : 'guest';
  if (isBaseHost(hostname)) throw new HttpError(400, 'Use a hotel-owned domain, not a Nexuzy base domain.');
  const connection = await getConnection(store, input.connectionId);
  if (!connection) throw new HttpError(404, 'Hotel connection was not found.');
  if (connection.status === 'revoked') throw new HttpError(409, 'A revoked connection cannot manage domains.');

  const existing = await getDomain(store, hostname);
  if (existing && existing.connectionId !== connection.id && existing.status !== 'revoked') {
    throw new HttpError(409, 'This domain is already assigned to another hotel connection.');
  }
  const verificationToken = randomToken(12);
  const record: DomainRecord = {
    hostname,
    connectionId: connection.id,
    type,
    status: 'pending_dns',
    verificationToken,
    dnsRecords: buildDnsRecords(hostname, verificationToken),
    createdAt: existing && existing.status === 'revoked' ? existing.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  await writeJson(store, `${PREFIX}domain:${hostname}`, record, 400 * 24 * 3600);
  const index = (await readJson<string[]>(store, DOMAIN_INDEX)) || [];
  if (!index.includes(hostname)) index.push(hostname);
  await writeJson(store, DOMAIN_INDEX, index, 400 * 24 * 3600);
  await audit(store, { actor: admin.email, action: 'domain.add', target: hostname, details: { connectionId: connection.id, type } });
  return record;
}

export type DnsResolver = (name: string, type: string) => Promise<string[]>;

function normalizeDnsName(value: string): string {
  return String(value || '').trim().replace(/^"|"$/g, '').replace(/\.$/, '').toLowerCase();
}

async function dohResolver(name: string, type: string): Promise<string[]> {
  const query = new URLSearchParams({ name, type });
  const providers = [
    { url: `https://cloudflare-dns.com/dns-query?${query}`, headers: { accept: 'application/dns-json' } },
    { url: `https://dns.google/resolve?${query}`, headers: { accept: 'application/json' } }
  ];
  for (const provider of providers) {
    try {
      const res = await fetch(provider.url, { headers: provider.headers, cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json() as { Answer?: Array<{ data?: string }> };
      const answers = (data.Answer || []).map((item) => String(item.data || '').trim()).filter(Boolean);
      if (answers.length) return answers;
    } catch { /* try the next public DNS resolver */ }
  }
  return [];
}

async function registerWithVercel(hostname: string): Promise<{ configured: boolean; records?: Array<{ type: string; name: string; value: string }>; error?: string }> {
  const token = process.env.VERCEL_TOKEN || '';
  const projectId = process.env.VERCEL_PROJECT_ID || '';
  if (!token || !projectId) return { configured: false };
  try {
    const res = await fetch(`https://api.vercel.com/v10/projects/${encodeURIComponent(projectId)}/domains`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: hostname })
    });
    const data = await res.json() as Record<string, unknown>;
    if (!res.ok && res.status !== 409) {
      return { configured: false, error: String(data.error && (data.error as Record<string, unknown>).message || `Vercel returned HTTP ${res.status}`) };
    }
    return { configured: true };
  } catch (err) {
    return { configured: false, error: err instanceof Error ? err.message : 'Vercel request failed' };
  }
}

export async function verifyDomain(
  store: KeyValueStore,
  admin: AdminSession,
  hostname: string,
  options: { resolver?: DnsResolver } = {}
): Promise<DomainRecord> {
  requireRole(admin, ['owner', 'operator']);
  const record = await getDomain(store, hostname);
  if (!record) throw new HttpError(404, 'Domain was not found.');
  if (record.status === 'revoked') throw new HttpError(409, 'A revoked domain cannot be verified.');
  const resolver = options.resolver || dohResolver;
  const txtName = `_nexuzy-verify.${record.hostname}`;
  const txtValues = await resolver(txtName, 'TXT').catch(() => [] as string[]);
  const expectedTxt = `nexuzy-verify=${record.verificationToken}`;
  const txtOk = txtValues.some((value) => normalizeDnsName(value).includes(expectedTxt));
  const cnameValues = await resolver(record.hostname, 'CNAME').catch(() => [] as string[]);
  const target = normalizeDnsName(vercelTarget());
  const cnameOk = cnameValues.some((value) => normalizeDnsName(value) === target);
  const vercel = await registerWithVercel(record.hostname);
  record.vercelConfigured = vercel.configured;
  record.lastError = vercel.error || undefined;
  record.updatedAt = new Date().toISOString();
  if (!txtOk || !cnameOk) {
    record.status = 'pending_dns';
    const problems: string[] = [];
    if (!txtOk) problems.push(`TXT ${txtName} is missing or does not match the current verification token${txtValues.length ? ` (found: ${txtValues.join(', ')})` : ''}`);
    if (!cnameOk) problems.push(`CNAME ${record.hostname} does not resolve to ${target}${cnameValues.length ? ` (found: ${cnameValues.join(', ')})` : ''}`);
    record.lastError = [record.lastError, `DNS verification incomplete: ${problems.join('; ')}. Adding a domain in Vercel does not create public DNS records at your DNS provider.`].filter(Boolean).join(' | ');
    await writeJson(store, `${PREFIX}domain:${record.hostname}`, record, 400 * 24 * 3600);
    await audit(store, { actor: admin.email, action: 'domain.verify', target: record.hostname, details: { verified: false } });
    return record;
  }
  record.status = 'verified';
  record.verifiedAt = new Date().toISOString();
  record.lastError = undefined;
  await writeJson(store, `${PREFIX}domain:${record.hostname}`, record, 400 * 24 * 3600);
  await audit(store, { actor: admin.email, action: 'domain.verify', target: record.hostname, details: { verified: true } });
  return record;
}

export async function activateDomain(store: KeyValueStore, admin: AdminSession, hostname: string): Promise<DomainRecord> {
  requireRole(admin, ['owner', 'operator']);
  const record = await getDomain(store, hostname);
  if (!record) throw new HttpError(404, 'Domain was not found.');
  if (record.status === 'revoked') throw new HttpError(409, 'A revoked domain cannot be activated.');
  if (record.status !== 'verified' && record.status !== 'active') {
    throw new HttpError(409, 'Verify the DNS records before activating this domain.');
  }
  const connection = await getConnection(store, record.connectionId);
  if (!connection || connection.status !== 'active') throw new HttpError(409, 'The hotel connection must be active.');
  record.status = 'active';
  record.activatedAt = record.activatedAt || new Date().toISOString();
  record.updatedAt = new Date().toISOString();
  await writeJson(store, `${PREFIX}domain:${record.hostname}`, record, 400 * 24 * 3600);
  await writeJson(store, `${PREFIX}hostmap:${record.hostname}`, { connectionId: record.connectionId, type: record.type }, 400 * 24 * 3600);
  await audit(store, { actor: admin.email, action: 'domain.activate', target: record.hostname });
  return record;
}

export async function revokeDomain(
  store: KeyValueStore,
  admin: AdminSession,
  hostname: string,
  reauthToken?: string
): Promise<DomainRecord> {
  requireRole(admin, ['owner', 'operator']);
  await requireReauth(store, admin, reauthToken);
  const record = await getDomain(store, hostname);
  if (!record) throw new HttpError(404, 'Domain was not found.');
  record.status = 'revoked';
  record.updatedAt = new Date().toISOString();
  await writeJson(store, `${PREFIX}domain:${record.hostname}`, record, 400 * 24 * 3600);
  await store.del(`${PREFIX}hostmap:${record.hostname}`);
  await audit(store, { actor: admin.email, action: 'domain.revoke', target: record.hostname });
  return record;
}

export async function resolveHostname(
  store: KeyValueStore,
  hostname: string
): Promise<{ connectionId: string; type: 'guest' | 'pms'; domain: DomainRecord } | null> {
  const clean = String(hostname || '').split(':')[0].toLowerCase();
  if (!clean || isBaseHost(clean)) return null;
  const mapping = await readJson<{ connectionId: string; type: 'guest' | 'pms' }>(store, `${PREFIX}hostmap:${clean}`);
  if (!mapping) return null;
  const domain = await getDomain(store, clean);
  if (!domain || domain.status !== 'active' || domain.connectionId !== mapping.connectionId) return null;
  const connection = await getConnection(store, mapping.connectionId);
  if (!connection || connection.status !== 'active') return null;
  return { connectionId: mapping.connectionId, type: mapping.type, domain };
}

export async function guestBaseUrlForConnection(store: KeyValueStore, connectionId: string): Promise<string> {
  const domains = (await listDomains(store, connectionId))
    .filter((item) => item.type === 'guest' && item.status === 'active')
    .sort((a, b) => String(a.activatedAt || '').localeCompare(String(b.activatedAt || '')));
  if (domains.length) return `https://${domains[0].hostname}`;
  const base = (process.env.CLOUD_GUEST_BASE || 'https://guest.devilone.in').replace(/\/+$/, '');
  return `${base}/g/${connectionId}`;
}

// A custom domain may only ever reach the hotel it is assigned to. Base cloud
// hosts rely on the authenticated session binding instead.
export async function enforceHostHotel(store: KeyValueStore, host: string, hotelId: string): Promise<void> {
  const clean = String(host || '').split(':')[0].toLowerCase();
  if (isBaseHost(clean)) return;
  const resolved = await resolveHostname(store, clean);
  if (!resolved || resolved.connectionId !== hotelId) {
    throw new HttpError(403, 'This domain is not assigned to that hotel connection.', 'HOST_MISMATCH');
  }
}

export async function domainHealth(hostname: string, options: { resolver?: DnsResolver } = {}): Promise<{
  hostname: string;
  dns_ok: boolean;
  cname: string[];
  txt: string[];
}> {
  const resolver = options.resolver || dohResolver;
  const [cname, txt] = await Promise.all([
    resolver(hostname, 'CNAME').catch(() => [] as string[]),
    resolver(`_nexuzy-verify.${hostname}`, 'TXT').catch(() => [] as string[])
  ]);
  const target = normalizeDnsName(vercelTarget());
  return { hostname, dns_ok: cname.some((value) => normalizeDnsName(value) === target), cname, txt };
}
