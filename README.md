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
  <img src="https://img.shields.io/badge/Cloud-v1.1.0-c6a15b?style=for-the-badge" alt="Nexuzy PMS Cloud v1.1.0">
  <img src="https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D20.6-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js 20.6 or newer">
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

## Easy setup — no Redis and no env secrets

You only need **Node.js 20.6 or newer**. The cloud creates its own local storage and signing key in `.cloud-data/` on first run.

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

Staff do **not** need a cloud account. Give them the staff portal link (`/staff` or your staff domain) and the hotel connection ID. They sign in with their own Nexuzy PMS username and password. Permissions still come from the hotel PMS.

## What you need

| Item | Needed? | Notes |
| --- | --- | --- |
| Node.js 20.6+ | Yes | Only for the computer or server that runs cloud |
| Upstash / Redis / Vercel KV | No (normal single-server setup) | Optional for Vercel serverless or multi-server deployments |
| Admin TOTP env secret | No | Add 2FA from the admin panel QR screen |
| `CLOUD_ADMIN_*` env variables | No | Create the admin in the browser on first run |
| `CLOUD_SIGNING_PEPPER` env variable | No | Created automatically in `.cloud-data/pepper` |
| `.env.local` file | No | Only needed for optional settings or Vercel deployment |
| Native Nexuzy PMS v1.4.6 | Optional | Needed to connect a hotel to cloud |

## Open these pages

- Home: `http://127.0.0.1:3000`
- Cloud admin: `http://127.0.0.1:3000/admin`
- Remote staff: `http://127.0.0.1:3000/staff`
- Guest portal: `http://127.0.0.1:3000/g/<hotelConnectionId>/<room>?t=<roomQrToken>`
- Health check: `http://127.0.0.1:3000/api/health`

## Storage

- **Built-in file storage (default):** saves admin account and cloud state in `.cloud-data/store.json`. Good for a normal computer, VPS or single cloud server. Do not delete `.cloud-data/`; it also holds the automatic signing key.
- **Optional Upstash / Vercel KV:** only needed for Vercel serverless or multiple cloud instances. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or `KV_REST_API_URL` and `KV_REST_API_TOKEN`.

Vercel serverless does not keep local files between instances. If you deploy on Vercel, connect Upstash/Vercel KV and create the admin account there. No other manual secret is needed.

## Optional environment variables

Normal local setup needs none of these. Add them only when needed.

| Variable | When needed | Purpose |
| --- | --- | --- |
| `PORT` | Optional | Local port for `npm run easy`; default `3000` |
| `CLOUD_DATA_DIR` | Optional | Folder for built-in storage; default `.cloud-data` |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Vercel or multi-server | Shared temporary storage with expiry |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Vercel KV alternative | Shared storage credentials |
| `CLOUD_ADMIN_BASE`, `CLOUD_API_BASE`, `CLOUD_GUEST_BASE`, `CLOUD_BASE_HOSTS` | Public deployment | Verified public base domains and host allow-list |
| `CLOUD_SIGNING_PEPPER` | Optional | Override the automatic key in `.cloud-data/pepper`. Set the same value on every server if you use more than one |
| `CLOUD_ADMIN_EMAIL`, `CLOUD_ADMIN_PASSWORD_HASH`, `CLOUD_ADMIN_TOTP_SECRET` | Advanced / legacy | Optional env-managed admin account. Do not use together with the browser-created account |
| `CLOUD_ADMIN_SESSION_HOURS`, `CLOUD_STAFF_SESSION_HOURS` | Optional | Session lifetime tuning |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_CNAME_TARGET` | Optional | Automatic Vercel custom domain registration; manual DNS works without them |

## What it does

- Connects native hotel PMS installations through outbound signed HTTPS.
- Relays supported remote staff operations to the native PMS, where normal permissions still apply.
- Relays internet Room QR guest traffic to the hotel's stay-bound guest API.
- Pushes live notifications and checkout invalidations.
- Manages hotel connections, device credentials and custom domains from the cloud admin panel.

## What it does not do

- No permanent hotel business database. Hotel data stays in local SQLite.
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
