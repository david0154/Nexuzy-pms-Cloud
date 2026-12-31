# Nexuzy PMS Cloud — Complete Setup, Domain & Deployment Guide

**Compatible PMS release:** Nexuzy PMS v1.4.6  
**Cloud release documented:** v1.1.1  
**Runtime:** Node.js 20.9 or newer  
**Maintainer:** Nexuzy Lab

This guide covers local installation, first admin setup, 2FA, persistent storage, signing-key configuration, Vercel and Render deployment, production domains, DNS, hotel enrollment, verification and troubleshooting.

> Cloud is an optional communication layer. Hotel business data remains in the hotel's native Nexuzy PMS database. Cloud stores its own control data and temporary relay state only.

## 1. Architecture and prerequisites

### What Cloud does

- Hosts the Cloud admin and remote Staff Portal.
- Provides a public API endpoint for connected PMS agents.
- Provides an internet Guest Portal endpoint for supported Room QR workflows.
- Relays authorized requests over signed outbound connections.
- Stores Cloud admin, connection/device credentials, sessions, audit events and short-lived relay state.

### What Cloud does not store

Cloud does not maintain the hotel's room, booking, guest, invoice, bill, restaurant, staff or hotel-settings database. Those records remain in the hotel's local PMS database.

### Requirements

| Requirement | Local / VPS | Vercel |
| --- | --- | --- |
| Node.js 20.9+ | Yes | Managed by platform/build environment |
| Persistent file storage | Yes | No |
| Upstash Redis or Vercel KV | No for one persistent instance | Yes |
| Stable `CLOUD_SIGNING_PEPPER` | Auto-generated file is supported | Yes |
| HTTPS | Required for internet-facing production | Provided by Vercel |
| Domain and DNS access | Only for custom/public domain | Required for production domains |

## 2. Install and start locally

### Windows

1. Install Node.js 20.9 or newer from https://nodejs.org/.
2. Download or clone this repository.
3. Open the repository's Cloud folder.
4. Double-click `start-cloud.bat`.
5. On first launch, the script installs npm packages if needed, builds the Next.js application and starts the production server.
6. Open `http://127.0.0.1:3000/admin` if the browser does not open.

### macOS / Linux

From the repository folder:

```bash
npm run easy
```

Alternative:

```bash
chmod +x start-cloud.sh
./start-cloud.sh
```

Keep the terminal open while Cloud is running. Press `Ctrl+C` to stop the process.

### Manual install / development

```bash
npm ci
npm run typecheck
npm test
npm run build
npm run start
```

Development mode:

```bash
npm run dev
```

Default local port is `3000`. To use another port:

**Windows CMD**
```cmd
set PORT=3001
npm run easy
```

**macOS / Linux**
```bash
PORT=3001 npm run easy
```

## 3. Create the Cloud administrator and enable 2FA

1. Open `http://127.0.0.1:3000/admin`.
2. On a fresh installation, choose **Create your cloud admin account**.
3. Enter the administrator email and a unique password of at least 10 characters.
4. Submit the account creation form.
5. Open the **Security & 2FA** screen.
6. Scan the displayed QR code using Google Authenticator, Microsoft Authenticator or another compatible TOTP authenticator.
7. Enter the current six-digit code and enable 2FA.
8. Save recovery information securely if the application provides it; do not share authenticator codes.

This is the single Cloud administrator account. Hotel staff do not need separate Cloud accounts; they authenticate with their own hotel PMS username and password through the Staff Portal.

## 4. Persistent storage and signing key

Cloud requires persistent storage for its own control data. The signing key is also important: it is used for signing-related secret handling and encryption of stored device secrets. Losing or changing it can invalidate existing device credentials and make encrypted secrets unreadable.

### Local computer or one VPS

By default, Cloud creates:

- `.cloud-data/store.json` — Cloud admin, hotel connection records, device credentials, sessions, audit history and relay state.
- `.cloud-data/pepper` — automatically generated persistent signing key.

