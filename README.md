# Nexuzy PMS Cloud

<p align="center">
  <img src="public/logo.png" alt="Nexuzy PMS Cloud logo" width="180">
</p>

<h2 align="center">Nexuzy PMS Cloud</h2>

<p align="center">
  <strong>Optional secure communication infrastructure for Nexuzy PMS v1.4.6.</strong><br>
  Remote staff access, internet Room QR guest traffic and live notifications — without opening the hotel's PMS to the internet.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Nexuzy%20PMS-v1.4.6-0f766e?style=for-the-badge" alt="Nexuzy PMS v1.4.6">
  <img src="https://img.shields.io/badge/Cloud-v1.1.1-c6a15b?style=for-the-badge" alt="Nexuzy PMS Cloud v1.1.1">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.9-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20.9 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="MIT License"></a>
</p>

<p align="center">
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/stargazers"><img src="https://img.shields.io/github/stars/david0154/Nexuzy-pms-Cloud?style=social" alt="GitHub stars"></a>
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/network/members"><img src="https://img.shields.io/github/forks/david0154/Nexuzy-pms-Cloud?style=social" alt="GitHub forks"></a>
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/issues"><img src="https://img.shields.io/github/issues/david0154/Nexuzy-pms-Cloud" alt="GitHub issues"></a>
</p>

<p align="center">
  <a href="docs/SETUP.md">Complete Setup & Deployment Guide</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a> ·
  <a href="https://github.com/david0154/Nexuzy-PMS">Nexuzy PMS</a>
</p>

<p align="center">Developed by <strong>Nexuzy Lab</strong></p>

---

## Overview

Nexuzy PMS Cloud is an optional communication and relay layer for supported Nexuzy PMS installations. It allows authorized staff and guests to reach selected PMS functions over the internet while the hotel's PMS database remains on the hotel's own computer.

**Cloud does not replace the native PMS.** Room inventory, reservations, guests, invoices, bills, restaurant records, staff accounts and hotel settings remain in the hotel's local PMS database. Cloud stores only its own control and connection data, plus short-lived relay state.

## Main capabilities

- **Remote Staff Portal** — staff authenticate using their existing hotel PMS credentials; PMS permissions continue to apply.
- **Internet Room QR Guest Portal** — relays supported guest requests to the connected hotel's PMS.
- **Outbound signed connection** — the hotel PMS agent initiates the connection to Cloud; no inbound router port forwarding is required.
- **Live notifications** — relays supported notification events and checkout invalidations.
- **Hotel connection administration** — create, approve, suspend and revoke hotel connections and device credentials.
- **Custom domain management** — DNS CNAME and TXT ownership verification, domain activation and host-to-hotel binding.
- **Security controls** — signed device requests, one-time enrollment secrets, admin sessions, role checks, audit events and authenticator-based 2FA.

## Quick start

### Windows

