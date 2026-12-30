#!/usr/bin/env node
// Generate a CLOUD_ADMIN_PASSWORD_HASH value for cloud/.env
// Usage: node scripts/hash-password.mjs "your-strong-password"
import crypto from 'node:crypto';

export function hash(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(String(password), salt, 32);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1].endsWith('hash-password.mjs')) {
  const password = process.argv[2];
  if (!password || password.length < 10) {
    console.error('Enter a password of at least 10 characters.');
    process.exit(1);
  }
  console.log(hash(password));
}