The key is generated using 32 cryptographically random bytes and stored with restrictive file permissions where supported. Keep the entire `.cloud-data` directory private, persistent and backed up. Do not delete it during an upgrade.

You can change the storage directory with:

```bash
CLOUD_DATA_DIR=/var/lib/nexuzy-cloud npm run start
```

On Windows CMD:

```cmd
set CLOUD_DATA_DIR=C:\NexuzyCloudData
npm run start
```

### Vercel or multiple instances

A serverless or multi-instance deployment must use a shared persistent store and one stable signing key shared by all instances.

Supported store environment pairs:

```env
UPSTASH_REDIS_REST_URL=
UPSTASH_REDIS_REST_TOKEN=
```

or:

```env
KV_REST_API_URL=
KV_REST_API_TOKEN=
```

Set one complete pair. Do not mix a URL from one provider with a token from another.

Generate a 32-byte random signing key locally. Example using Node.js:

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the generated value directly into the hosting provider's secret environment variable named:

```env
CLOUD_SIGNING_PEPPER=your_generated_64_character_hex_value
```

This is a placeholder, not a usable key. Generate your own value. Use the exact same value for every Cloud API instance and every environment that must share the same Cloud data. Do not put the value in Git, README files, screenshots, support messages or client-side variables.

**Important:** do not casually rotate `CLOUD_SIGNING_PEPPER` after hotels have enrolled. A change can prevent Cloud from decrypting previously stored device secrets and can break existing device authentication. Plan a controlled credential re-enrollment if a key must be replaced.

## 5. Deploy to Vercel

### Import the repository

1. Push the Cloud project to GitHub.
2. In Vercel, choose **Add New → Project** and import `david0154/Nexuzy-pms-Cloud`.
3. For this standalone repository, set **Root Directory** to the repository root (`./`). If deploying from the combined Nexuzy PMS repository instead, set Root Directory to `cloud`.
4. Framework preset should be Next.js. The repository's `vercel.json` specifies the Next.js build and Mumbai region (`bom1`).
5. Keep the configured install command `npm install` and build command `next build`, or use the values from `vercel.json`.

### Connect persistent storage

1. Open the Vercel project **Storage** tab.
2. Create or connect an Upstash Redis integration, or a supported Vercel KV store.
3. Confirm the project has one complete credential pair:
   - `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`, or
   - `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
4. Add the `CLOUD_SIGNING_PEPPER` value generated in Section 4.
5. Apply these values to **Production**. Also configure Preview or Development only if those deployments are intended to use persistent Cloud data; use a separate store/key for isolated test environments.
6. Redeploy after changing environment variables.

Do not create the first production admin account until the storage and signing key are configured and health reports healthy.

### Configure Vercel environment variables

Set these values for the production deployment:

```env
CLOUD_ADMIN_BASE=https://cloudpms.devilone.in
CLOUD_API_BASE=https://apipms.devilone.in
CLOUD_GUEST_BASE=https://guest.devilone.in
CLOUD_SIGNING_PEPPER=your_own_generated_secret
```

The base hostnames are already recognized by the application. `CLOUD_BASE_HOSTS` is optional and is only needed when adding extra shared platform hostnames:

```env
CLOUD_BASE_HOSTS=cloudpms.devilone.in,apipms.devilone.in,guest.devilone.in
```

Do not add hotel-owned custom domains to `CLOUD_BASE_HOSTS`; those are managed through the Cloud Admin custom-domain workflow.

## 6. Configure production domains and DNS

The current shared Nexuzy platform hostnames are:

| Function | Domain |
| --- | --- |
| Admin and Staff Portal | `cloudpms.devilone.in` |
| PMS API / agent endpoint | `apipms.devilone.in` |
| Guest Portal | `guest.devilone.in` |

### Add domains in Vercel

1. Open the correct Vercel project.
2. Open **Settings → Domains**.
3. Add each hostname above to the project that serves Nexuzy PMS Cloud.
4. Vercel displays the DNS record required for each hostname. Use the exact target shown by Vercel if it differs from the current configured default.
5. Complete the DNS records at the authoritative DNS provider for `devilone.in`.
6. Wait for Vercel to show the domains as configured and for HTTPS certificates to become active.

### DNS record guidance

The current application custom-domain default CNAME target is:

```text
e498b5523b7c4b0d.vercel-dns-017.com
```

Use the exact record Vercel displays for the project; do not assume the default target is correct for a different Vercel project.

At your DNS provider, create the CNAME records for the three shared platform hosts using the target Vercel provides. Example shape:

| Type | Name / Host | Value |
| --- | --- | --- |
| CNAME | `cloudpms` | Vercel-provided target |
| CNAME | `apipms` | Vercel-provided target |
| CNAME | `guest` | Vercel-provided target |

If the DNS provider automatically appends the zone name, enter only the host label (for example, `cloudpms`) rather than duplicating `.devilone.in`. Remove conflicting A, AAAA or CNAME records for the same hostname if Vercel instructs you to do so. Do not proxy the records through a CDN unless the platform configuration explicitly supports it.

### Verify each hostname

After DNS propagation:

- Open `https://cloudpms.devilone.in/api/health` and check the health response.
- Open `https://cloudpms.devilone.in/admin`.
- Open `https://cloudpms.devilone.in/staff`.
- Confirm the API hostname is assigned to the Cloud project and is reachable over HTTPS.
- Confirm the guest hostname is assigned and opens the Guest Portal route when a valid guest URL is used.