1. Install [Node.js 20.9 or newer](https://nodejs.org/).
2. Open the Cloud repository folder.
3. Double-click `start-cloud.bat`.
4. Wait for the build and startup message.
5. Open `http://127.0.0.1:3000/admin` if the browser does not open automatically.
6. Create the one Cloud admin account and complete the authenticator 2FA setup.

### macOS / Linux

From the Cloud repository folder:

```bash
npm run easy
```

Or run `./start-cloud.sh`. Keep the terminal open while the service runs; press `Ctrl+C` to stop it.

### Local URLs

| Page | URL |
| --- | --- |
| Home | `http://127.0.0.1:3000` |
| Cloud admin | `http://127.0.0.1:3000/admin` |
| Staff portal | `http://127.0.0.1:3000/staff` |
| Health check | `http://127.0.0.1:3000/api/health` |
| Guest portal | `/g/<hotelConnectionId>/<room>?t=<roomQrToken>` |

## Production domains

The current Nexuzy platform hostnames are:

| Purpose | Hostname |
| --- | --- |
| Cloud admin and staff portal | `cloudpms.devilone.in` |
| Cloud API and PMS agent | `apipms.devilone.in` |
| Guest portal | `guest.devilone.in` |

These are shared platform domains, not hotel custom domains. Configure each hostname in the Vercel project and create the corresponding DNS records at the authoritative DNS provider. Set the public base variables as described in the [deployment guide](docs/SETUP.md#6-configure-production-domains).

## Deployment choices

| Hosting | Persistent control storage | Signing key |
| --- | --- | --- |
| Local computer / single VPS | Built-in `.cloud-data/store.json` | Auto-created `.cloud-data/pepper` |
| Render with the included persistent disk | Built-in file storage on `/var/data` | Auto-created on persistent disk |
| Vercel serverless | Upstash Redis or Vercel KV | Required `CLOUD_SIGNING_PEPPER` |
| Multiple Cloud instances | Shared Upstash Redis / Vercel KV | Same `CLOUD_SIGNING_PEPPER` on every instance |

Vercel serverless does not provide persistent local files. Do not deploy a production Cloud instance there without shared storage and a stable signing key. Check `/api/health` after deployment; the expected status is `healthy`.

## Environment configuration

Normal single-server setup requires no `.env.local` file. For hosted deployments, configure environment variables in the hosting provider:

| Variable | Purpose |
| --- | --- |
| `CLOUD_ADMIN_BASE` | Public admin/staff base URL |
| `CLOUD_API_BASE` | Public API base URL used by PMS |
| `CLOUD_GUEST_BASE` | Public guest portal base URL |
| `CLOUD_BASE_HOSTS` | Optional comma-separated shared platform host allow-list |
| `CLOUD_DATA_DIR` | Persistent data directory for file storage |
| `CLOUD_SIGNING_PEPPER` | Stable signing/encryption key; mandatory for serverless and multiple instances |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Upstash shared control store |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Vercel KV-compatible shared control store |
| `VERCEL_TOKEN` / `VERCEL_PROJECT_ID` | Optional automatic custom-domain registration |
| `VERCEL_CNAME_TARGET` | Optional override for the Vercel CNAME target |

See [`.env.example`](.env.example) for safe placeholders and [the full setup guide](docs/SETUP.md) for exact instructions. Never commit real environment values, enrollment secrets, admin credentials, or the `.cloud-data` directory.

## How the PMS connection works

1. An administrator creates a hotel connection in Cloud Admin.
2. Cloud provides a connection ID and one-time enrollment secret.
3. An authorized operator enters those values and the Cloud API URL in the hotel's Nexuzy PMS Cloud settings.
4. The PMS agent initiates signed outbound HTTPS communication and polls for permitted relay work.
5. Cloud forwards supported staff and guest requests to the PMS agent; the local PMS handles the request using its own data and permission rules.

Cloud does not open a database connection to the hotel and does not copy the hotel SQLite database.

## What Cloud does not do

- It is not a cloud-hosted hotel database or independent PMS.
- It does not independently create or confirm bookings, allocate rooms, calculate bills or settle payments.
- It does not expose the hotel's PMS server directly to the public internet.
- It is not required for local PMS, hotel LAN or local Room QR operation.

## Health check

Open `/api/health` after setup or deployment. A healthy response should report:

- `status: "healthy"`
- `storage: "ok"`
- `storage_persistent: true`
- `signing_pepper_available: true`
- `hotel_data_stored: false`

If the status is `degraded`, inspect `warnings`, `storage_warning` and `signing_pepper_warning`. Do not enroll hotels until persistent storage and the signing key are correctly configured.

## Development and verification

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## Documentation

- [Complete setup, domains, signing key, deployment and troubleshooting](docs/SETUP.md)
- [Environment variable template](.env.example)
- [Release history](CHANGELOG.md)
- [MIT License](LICENSE)

## License

MIT License. Copyright (c) 2026 Nexuzy Lab. See [LICENSE](LICENSE).
