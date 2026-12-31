#!/usr/bin/env node
// One-command start for non-technical users.
// Installs packages if needed, builds, then starts the cloud panel on this computer.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWindows = process.platform === 'win32';
const port = String(process.env.PORT || '3000');
const url = `http://127.0.0.1:${port}`;

function run(args, label) {
  console.log(`\n[${label}]`);
  const result = spawnSync('npm', args, {
    cwd: root,
    stdio: 'inherit',
    shell: isWindows
  });
  if (result.status !== 0) {
    console.error(`\n${label} failed. Check the message above.`);
    process.exit(result.status || 1);
  }
}

function openBrowser(target) {
  try {
    if (isWindows) {
      spawn('cmd', ['/c', 'start', '', target], { stdio: 'ignore', detached: true }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [target], { stdio: 'ignore', detached: true }).unref();
    } else {
      spawn('xdg-open', [target], { stdio: 'ignore', detached: true }).unref();
    }
  } catch {
    // Opening the browser is optional. The address is printed below.
  }
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 20 || (major === 20 && minor < 9)) {
  console.error('Node.js 20.9 or newer is required. Install it from https://nodejs.org and run this again.');
  process.exit(1);
}

if (!fs.existsSync(path.join(root, 'node_modules', 'next', 'package.json'))) {
  run(['install', '--no-audit', '--no-fund'], 'Installing packages (first time only)');
}

run(['run', 'build'], 'Building Nexuzy PMS Cloud');

console.log('\nNexuzy PMS Cloud is ready.');
console.log(`Cloud admin:   ${url}/admin`);
console.log(`Staff portal:  ${url}/staff`);
console.log(`Health check:  ${url}/api/health`);
console.log('\nFirst time: open Cloud admin, create the one admin account, then scan the QR code to turn on 2FA.');
console.log('Staff do not need cloud accounts. They sign in at the Staff portal with their own Nexuzy PMS username and password.');
console.log(`Local data folder: ${path.join(root, '.cloud-data')} (keep this folder safe).`);
console.log('Keep this window open while cloud is running. Press Ctrl+C to stop.');

const child = spawn('npm', ['run', 'start', '--', '-H', '127.0.0.1', '-p', port], {
  cwd: root,
  stdio: 'inherit',
  shell: isWindows
});

setTimeout(() => openBrowser(`${url}/admin`), 2500);

child.on('exit', (code) => process.exit(code ?? 0));
process.on('SIGINT', () => {
  child.kill('SIGINT');
});
process.on('SIGTERM', () => {
  child.kill('SIGTERM');
});