A DNS record alone does not deploy the app or configure Vercel. Both the Vercel project domain assignment and DNS provider records are required.

## 7. Hotel-owned custom domains

The shared platform domains above are not hotel custom domains. Use **Custom domains** in Cloud Admin only when a hotel wants its own hostname.

For each hotel custom domain:

1. Create or select the hotel's active connection in Cloud Admin.
2. Open **Custom domains** and add the hotel hostname.
3. Choose the correct domain type: guest or PMS/staff.
4. Copy the exact CNAME and TXT records shown by Cloud Admin.
5. Add both records at the hotel's DNS provider:
   - CNAME: hotel hostname → configured Vercel CNAME target.
   - TXT: `_nexuzy-verify.<hotel-hostname>` → exact `nexuzy-verify=...` token shown by Cloud.
6. If automatic Vercel domain registration is desired, configure `VERCEL_TOKEN` and `VERCEL_PROJECT_ID` as server-side environment secrets. Otherwise add the hostname manually in Vercel **Settings → Domains**.
7. Return to Cloud Admin and run DNS verification.
8. Activate the domain only after verification succeeds and the hotel connection is active.
9. Test the domain over HTTPS.

Optional domain automation variables:

```env
VERCEL_TOKEN=your_vercel_api_token
VERCEL_PROJECT_ID=your_vercel_project_id
VERCEL_CNAME_TARGET=e498b5523b7c4b0d.vercel-dns-017.com
```

Keep the token private and server-side. `VERCEL_CNAME_TARGET` is the actual variable used by the current domain implementation. Do not use `CLOUD_CNAME_TARGET`.

## 8. Deploy to Render

The repository includes `render.yaml` for one Node web service with a 1 GB persistent disk mounted at `/var/data`.

1. Push the repository to GitHub.
2. In Render, choose **New → Blueprint**.
3. Select the repository and apply the Blueprint.
4. Confirm the service has the persistent disk mounted at `/var/data`.
5. Confirm `CLOUD_DATA_DIR=/var/data`.
6. Wait for the build and service to become live.
7. Open `https://<your-render-service>/api/health`.
8. Expect `storage_mode: "file"`, `storage_persistent: true`, `signing_pepper_available: true` and `hotel_data_stored: false`.
9. Create the admin account at `/admin` and enable 2FA.

