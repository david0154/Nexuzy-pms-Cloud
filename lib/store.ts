import fs from 'node:fs';
import path from 'node:path';
import type { KeyValueStore } from './types.ts';

interface MemoryEntry {
  value: string;
  expiresAt: number | null;
}

export class MemoryStore implements KeyValueStore {
  private data = new Map<string, MemoryEntry>();

  private live(key: string): MemoryEntry | null {
    const entry = this.data.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      return null;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.live(key);
    return entry ? entry.value : null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const ttl = Number(ttlSeconds);
    const expiresAt = Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : null;
    this.data.set(key, { value: String(value), expiresAt });
  }

  async del(key: string): Promise<void> {
    this.data.delete(key);
  }

  async keys(prefix: string): Promise<string[]> {
    const now = Date.now();
    const out: string[] = [];
    for (const [key, entry] of this.data.entries()) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.data.delete(key);
        continue;
      }
      if (key.startsWith(prefix)) out.push(key);
    }
    return out;
  }
}

export function getDataDir(): string {
  const configured = String(process.env.CLOUD_DATA_DIR || '').trim();
  if (configured) return path.resolve(configured);
  return path.join(process.cwd(), '.cloud-data');
}

// Built-in zero-setup storage for a single cloud server. It keeps temporary
// relay/session state and the cloud admin account in one private JSON file.
// Writes are atomic. If the folder is read-only (for example a serverless
// deployment), it falls back to in-memory storage for the current process.
export class FileStore implements KeyValueStore {
  private data = new Map<string, MemoryEntry>();
  private file: string;
  private diskAvailable = true;

  constructor(filePath?: string) {
    this.file = filePath || path.join(getDataDir(), 'store.json');
    this.load();
  }

  private load(): void {
    try {
      if (!fs.existsSync(this.file)) return;
      const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8')) as unknown;
      if (!Array.isArray(parsed)) return;
      for (const item of parsed) {
        if (!Array.isArray(item) || item.length !== 2) continue;
        const key = String(item[0]);
        const raw = item[1] as { value?: unknown; expiresAt?: unknown };
        const expiresAt = typeof raw?.expiresAt === 'number' ? raw.expiresAt : null;
        if (expiresAt !== null && expiresAt <= Date.now()) continue;
        this.data.set(key, { value: String(raw?.value ?? ''), expiresAt });
      }
    } catch {
      // A damaged or unreadable file must not stop the cloud from starting.
    }
  }

  private persist(): void {
    if (!this.diskAvailable) return;
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const temp = `${this.file}.${process.pid}.tmp`;
      const entries = [...this.data.entries()].filter(([, entry]) => entry.expiresAt === null || entry.expiresAt > Date.now());
      fs.writeFileSync(temp, JSON.stringify(entries), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(temp, this.file);
    } catch {
      this.diskAvailable = false;
    }
  }

  private live(key: string, persistExpired = false): MemoryEntry | null {
    const entry = this.data.get(key);
    if (!entry) return null;
    if (entry.expiresAt !== null && entry.expiresAt <= Date.now()) {
      this.data.delete(key);
      if (persistExpired) this.persist();
      return null;
    }
    return entry;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.live(key, true);
    return entry ? entry.value : null;
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const ttl = Number(ttlSeconds);
    const expiresAt = Number.isFinite(ttl) && ttl > 0 ? Date.now() + ttl * 1000 : null;
    this.data.set(key, { value: String(value), expiresAt });
    this.persist();
  }

  async del(key: string): Promise<void> {
    this.data.delete(key);
    this.persist();
  }

  async keys(prefix: string): Promise<string[]> {
    const now = Date.now();
    const out: string[] = [];
    let changed = false;
    for (const [key, entry] of this.data.entries()) {
      if (entry.expiresAt !== null && entry.expiresAt <= now) {
        this.data.delete(key);
        changed = true;
        continue;
      }
      if (key.startsWith(prefix)) out.push(key);
    }
    if (changed) this.persist();
    return out;
  }
}

export class UpstashRestStore implements KeyValueStore {
  private url: string;
  private token: string;

  constructor(url: string, token: string) {
    this.url = url.replace(/\/+$/, '');
    this.token = token;
  }

  private async command(args: Array<string | number>): Promise<unknown> {
    const res = await fetch(this.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(args),
      cache: 'no-store'
    });
    if (!res.ok) throw new Error(`Cloud store request failed with HTTP ${res.status}`);
    const data = await res.json() as { result?: unknown; error?: string };
    if (data.error) throw new Error(`Cloud store error: ${data.error}`);
    return data.result;
  }

  async get(key: string): Promise<string | null> {
    const result = await this.command(['GET', key]);
    return result === null || result === undefined ? null : String(result);
  }

  async set(key: string, value: string, ttlSeconds?: number): Promise<void> {
    const ttl = Number(ttlSeconds);
    if (Number.isFinite(ttl) && ttl > 0) {
      await this.command(['SET', key, String(value), 'EX', Math.max(1, Math.ceil(ttl))]);
    } else {
      await this.command(['SET', key, String(value)]);
    }
  }

  async del(key: string): Promise<void> {
    await this.command(['DEL', key]);
  }

  async keys(prefix: string): Promise<string[]> {
    const out: string[] = [];
    let cursor = '0';
    do {
      const result = await this.command(['SCAN', cursor, 'MATCH', `${prefix}*`, 'COUNT', 200]) as [string, string[]];
      cursor = String(result[0]);
      for (const key of result[1] || []) out.push(String(key));
    } while (cursor !== '0');
    return out;
  }
}

const GLOBAL_STORE_KEY = '__nexuzyPmsCloudStore';

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.NETLIFY ||
    process.env.CF_PAGES
  );
}

export interface StorageInfo {
  mode: 'upstash' | 'file' | 'memory';
  persistent: boolean;
  warning: string;
}

export function storageInfo(): StorageInfo {
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  if (url && token) return { mode: 'upstash', persistent: true, warning: '' };
  if (process.env.CLOUD_STORE === 'memory' || isServerlessRuntime()) {
    return {
      mode: 'memory',
      persistent: false,
      warning: 'This serverless instance has no shared store. Add UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and KV_REST_API_TOKEN) and set CLOUD_SIGNING_PEPPER. Otherwise the admin account and hotel connections disappear when the instance restarts.'
    };
  }
  return { mode: 'file', persistent: true, warning: '' };
}

export function getStore(): KeyValueStore {
  const g = globalThis as unknown as Record<string, KeyValueStore | undefined>;
  if (g[GLOBAL_STORE_KEY]) return g[GLOBAL_STORE_KEY] as KeyValueStore;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
  const store = url && token
    ? new UpstashRestStore(url, token)
    : storageInfo().mode === 'memory'
      ? new MemoryStore()
      : new FileStore();
  g[GLOBAL_STORE_KEY] = store;
  return store;
}

export async function readJson<T>(store: KeyValueStore, key: string): Promise<T | null> {
  const raw = await store.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeJson(store: KeyValueStore, key: string, value: unknown, ttlSeconds?: number): Promise<void> {
  await store.set(key, JSON.stringify(value), ttlSeconds);
}
