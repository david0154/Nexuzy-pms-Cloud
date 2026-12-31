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
  <img src="https://img.shields.io/badge/Cloud-v1.1.1-c6a15b?style=for-the-badge" alt="Nexuzy PMS Cloud v1.1.1">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.9-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20.9 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow?style=for-the-badge" alt="MIT License"></a>
</p>

<p align="center">
  <a href="docs/SETUP.md">Easy Setup Guide</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="LICENSE">License</a> ·
  <a href="https://github.com/david0154/Nexuzy-pms-Cloud">GitHub Repository</a>
</p>

<p align="center">Developed by <strong>Nexuzy Lab</strong></p>

---

## Easy setup on your computer or VPS — no Redis and no env secrets

You only need **Node.js 20.9 or newer**. The cloud creates its own small control file and signing key in `.cloud-data/` on first run.

**Cloud does not store hotel business data.** Rooms, bookings, guests, bills, menus, staff and settings stay in the hotel's Nexuzy PMS database. Cloud only relays live requests between the browser and the hotel PMS. It saves only the minimum control data needed to run the relay: the one cloud admin account, hotel connection pairing, device credentials, sessions, audit history and short-lived relay requests/responses with expiry.

### Windows

1. Install Node.js from https://nodejs.org if it is not installed.
2. Open this `cloud` folder.
3. Double-click **`start-cloud.bat`**.
4. Wait for the browser to open `http://127.0.0.1:3000/admin`.
5. Create the **one** cloud admin account.
6. Scan the QR code shown on the next screen with Google Authenticator, Microsoft Authenticator or Authy, then enter the 6-digit code. 2FA is now on.
7. To add 2FA later, open the **Security & 2FA** tab in the admin panel.

### Mac or Linux

```bash
cd cloud
npm run easy
```

Or run `./start-cloud.sh`. It installs packages if needed, builds the app, starts the cloud and opens the admin page.

### Staff login

Staff do **not** need a cloud account. Give them the staff portal link (`https://cloudpms.devilone.in/staff` or your configured staff portal host) and the hotel's six-digit Staff Login ID. They sign in with their own Nexuzy PMS username and password. Permissions still come from the hotel PMS.

## What you need

| Item | Needed? | Notes |
| --- | --- | --- |
| Node.js 20.9+ | Yes | Only for the computer or server that runs cloud |
| Upstash / Redis / Vercel KV | No (normal single-server setup) | Required for Vercel serverless, Render free instances without a disk, or multiple cloud instances |
| Admin TOTP env secret | No | Add 2FA from the admin panel QR screen |
| `CLOUD_ADMIN_*` env variables | No | Create the admin in the browser on first run |
| `CLOUD_SIGNING_PEPPER` env variable | Vercel / serverless / multiple instances | Required and must be identical on every instance; local single-server installs create a persistent key automatically |
| `.env.local` file | No | Only needed for optional settings or Vercel deployment |
| Native Nexuzy PMS v1.4.6 | Optional | Needed to connect a hotel to cloud |

## Open these pages

- Home: `http://127.0.0.1:3000`
- Cloud admin: `http://127.0.0.1:3000/admin`
- Remote staff: `http://127.0.0.1:3000/staff`
- Guest portal: `http://127.0.0.1:3000/g/<hotelConnectionId>/<room>?t=<roomQrToken>`
- Health check: `http://127.0.0.1:3000/api/health`

## How cloud connects to PMS (no database copy)

Cloud never opens a connection into the hotel PMS and never copies the PMS database. The hotel PMS agent starts every outbound signed HTTPS connection to cloud, then polls for remote staff and guest requests. Cloud passes each request to the PMS, and the PMS answers from its own SQLite database. Cloud forwards the answer and deletes the temporary request/response after its short expiry.

Pairing steps:

1. In Cloud Admin → **Connections**, create a hotel connection and copy its connection ID and one-time enrollment secret.
2. In the hotel PMS → **Settings → Nexuzy PMS Cloud**, enter the Cloud API domain, connection ID and one-time secret.
3. Turn on **Enable cloud connection** and only the switches the hotel needs: **Remote staff access** or **Internet Room QR**. Each switch is independent.
4. Save and click **Connect**. The PMS connects outward; no router port forwarding is needed.

## Storage — control data only

Cloud has no hotel business database. It only needs a small store for its own control data:

- **Built-in file storage (default):** saves control data in `.cloud-data/store.json` and the automatic signing key in `.cloud-data/pepper`. Good for a normal computer, VPS or single Render service with a persistent disk. Do not delete `.cloud-data/`.
- **Shared store (Upstash Redis / Vercel KV):** needed when the filesystem is temporary or shared by multiple instances, such as Vercel serverless or a Render free web service. Set `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` + `KV_REST_API_TOKEN`, and set the same `CLOUD_SIGNING_PEPPER` on every instance.

