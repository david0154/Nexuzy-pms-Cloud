# Nexuzy PMS Cloud

<p align="center">
  <img src="public/logo.png" alt="Nexuzy PMS Cloud logo" width="180">
</p>

<p align="center">
  <strong>Secure cloud relay and remote-access infrastructure for Nexuzy PMS.</strong><br>
  Connect hotel staff and Room QR guest services over the internet while keeping hotel business data in the hotel's local PMS.
</p>

<p align="center">
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud"><img src="https://img.shields.io/github/stars/david0154/Nexuzy-pms-Cloud?style=for-the-badge&logo=github&label=Stars" alt="GitHub stars"></a>
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/network/members"><img src="https://img.shields.io/github/forks/david0154/Nexuzy-pms-Cloud?style=for-the-badge&logo=github&label=Forks" alt="GitHub forks"></a>
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/issues"><img src="https://img.shields.io/github/issues/david0154/Nexuzy-pms-Cloud?style=for-the-badge&logo=github&label=Issues" alt="Open issues"></a>
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud/commits/main"><img src="https://img.shields.io/github/last-commit/david0154/Nexuzy-pms-Cloud?style=for-the-badge&logo=github" alt="Last commit"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Cloud%20Release-v1.1.1-c6a15b?style=for-the-badge" alt="Cloud release 1.1.1">
  <img src="https://img.shields.io/badge/PMS%20Compatibility-v1.4.6-0f766e?style=for-the-badge" alt="Nexuzy PMS compatibility 1.4.6">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.9-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20.9 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="MIT License"></a>
</p>

<p align="center">
  <a href="docs/SETUP.md">Setup & Deployment</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a> ·
  <a href="https://github.com/david0154/Nexuzy-PMS">Nexuzy PMS</a>
</p>

<p align="center">Built and maintained by <strong>Nexuzy Lab</strong></p>

---

## About

**Nexuzy PMS Cloud** is an optional, self-hostable communication and relay service for [Nexuzy PMS](https://github.com/david0154/Nexuzy-PMS). It enables authorized remote staff access, internet Room QR guest services, live notifications and hotel connection management without exposing a hotel's local PMS server or database directly to the public internet.

The hotel continues to own and operate its business data locally. Reservations, rooms, guest records, invoices, payments, restaurant orders, staff accounts and hotel settings remain in the hotel's local PMS database. Cloud handles connection control, authentication support and short-lived request/response relay data; it is not a replacement for the native PMS or a hosted hotel database.

## Contents

- [Key capabilities](#key-capabilities)
- [Architecture and data boundaries](#architecture-and-data-boundaries)
- [Quick start](#quick-start)
- [Local URLs](#local-urls)
- [Production domains](#production-domains)
- [Deployment options](#deployment-options)
- [Environment configuration](#environment-configuration)
- [How the PMS connection works](#how-the-pms-connection-works)
- [Health check](#health-check)
- [Development and verification](#development-and-verification)
- [Documentation](#documentation)
- [Repository topics](#repository-topics)
- [License](#license)

## Key capabilities

- **Remote Staff Portal** — staff sign in with their existing hotel PMS credentials; the PMS continues to enforce its own permissions.
- **Internet Room QR Guest Portal** — guests can access supported room services and requests through the hotel's internet-facing guest portal.
- **Outbound signed connection** — the hotel PMS agent initiates its connection to Cloud, avoiding inbound router port forwarding.
- **Live notifications** — relays supported notification events and checkout invalidations to connected clients.
- **Hotel connection administration** — create, approve, suspend and revoke hotel connections and device credentials.
- **Custom domain management** — generate and verify DNS CNAME/TXT records, activate domains and bind hostnames to hotels.
- **Security controls** — signed device requests, one-time enrollment secrets, administrator sessions, role checks, audit events and authenticator-based two-factor authentication.
- **Flexible hosting** — run locally, on a persistent VPS/Render disk, or on serverless hosting with correctly configured shared storage.

## Architecture and data boundaries

Nexuzy PMS Cloud is a relay/control plane, not the system of record for hotel operations.

| Data or responsibility | Where it lives |
| --- | --- |
| Rooms, reservations and guest records | Hotel's local Nexuzy PMS |
| Bills, invoices, payments and restaurant records | Hotel's local Nexuzy PMS |
| Staff accounts and hotel settings | Hotel's local Nexuzy PMS |
| Cloud admin, hotel pairing and device credentials | Cloud control storage |
| Short-lived relay requests and responses | Cloud relay storage |

Cloud does not copy the hotel's SQLite database or independently create bookings, allocate rooms, calculate bills or settle payments. Local PMS, hotel LAN and local Room QR operation do not require Cloud.

## Quick start

### Windows

1. Install [Node.js 20.9 or newer](https://nodejs.org/).
2. Open the Cloud repository folder.
3. Double-click `start-cloud.bat`.
4. Wait for the build and startup message.
5. Open `http://127.0.0.1:3000/admin` if the browser does not open automatically.
6. Create the Cloud administrator account and complete authenticator 2FA setup.

### macOS / Linux

From the repository folder, run:

```bash
npm run easy
```

Or run `./start-cloud.sh`. Keep the terminal open while the service runs; press `Ctrl+C` to stop it.

## Local URLs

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

Add each hostname to the hosting project and create its DNS record with the authoritative DNS provider. Configure the public base URL environment variables described in the [deployment guide](docs/SETUP.md#6-configure-production-domains). These are shared platform domains, not hotel-specific custom domains.

## Deployment options

| Hosting | Persistent control storage | Signing key |
| --- | --- | --- |
| Local computer / single VPS | Built-in `.cloud-data/store.json` | Auto-created `.cloud-data/pepper` |
| Render with the included persistent disk | Built-in file storage on `/var/data` | Auto-created on persistent disk |
| Vercel serverless | Upstash Redis or Vercel KV | Required `CLOUD_SIGNING_PEPPER` |
| Multiple Cloud instances | Shared Upstash Redis / Vercel KV | Same `CLOUD_SIGNING_PEPPER` on every instance |

Vercel serverless does not provide persistent local files. Do not run a production Cloud deployment there without shared storage and a stable signing key. After deployment, check `/api/health`; the expected status is `healthy`.

## Environment configuration

A normal single-server installation does not require a `.env.local` file. For hosted deployments, configure the relevant variables in your hosting provider.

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

See [`.env.example`](.env.example) for safe placeholders and the [complete setup guide](docs/SETUP.md) for exact configuration instructions. Never commit real environment values, enrollment secrets, administrator credentials or the `.cloud-data` directory.

## How the PMS connection works

1. An administrator creates a hotel connection in Cloud Admin.
2. Cloud provides a connection ID and one-time enrollment secret.
3. An authorized operator enters those values and the Cloud API URL in the hotel's Nexuzy PMS Cloud settings.
4. The PMS agent initiates signed outbound HTTPS communication and polls for permitted relay work.
5. Cloud forwards supported staff and guest requests to the PMS agent; the local PMS processes each request using its own data and permission rules.

No inbound database connection is opened from Cloud to the hotel.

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

## Repository topics

Suggested GitHub topics for discoverability:

`nexuzy` · `nexuzy-pms` · `hotel-pms` · `hotel-management` · `hospitality` · `cloud-infrastructure` · `remote-access` · `guest-portal` · `room-qr` · `nextjs` · `typescript` · `nodejs` · `open-source`

## License

MIT License. Copyright (c) 2026 Nexuzy Lab. See [LICENSE](LICENSE).
