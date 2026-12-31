import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getDataDir } from './store.ts';

let fallbackPepper: string | null = null;

function isServerlessRuntime(): boolean {
  return Boolean(
    process.env.VERCEL ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.NETLIFY ||
    process.env.CF_PAGES
  );
}

export function signingPepperStatus(): {
  available: boolean;
  mode: 'environment' | 'local_file' | 'missing';
} {
  if (process.env.CLOUD_SIGNING_PEPPER) return { available: true, mode: 'environment' };
  if (isServerlessRuntime()) return { available: false, mode: 'missing' };
  return { available: true, mode: 'local_file' };
}

function signingPepper(): string {
  const fromEnv = process.env.CLOUD_SIGNING_PEPPER;
  if (fromEnv) return fromEnv;
  if (isServerlessRuntime()) {
    throw new Error(
      'CLOUD_SIGNING_PEPPER is required in serverless deployments. Set the same stable value for every Cloud API instance.'
    );
  }
  if (fallbackPepper) return fallbackPepper;
  try {
    const dir = getDataDir();
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, 'pepper');
    if (fs.existsSync(file)) {
      const saved = fs.readFileSync(file, 'utf8').trim();
      if (saved) {
        fallbackPepper = saved;
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(file, generated, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    fallbackPepper = generated;
    return generated;
  } catch (err) {
    // Another local process may have created the key between existsSync and wx.
    if ((err as NodeJS.ErrnoException).code === 'EEXIST') {
      const saved = fs.readFileSync(path.join(getDataDir(), 'pepper'), 'utf8').trim();
      if (saved) {
        fallbackPepper = saved;
        return saved;
      }
    }
    // A local server must never silently switch signing keys between processes.
    throw new Error('Unable to read or create the persistent local Cloud signing key.', { cause: err });
  }
}

export function sha256Hex(value: string | Buffer): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmacHex(secret: string, value: string): string {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function safeEqualHex(a: string, b: string): boolean {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

export function hashSecret(secret: string): string {
  return hmacHex(signingPepper(), String(secret));
}

export function hashApiToken(token: string): string {
  return sha256Hex(`nxp-token:${token}`);
}

function secretKey(): Buffer {
  return crypto.createHash('sha256').update(`nexuzy-cloud-secret-store:${signingPepper()}`).digest();
}

// Device secrets must be recoverable for HMAC verification. They are sealed
// with AES-256-GCM and never returned by any admin API after enrolment.
export function sealSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secretKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return `s1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${encrypted.toString('base64')}`;
}

export function openSecret(sealed: string): string {
  const parts = String(sealed || '').split(':');
  if (parts.length !== 4 || parts[0] !== 's1') return '';
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(parts[1], 'base64'));
    decipher.setAuthTag(Buffer.from(parts[2], 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(parts[3], 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export interface SignedRequestInput {
  deviceId: string;
  secret: string;
  method: string;
  path: string;
  body: string;
  timestamp?: string;
  nonce?: string;
}

export function canonicalRequest(method: string, path: string, timestamp: string, nonce: string, body: string): string {
  return [String(method).toUpperCase(), path, timestamp, nonce, sha256Hex(body || '')].join('\n');
}

export function signDeviceRequest(input: SignedRequestInput): Record<string, string> {
  const timestamp = input.timestamp || String(Date.now());
  const nonce = input.nonce || randomToken(16);
  const signature = hmacHex(
    input.secret,
    canonicalRequest(input.method, input.path, timestamp, nonce, input.body || '')
  );
  return {
    'x-nxp-device-id': input.deviceId,
    'x-nxp-timestamp': timestamp,
    'x-nxp-nonce': nonce,
    'x-nxp-signature': signature
  };
}

export function verifyDeviceSignature(input: {
  secret: string;
  method: string;
  path: string;
  timestamp: string;
  nonce: string;
  body: string;
  signature: string;
}): boolean {
  const expected = hmacHex(
    input.secret,
    canonicalRequest(input.method, input.path, input.timestamp, input.nonce, input.body || '')
  );
  return safeEqualHex(expected, input.signature || '');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = String(stored || '').split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const salt = Buffer.from(parts[1], 'hex');
    const expected = Buffer.from(parts[2], 'hex');
    const derived = crypto.scryptSync(String(password), salt, expected.length);
    return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
  } catch {
    return false;
  }
}