The included Blueprint uses the Render Starter plan because persistent disks require a paid service. A Render free instance has an ephemeral filesystem and is not suitable for production file storage. If using a different hosting plan or multiple instances, configure a shared store and stable signing key.

## 9. Connect a hotel Nexuzy PMS installation

Before pairing, confirm the Cloud deployment health is healthy and the hotel computer has internet access.

1. Sign in to Cloud Admin.
2. Open **Connections**.
3. Create a connection for the hotel and record the connection ID.
4. Copy the one-time enrollment secret. Treat it like a password; it should be entered only into the intended hotel PMS installation.
5. Complete the required approval step in Cloud Admin.
6. On the hotel's computer, open Nexuzy PMS.
7. Go to **Settings → Nexuzy PMS Cloud**.
8. Enter the Cloud API address, for example `https://apipms.devilone.in`.
9. Enter the connection ID and the one-time enrollment secret.
10. Enable the Cloud connection.
11. Enable only the required features, such as Remote Staff Access and Internet Room QR.
12. Save and click **Connect**.
13. Return to Cloud Admin and confirm the device is enrolled and the heartbeat becomes recent/online.

The PMS agent initiates outbound HTTPS requests. Do not open inbound ports on the hotel's router for this connection. Staff use the Staff Portal URL and the hotel's six-digit Staff Login ID, then sign in with their own PMS username and password.

If enrollment fails, verify that the secret belongs to the same connection, has not expired or been rotated, and was copied exactly. Do not create duplicate hotel connections to work around an invalid secret. Rotate the existing connection's enrollment secret using the supported admin workflow when necessary.

## 10. Health verification and release checklist

Open `/api/health` on the deployed Cloud host. A healthy deployment should report:

```json
{
  "status": "healthy",
  "storage": "ok",
  "storage_persistent": true,
  "signing_pepper_available": true,
  "hotel_data_stored": false
}
```

The timestamp and some metadata fields are dynamic. The important conditions are persistent storage and an available signing key.

Before production handover:

- [ ] Production deployment completed.
- [ ] All three platform domains added to the correct Vercel project.
- [ ] DNS records point to the target shown by Vercel.
- [ ] HTTPS works on admin, API and guest hostnames.
- [ ] Shared storage credentials are configured for serverless.
- [ ] Stable signing key is configured and securely backed up.
- [ ] `/api/health` returns `healthy`.
- [ ] One Cloud admin account created.
- [ ] Authenticator 2FA enabled.
- [ ] Test hotel connection enrolled.
- [ ] PMS heartbeat shows online.
- [ ] Staff login tested with a real PMS staff account.
- [ ] Guest QR flow tested with a valid room token.
- [ ] No secrets or `.cloud-data` files committed to Git.

## 11. Environment variable reference

| Variable | Required when | Description |
| --- | --- | --- |
| `PORT` | Optional | Local service port; default 3000 |
| `CLOUD_DATA_DIR` | Optional | Persistent file-storage directory |
| `CLOUD_ADMIN_BASE` | Public deployment | Admin/staff public base URL |
| `CLOUD_API_BASE` | Public deployment | API base URL for PMS agents |
| `CLOUD_GUEST_BASE` | Public deployment | Guest portal base URL |
| `CLOUD_BASE_HOSTS` | Optional | Additional comma-separated shared base hostnames |
| `UPSTASH_REDIS_REST_URL` | Shared store | Upstash REST endpoint |
| `UPSTASH_REDIS_REST_TOKEN` | Shared store | Upstash REST token |
| `KV_REST_API_URL` | Shared store alternative | Vercel KV REST endpoint |
| `KV_REST_API_TOKEN` | Shared store alternative | Vercel KV REST token |
| `CLOUD_SIGNING_PEPPER` | Serverless / multi-instance | Stable secret for signing and encryption |
| `CLOUD_ADMIN_EMAIL` | Advanced / legacy | Optional environment-managed admin |
| `CLOUD_ADMIN_PASSWORD_HASH` | Advanced / legacy | Optional precomputed admin password hash |
| `CLOUD_ADMIN_TOTP_SECRET` | Advanced / legacy | Optional environment-managed TOTP secret |
| `CLOUD_ADMIN_SESSION_HOURS` | Optional | Admin session lifetime |
| `CLOUD_STAFF_SESSION_HOURS` | Optional | Staff session lifetime |
| `VERCEL_TOKEN` | Optional domain automation | Server-side Vercel API token |
| `VERCEL_PROJECT_ID` | Optional domain automation | Vercel project identifier |
| `VERCEL_CNAME_TARGET` | Optional | Override for generated custom-domain CNAME target |