The cloud still stores no rooms, bookings, guests, bills or hotel settings in either mode.

## Deploy on Vercel or Render

### Render (single service with persistent disk)

Use the included `render.yaml` Blueprint. It creates a web service with a 1 GB persistent disk mounted at `/var/data`, sets `CLOUD_DATA_DIR=/var/data` and checks `/api/health`. No Redis, no Upstash and no signing secret are needed for this single service. A Render **free** web service has a temporary filesystem; use a persistent disk or add Upstash/Vercel KV instead.

### Vercel (serverless)

Vercel does not keep local files between function instances. The cloud must keep its control data in a shared store:

1. Import the repository in Vercel and set Root Directory to `cloud` (main repo) or the repository root (standalone cloud repo).
2. Connect Upstash Redis or Vercel KV. Vercel adds `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` or `KV_REST_API_URL` / `KV_REST_API_TOKEN`.
3. Add a long random `CLOUD_SIGNING_PEPPER` (at least 32 random bytes, represented as hex) in **Production** and any other environment that serves Cloud API requests. Every instance must use exactly the same value.
4. Set public base addresses: `CLOUD_ADMIN_BASE=https://cloudpms.devilone.in`, `CLOUD_API_BASE=https://apipms.devilone.in`, `CLOUD_GUEST_BASE=https://guest.devilone.in`, and include these hostnames in `CLOUD_BASE_HOSTS` if you override the built-in list.
5. Deploy, open `/api/health` and confirm `storage_mode: "upstash"`, `storage_persistent: true` and `hotel_data_stored: false`. Then open `/admin` and create the admin account.

If Vercel has no shared store or no `CLOUD_SIGNING_PEPPER`, `/api/health` returns `status: "degraded"` with a specific warning. Serverless instances never generate independent fallback signing keys.

## Optional environment variables

Normal local setup needs none of these. Add them only when needed.

| Variable | When needed | Purpose |
| --- | --- | --- |
| `PORT` | Optional | Local port for `npm run easy`; default `3000` |
| `CLOUD_DATA_DIR` | Optional | Folder for built-in storage; default `.cloud-data` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Vercel or multi-server | Shared temporary storage with expiry |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Vercel KV alternative | Shared storage credentials |
| `CLOUD_ADMIN_BASE`, `CLOUD_API_BASE`, `CLOUD_GUEST_BASE`, `CLOUD_BASE_HOSTS` | Public deployment | Verified public base domains and host allow-list |
| `CLOUD_SIGNING_PEPPER` | Required on Vercel/serverless and multi-instance deployments | Stable signing and encryption key. Set the same long random value on every instance. Local single-server installs use `.cloud-data/pepper` automatically. |
| `CLOUD_ADMIN_EMAIL`, `CLOUD_ADMIN_PASSWORD_HASH`, `CLOUD_ADMIN_TOTP_SECRET` | Advanced / legacy | Optional env-managed admin account. Do not use together with the browser-created account |
| `CLOUD_ADMIN_SESSION_HOURS`, `CLOUD_STAFF_SESSION_HOURS` | Optional | Session lifetime tuning |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_CNAME_TARGET` | Optional | Automatic Vercel custom domain registration; manual DNS works without them. The default CNAME target is the Nexuzy Cloud Vercel target; override it if Vercel shows a different target. |

## What it does

- Connects native hotel PMS installations through outbound signed HTTPS.
- Relays supported remote staff operations to the native PMS, where normal permissions still apply.
- Relays internet Room QR guest traffic to the hotel's stay-bound guest API.
- Pushes live notifications and checkout invalidations.
- Manages hotel connections, device credentials and custom domains from the cloud admin panel.

## What it does not do

- No permanent hotel business database. Hotel data stays in local SQLite and is relayed live only.
- No independent room allocation, booking confirmation or billing.
- No public exposure of the hotel PMS.
- No mandatory cloud connection: the native PMS works fully offline.

## Tests and checks

```bash
npm run typecheck
npm test
npm run build
```

## Documentation

- [`docs/SETUP.md`](docs/SETUP.md) — easy setup, Vercel deployment, hotel connection, custom domains and troubleshooting.
- [`CHANGELOG.md`](CHANGELOG.md) — cloud release history.
- [`LICENSE`](LICENSE) — MIT License.

## License

MIT License. Copyright (c) 2026 Nexuzy Lab (David <david@nexuzy.in>). See [`LICENSE`](LICENSE).
