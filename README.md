# Nexuzy PMS Cloud

Optional internet communication infrastructure for **Nexuzy PMS v1.4.6**.

Developed by **Nexuzy Lab**.

This folder is a separate Next.js project with its own `package.json`, build, environment variables and Vercel deployment. It does not replace the native PMS, its Express backend or its local SQLite database.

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

## Local development

```bash
cd cloud
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`. The cloud administrator panel is at `/admin`; remote staff portal at `/staff`; internet guest portal at `/g/<hotelConnectionId>/<room>?t=<roomQrToken>`.

## Production storage

Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (or Vercel KV `KV_REST_API_URL` / `KV_REST_API_TOKEN`). Relay requests, responses, guest sessions and live events use short expiry keys. Device credentials are sealed at rest; raw secrets are never returned after display once.

Without an external store the project falls back to in-memory storage, which is for local development only.

## Tests

```bash
npm test
```

The test suite covers administrator MFA, one-time enrolment, device signatures and replay refusal, credential rotation and revocation, remote staff relay and tenant isolation, live events, internet Room QR stay binding, checkout invalidation, invalid host boundary and custom domains.

## Environment variables

See `.env.example`. Generate the admin password hash with:

```bash
node scripts/hash-password.mjs "a-long-password"
```

Set a base32 TOTP secret in `CLOUD_ADMIN_TOTP_SECRET`. Administrator login requires the authenticator code.

## Deploy on Vercel

Deploy this `cloud/` folder as its own Vercel project. Root directory: `cloud`. See `../docs/CLOUD_DEPLOYMENT.md`.
