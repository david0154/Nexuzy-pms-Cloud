# Nexuzy PMS Cloud — Installation and Setup Guide

For **Nexuzy PMS v1.4.6** · Cloud version **1.0.0** · Developed by **Nexuzy Lab**

This guide covers local installation, production setup on Vercel, temporary storage, administrator MFA, hotel connection, custom domains, verification and troubleshooting.

## 1. Requirements

- Node.js **20.6 or newer** and npm.
- Git and a GitHub repository for deployment.
- Upstash Redis REST or Vercel KV for production storage.
- A Vercel account for hosted deployment.
- Native **Nexuzy PMS v1.4.6** installed on the hotel computer for the optional cloud connection.

Cloud is optional. The native PMS, hotel LAN and local Room QR continue to work when cloud is off or offline.

## 2. Local installation

1. Open the cloud project folder:

   ```bash
   cd cloud
   ```

   If you cloned the standalone cloud repository, the folder is already the repository root.

2. Install the locked dependencies:

   ```bash
   npm ci
   ```

   Use `npm install` only when you intentionally change dependencies.

3. Create the local environment file:

   ```bash
   cp .env.example .env.local
   ```

   On Windows PowerShell, use `Copy-Item .env.example .env.local`.

4. Generate the administrator password hash with a password of at least 10 characters:

   ```bash
   node scripts/hash-password.mjs "use-a-long-admin-password"
   ```

   Copy the printed `scrypt$...` value into `CLOUD_ADMIN_PASSWORD_HASH`.

5. Generate a base32 TOTP secret for the authenticator app:

   ```bash
   node -e "const c=require('crypto');const a='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';console.log(Array.from(c.randomBytes(20),b=>a[b%32]).join(''))"
   ```

   Put the output in `CLOUD_ADMIN_TOTP_SECRET` and add it to your authenticator app. Keep the secret private.

6. Edit `.env.local` and set at least:

   ```env
   CLOUD_ADMIN_EMAIL=admin@your-domain.com
   CLOUD_ADMIN_PASSWORD_HASH=scrypt$...
   CLOUD_ADMIN_TOTP_SECRET=...
   CLOUD_SIGNING_PEPPER=use-a-long-random-secret
   ```

   Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` when you want shared storage locally. Without them, local development uses in-memory storage, so data resets when the server restarts.

7. Start the development server:

   ```bash
   npm run dev
   ```

8. Open the local URLs:

   - Home page: `http://localhost:3000`
   - Cloud administrator panel: `http://localhost:3000/admin`
   - Remote staff portal: `http://localhost:3000/staff`
   - Guest portal: `http://localhost:3000/g/<hotelConnectionId>/<room>?t=<roomQrToken>`
   - Health check: `http://localhost:3000/api/health`

For a production-style local check, run:

```bash
npm run build
npm run start
```

## 3. Environment variables

Set these in `.env.local` for local work, and in Vercel → Project → Settings → Environment Variables for **Production** and **Preview**.

### Required

| Variable | Description |
| --- | --- |
| `CLOUD_ADMIN_EMAIL` | Administrator sign-in email address |
| `CLOUD_ADMIN_PASSWORD_HASH` | Password hash from `node scripts/hash-password.mjs "..."` |
| `CLOUD_ADMIN_TOTP_SECRET` | Base32 authenticator secret. MFA is mandatory for admin login |
| `CLOUD_SIGNING_PEPPER` | Long random secret used to hash device nonces and enrolment secrets |

### Production storage

| Variable | Description |
| --- | --- |
| `UPSTASH_REDIS_REST_URL` | Upstash Redis REST URL |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash Redis REST token |
| `KV_REST_API_URL` | Vercel KV REST URL (alternative) |
| `KV_REST_API_TOKEN` | Vercel KV REST token (alternative) |

Production must use an external store. In-memory storage is for local development only and does not share state between serverless instances.

### Recommended public addresses

