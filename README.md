# Nexuzy PMS Cloud

<p align="center">
  <img src="public/logo.png" alt="Nexuzy PMS Cloud logo" width="180">
</p>

<h2 align="center">Nexuzy PMS Cloud</h2>

<p align="center">
  <strong>Optional secure communication infrastructure for Nexuzy PMS v1.4.6.</strong><br>
  Remote staff access, internet Room QR guest traffic and live notifications without opening the hotel PMS to the internet.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Nexuzy%20PMS-v1.4.6-0f766e?style=for-the-badge" alt="Nexuzy PMS v1.4.6">
  <img src="https://img.shields.io/badge/Cloud-v1.0.0-c6a15b?style=for-the-badge" alt="Nexuzy PMS Cloud v1.0.0">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.6-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20.6 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="MIT License"></a>
  <img src="https://img.shields.io/badge/Deploy-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Deploy on Vercel">
</p>

<p align="center">
  <a href="docs/SETUP.md">Installation and Setup</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a> ·
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud">GitHub Repository</a>
</p>

<p align="center">
  Developed by <strong>Nexuzy Lab</strong>
</p>

---

## Contents

- [Overview](#overview)
- [What it does](#what-it-does)
- [What it does not do](#what-it-does-not-do)
- [Requirements](#requirements)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Production deployment](#production-deployment)
- [Branding and logo files](#branding-and-logo-files)
- [Tests and checks](#tests-and-checks)
- [Documentation](#documentation)
- [License](#license)

## Overview

Nexuzy PMS Cloud is a separate Next.js project with its own `package.json`, build, environment variables and deployment. It does not replace the native PMS, its Express backend or its local SQLite database. The native PMS works fully offline; cloud is disabled by default.

The cloud connects hotel PMS installations through outbound signed HTTPS. Hotel business data stays in the local hotel database. Cloud infrastructure keeps only short-lived routing, session and event state.

## What it does

- Connects native hotel PMS installations through outbound signed HTTPS.
- Relays supported remote staff operations to the native PMS, where normal permissions still apply.
- Relays internet Room QR guest traffic to the hotel's stay-bound guest API.
- Pushes live notifications and checkout invalidations to connected staff and guest browsers.
- Manages hotel connections, device credentials and custom domains for Nexuzy Lab administrators.

## What it does not do

- No permanent hotel business database. Hotel data stays in local SQLite.
- No independent room allocation, booking confirmation or billing.
- No public exposure of the hotel PMS.
- No mandatory cloud connection: the native PMS works fully offline.

## Requirements

- Node.js **20.6 or newer** and npm.
- Upstash Redis REST or Vercel KV for production storage. The in-memory fallback is for local development only.
- A Vercel project for hosted production deployment.
- Native **Nexuzy PMS v1.4.6** for the optional cloud connection.

## Quick start

```bash
cd cloud
npm install
cp .env.example .env.local
node scripts/hash-password.mjs "use-a-long-admin-password"
npm run dev
```

Edit `.env.local` with the administrator email, password hash, base32 TOTP secret, signing pepper and store credentials. Then open:

- Home: `http://localhost:3000`
- Cloud admin: `http://localhost:3000/admin`
- Remote staff: `http://localhost:3000/staff`
- Guest portal: `http://localhost:3000/g/<hotelConnectionId>/<room>?t=<roomQrToken>`
- Health check: `http://localhost:3000/api/health`

For the full installation and production setup, read [`docs/SETUP.md`](docs/SETUP.md).

## Environment variables

Copy `.env.example` to `.env.local` for local development, or add the values in Vercel Project Settings for production and preview.

| Variable | Required | Purpose |
| --- | --- | --- |
| `CLOUD_ADMIN_EMAIL` | Yes | Nexuzy Lab administrator sign-in email |
| `CLOUD_ADMIN_PASSWORD_HASH` | Yes | Admin password hash from `node scripts/hash-password.mjs "..."` |
| `CLOUD_ADMIN_TOTP_SECRET` | Yes | Base32 authenticator secret for mandatory MFA |
| `CLOUD_SIGNING_PEPPER` | Yes | Long random secret for hashing device nonces and enrolment secrets |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Production | Temporary shared storage with expiry |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Alternative | Vercel KV storage credentials |
| `CLOUD_ADMIN_BASE`, `CLOUD_API_BASE`, `CLOUD_GUEST_BASE`, `CLOUD_BASE_HOSTS` | Recommended | Verified public base domains and host routing allow-list |
| `CLOUD_ADMIN_ROLE` | Optional | `owner`, `operator` or `viewer`; default `owner` |
| `CLOUD_ADMIN_SESSION_HOURS`, `CLOUD_STAFF_SESSION_HOURS` | Optional | Session lifetime tuning |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_CNAME_TARGET` | Optional | Automatic Vercel custom domain registration; manual DNS records work without them |

Do not set `CLOUD_ADMIN_PASSWORD` in production. Never commit `.env`, `.env.local` or real secrets.

## Production deployment

1. Import the repository in Vercel as its own Next.js project.
2. Set **Root Directory** to the repository root for this standalone cloud repository, or to `cloud` when deploying from the main Nexuzy PMS repository.
3. Add the environment variables from `.env.example` for Production and Preview.
4. Connect Upstash Redis (or Vercel KV) and confirm `/api/health` returns `status: "healthy"` and `storage: "ok"`.
5. Add base domains in Vercel, then create a hotel connection in `/admin`, approve it and connect the native PMS under **Settings → Nexuzy PMS Cloud**.
6. Add optional hotel custom domains in Cloud Admin → **Custom domains**.

`vercel.json` sets the Next.js framework, `bom1` region and a 30-second limit for API routes. All steps, DNS details and troubleshooting are in [`docs/SETUP.md`](docs/SETUP.md).

## Branding and logo files

The cloud app uses the repository's own brand assets from `public/`:

| File | Use |
| --- | --- |
| `public/logo.png` | Main logo on the landing page, admin panel, staff portal and guest portal |
| `public/favicon.png` | Browser icon and Apple touch icon |
| `public/nexuzy.ico` | Shortcut icon for Windows browsers |

All three files are allowed through the custom-domain middleware. The old placeholder SVG is not used.

## Tests and checks

```bash
npm run typecheck
npm test
npm run build
```

The test suite covers administrator MFA, one-time enrolment, device signatures and replay refusal, credential rotation and revocation, remote staff relay and tenant isolation, live events, internet Room QR stay binding, checkout invalidation, invalid host boundary and custom domains.

## Documentation

- [`docs/SETUP.md`](docs/SETUP.md) — complete local install, Vercel deployment, environment, domains, PMS connection and troubleshooting guide.
- [`CHANGELOG.md`](CHANGELOG.md) — cloud release history.
- [`LICENSE`](LICENSE) — MIT License.

## License

MIT License. Copyright (c) 2026 Nexuzy Lab (David <david@nexuzy.in>). See [`LICENSE`](LICENSE).
