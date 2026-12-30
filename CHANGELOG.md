# Changelog

All notable changes to **Nexuzy PMS Cloud** are recorded here.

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