| Variable | Example | Description |
| --- | --- | --- |
| `CLOUD_ADMIN_BASE` | `https://cloudpms.nexuzy.in` | Cloud admin base address |
| `CLOUD_API_BASE` | `https://apipms.nexuzy.in` | API address given to the native PMS |
| `CLOUD_GUEST_BASE` | `https://guest.nexuzy.in` | Default guest portal address for Room QR |
| `CLOUD_BASE_HOSTS` | `cloudpms.nexuzy.in,apipms.nexuzy.in,guest.nexuzy.in` | Comma-separated base hosts that must not be treated as hotel custom domains |
| `CLOUD_ADMIN_ROLE` | `owner` | `owner`, `operator` or `viewer`; default `owner` |

### Optional

| Variable | Description |
| --- | --- |
| `CLOUD_ADMIN_SESSION_HOURS` | Admin session lifetime; default 8 hours |
| `CLOUD_STAFF_SESSION_HOURS` | Remote staff session lifetime; default 12 hours |
| `VERCEL_TOKEN` | Vercel API token for automatic custom domain registration |
| `VERCEL_PROJECT_ID` | Vercel project ID for automatic custom domain registration |
| `VERCEL_CNAME_TARGET` | CNAME target for domain records; default `cname.vercel-dns.com` |
| `CLOUD_ADMIN_PASSWORD` | Development-only fallback password. Do not set in production |

Never commit `.env`, `.env.local` or real secrets. The cloud `.gitignore` excludes local environment files and build output.

## 4. Create the temporary store

1. Create an Upstash Redis database (or attach Vercel KV to the project).
2. Copy the REST URL and REST token into the project environment variables.
3. Use the Production and Preview environments for hosted deployments.
4. Keep the store private. Cloud stores short-lived relay state, guest sessions, admin/staff sessions, live events and audit entries with expiry; it does not store a permanent hotel business database.

## 5. Deploy on Vercel

1. Push the cloud repository to GitHub.
2. In Vercel, select **Add New Project** and import the repository.
3. Set the project root:
   - Standalone `Nexuzy-pms-Cloud` repository: repository root.
   - Monorepo checkout that contains the native PMS: `cloud`.
4. Framework preset: **Next.js**.
5. Install command: `npm ci` or `npm install`; build command: `next build`.
6. Add all required, storage and recommended environment variables for Production and Preview.
7. Deploy.
8. Open `https://<cloud-host>/api/health`. A healthy response shows:

   ```json
   {
     "status": "healthy",
     "product": "Nexuzy PMS Cloud",
     "version": "1.0.0",
     "developer": "Nexuzy Lab",
     "storage": "ok"
   }
   ```

9. If `status` is `degraded` or `storage` is `failed`, check the Upstash/KV variables and redeploy.

`vercel.json` sets the framework, `bom1` region and a 30-second duration limit for API routes.

## 6. Attach base domains

In Vercel → Project → Domains, add your base domains. The default product domains are:

- `cloudpms.nexuzy.in` — admin panel
- `apipms.nexuzy.in` — native PMS API
- `guest.nexuzy.in` — default guest portal

Follow the DNS records Vercel shows. Set `CLOUD_BASE_HOSTS` to the same hostnames. Do not point these domains at the desktop hotel application.

## 7. First administrator login and hotel connection

1. Open `https://<admin-host>/admin`.
2. Sign in with `CLOUD_ADMIN_EMAIL`, the password and the authenticator code from `CLOUD_ADMIN_TOTP_SECRET`.
3. Sensitive actions ask for the password and authenticator code again.
4. Go to **Connections → Create hotel connection**. Give the connection a clear hotel name.
5. Copy the one-time enrolment secret. It is shown once and cannot be read again.
6. **Approve** the connection before the hotel tries to connect.
7. In the native PMS, open **Settings → Nexuzy PMS Cloud**.
8. Enter the Cloud API domain (for example `https://apipms.nexuzy.in`), the connection ID and the one-time enrolment secret.
9. Choose the independent switches: cloud connection, remote staff access and Internet Room QR.
10. Save, then select **Connect**.
11. Confirm the connection is online, the device is active and the heartbeat is recent.

