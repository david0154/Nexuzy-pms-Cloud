# Changelog

All notable changes to **Nexuzy PMS Cloud** are recorded here.

## [1.1.1] — 2026-12-31

### Fixed — deployment clarity and dependencies

- Clarified that cloud never stores hotel business data. Rooms, bookings, guests, bills and settings stay in the hotel PMS database and are relayed live. Cloud only keeps the minimum control data needed to run the relay (admin account, hotel connection pairing, device credentials, sessions, audit log and short-lived requests/responses).
- Added a `render.yaml` Blueprint for Render with a persistent disk and `CLOUD_DATA_DIR=/var/data`. A single Render service with a disk needs no Redis, Upstash or signing secret.
- Vercel serverless and Render free instances still need shared storage for cloud control data because their local files are temporary. Cloud now detects serverless runtimes, does not pretend local files are persistent, and `/api/health` shows `storage_mode`, `storage_persistent` and a clear warning.
- Updated Node.js minimum to 20.9 or newer.
- Updated transitive `postcss` to 8.5.35 and `sharp` to 0.35.6 to clear the reported dependency vulnerabilities.
- Added `hotel_data_stored: false` to the health response.

## [1.1.0] — 2026-12-31

### Easy setup

- Built-in file storage is now the default. Normal setup needs no Redis, Upstash or Vercel KV. Data is saved in `.cloud-data/store.json` and writes are atomic. Upstash/KV stays optional for Vercel serverless or multiple servers.
- The signing key is created automatically in `.cloud-data/pepper`. `CLOUD_SIGNING_PEPPER` is optional.
- Removed the mandatory `CLOUD_ADMIN_TOTP_SECRET` environment requirement.
- Added first-run cloud admin setup in the browser. Create the single admin account on the `/admin` screen.
- Added **Security & 2FA** tab. Set up two-factor authentication from the admin panel by scanning a QR code, then entering a 6-digit code. Re-authentication skips the code when 2FA is off.
- Added one-command start: `start-cloud.bat` on Windows, `./start-cloud.sh` on Mac/Linux and `npm run easy`. It installs packages if needed, builds, starts the app and opens the admin page.
- Remote staff continue to sign in with their own Nexuzy PMS username and password. No cloud staff accounts are needed.
- Updated README, setup guide and `.env.example` for non-technical users.

### Checks

- Added tests for file storage persistence, first-run admin setup without env variables, and GUI-guided 2FA setup.

## [1.0.0] — 2026-12-30

Initial cloud release for **Nexuzy PMS v1.4.6**.

### Cloud communication

- Outbound signed HTTPS connection from native Nexuzy PMS to cloud. No router port forwarding is needed.
- Temporary relay requests and responses with short expiry. No permanent hotel database in cloud.
- Remote staff portal (`/staff`) signs in with the hotel's own PMS account. Native PMS permissions still apply on every relayed request.
- Internet Room QR guest portal (`/g/<hotelConnectionId>/<room>?t=<roomQrToken>`) with stay-bound guest sessions.
- Live notifications and checkout invalidation for connected staff and guest browsers.
- Offline invalidations wait in the native PMS retry queue and are sent after reconnection.

### Administration

- Nexuzy Lab admin panel (`/admin`) with password sign-in and mandatory authenticator MFA.
- Admin roles (`owner`, `operator`, `viewer`), session expiry, logout, rate limits and sensitive-action re-authentication.
- Hotel connection create, approve, suspend and revoke.
- One-time device enrolment secrets and device credential rotation/revocation.
- Connection health, heartbeat status and active remote client list.
- Change audit history.

### Guest branding and custom domains

- Dual branding: hotel logo and guest portal settings are relayed from the native PMS, with Nexuzy PMS attribution.
- Guest portal branding supports tagline, primary/accent colour and optional banner.
- Custom domain manager for guest and staff hostnames.
- DNS record generation (CNAME and verification TXT), DNS verification, optional Vercel domain registration, activation, revoke and health check.
- Hostname routing is bound to one hotel; cross-hotel host access is refused.

### Branding, documentation and repository

- README improved with the Nexuzy PMS Cloud logo, status badges, feature overview, quick start, environment table and setup links.
- Added complete installation and deployment guide in `docs/SETUP.md`.
- Added MIT `LICENSE`, `CHANGELOG.md` and package license metadata.
- Cloud app uses its own logo assets from `public/`: `logo.png` for headers and page branding, `favicon.png` for browser/Apple icons and `nexuzy.ico` for shortcut icons.
- Removed the unused placeholder SVG logo.
- Expanded `.gitignore` rules for local builds, environment files, keys, logs, caches and OS/editor files.

### Checks

- Node test suite in `tests/cloud.test.ts` covers admin MFA, enrolment, signatures, replay refusal, rotation, revocation, relay permissions, tenant isolation, live events, Room QR stay binding, checkout invalidation, host routing boundaries and custom domains.