Normal local setup does not need these variables. Use `.env.example` as a template, and never commit populated secrets.

## 12. Security and backup

- Use HTTPS for all internet-facing Cloud traffic.
- Use a unique, long Cloud admin password and enable 2FA.
- Keep enrollment secrets private and use them only once.
- Keep `.cloud-data` private; it contains credentials and security-sensitive control data.
- Back up the persistent data directory securely and test restoration.
- Keep the signing key backed up alongside the Cloud data. A backup without the matching key may not restore device-secret access.
- Do not rotate the signing key without a migration/re-enrollment plan.
- Restrict access to hosting provider, DNS and environment settings.
- Revoke retired devices and suspend or revoke hotel connections that should no longer access Cloud.
- Review audit history and rotate exposed enrollment credentials.
- Never commit `.env`, `.env.local`, `.cloud-data`, tokens or generated keys.

## 13. Troubleshooting

| Symptom | What to check |
| --- | --- |
| Node.js not found / version error | Install Node.js 20.9+ and reopen the terminal. |
| Browser does not open | Browse manually to `http://127.0.0.1:3000/admin`. |
| Port already in use | Set `PORT=3001` and restart. |
| Admin account disappears after redeploy | Vercel/ephemeral storage is being used without a shared persistent store. Configure Upstash/KV and redeploy. |
| Health reports storage degraded | Check the complete Upstash or KV URL/token pair and provider connectivity. |
| Health reports signing key missing | Set `CLOUD_SIGNING_PEPPER` in the correct deployment environment and redeploy. |
| Device signatures fail after restore | Confirm the original signing key was restored unchanged with the Cloud store. |
| PMS enrollment says credentials invalid | Confirm the current connection ID and current one-time enrollment secret; rotate the existing secret if it was exposed or invalidated. |
| PMS heartbeat stays offline | Check the PMS agent is running, API URL is correct, outbound internet access works, and device enrollment succeeded. |
| Vercel domain shows invalid configuration | Confirm the domain is added to the correct project and DNS matches the exact Vercel target. |
| Custom domain remains pending | Confirm both the CNAME and exact TXT verification record have propagated; rerun verification. |
| Guest portal does not open | Confirm guest hostname, active connection, room QR token and guest feature setting. |
| Staff portal shows no in-house stays | This can be a valid empty result when no guests are currently checked in; inspect Reservations for arrivals. |

For support, provide the Cloud version, hosting type, health response with all secret values removed, and relevant error text. Never send passwords, TOTP codes, enrollment secrets, API tokens or signing keys.

## 14. Disable or remove Cloud

1. In the hotel PMS, open **Settings → Nexuzy PMS Cloud** and disable the Cloud connection or disconnect the device.
2. In Cloud Admin, suspend or revoke the hotel connection and revoke credentials when appropriate.
3. Stop the Cloud service or remove the hosting project if Cloud is no longer needed.
4. Retain or securely delete Cloud control-data backups according to the operator's retention policy.

Disabling or removing Cloud does not delete the hotel's local PMS database. Native PMS, hotel LAN and local Room QR operation continue independently.