If the hotel uses a custom cloud domain, use that domain as the Cloud API domain and keep it in `CLOUD_BASE_HOSTS`.

## 8. Custom domains

1. In Cloud Admin → **Custom domains**, add `guest.hotelname.com` (guest portal) or `pms.hotelname.com` (staff portal) for the hotel connection.
2. At the hotel's DNS provider, add the shown records:
   - CNAME: hostname → `cname.vercel-dns.com`
   - TXT: `_nexuzy-verify.<hostname>` → `nexuzy-verify=<token>`
3. Click **Verify DNS**, then **Activate**.
4. If `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` are set, the panel can also register the domain in Vercel. Without them, add the domain in Vercel manually and use the shown DNS records.
5. The next heartbeat sends the active guest base URL to the native PMS. Newly printed Room QR codes use it.
6. Revoking a domain stops hostname routing.

Cloud does not change DNS without owner authorization.

## 9. Branding and logo files

The cloud app uses its own assets in `public/`:

| File | Where it is used |
| --- | --- |
| `public/logo.png` | Landing page, admin panel, staff portal, guest portal and footer |
| `public/favicon.png` | Browser icon and Apple touch icon |
| `public/nexuzy.ico` | Shortcut icon for Windows browsers |

The custom-domain middleware allows these asset paths. Replace the files only with the approved Nexuzy PMS brand assets, then rebuild and redeploy.

Hotel logos are separate. Hotel branding comes from the native PMS and is relayed to the guest portal for that hotel only.

## 10. Tests and checks

Run these commands before a release or after a change:

```bash
npm ci
npm run typecheck
npm test
npm run build
```

The test suite covers admin MFA, enrolment, device signatures, replay refusal, credential rotation and revocation, remote staff permissions and tenant isolation, live events, Room QR stay binding, checkout invalidation, invalid host handling and custom domains.

## 11. Security checklist

- Use HTTPS only. Vercel provides TLS for base and custom domains.
- Use a long unique admin password and store only its hash.
- Keep the TOTP secret private. Do not disable MFA.
- Set a long random `CLOUD_SIGNING_PEPPER` and keep it in Vercel environment variables only.
- Use Upstash Redis or Vercel KV in production.
- Do not commit `.env`, `.env.local`, tokens or private keys.
- Keep one-time enrolment secrets out of chat and tickets.
- Suspend or revoke a connection when a hotel or device is retired.
- Review audit history and active remote staff clients regularly.
- Keep Node.js and dependencies updated and review `npm audit` output.

## 12. Troubleshooting

- **`/api/health` returns 503 or `storage: "failed"`:** check `UPSTASH_REDIS_REST_URL`/`TOKEN` or `KV_REST_API_URL`/`TOKEN` and redeploy.
- **Admin login says MFA is not configured:** set `CLOUD_ADMIN_TOTP_SECRET` to a valid base32 secret.
- **Admin login refuses password:** regenerate `CLOUD_ADMIN_PASSWORD_HASH` with `node scripts/hash-password.mjs "..."` and remove any old development password fallback in production.
- **Native PMS cannot connect:** confirm the connection is approved, the connection ID and one-time secret match, the API domain is correct and the server clock is accurate.
- **Custom domain shows a routing error:** confirm the hostname is added and verified in Cloud Admin, DNS has propagated, and the hostname is not listed in `CLOUD_BASE_HOSTS`.
- **Guest Room QR uses the old address:** wait for the next PMS heartbeat after domain activation, then print a new QR.
- **Old logo still shows:** hard-refresh the browser cache after deployment.

## 13. Disable or remove cloud

To stop using cloud without losing hotel data:

1. In the hotel PMS, open **Settings → Nexuzy PMS Cloud** and turn off **Enable cloud connection**, or select **Disconnect**.
2. In Cloud Admin, suspend or revoke the hotel connection and revoke device credentials.
3. Optionally remove the Vercel project and Upstash database.

Native PMS, hotel LAN, local Room QR and the hotel SQLite database continue to work. Cloud removal does not delete hotel business data because hotel data stays in the local PMS.
