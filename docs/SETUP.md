# Nexuzy PMS Cloud — Easy Setup Guide

For **Nexuzy PMS v1.4.6** · Cloud version **1.1.1** · Developed by **Nexuzy Lab**

This guide is for non-technical users. Normal setup needs no Redis, no Upstash, no TOTP env secret and no `.env` file.

## 1. What you need

- A Windows, Mac or Linux computer (or server/VPS).
- **Node.js 20.9 or newer** from https://nodejs.org.
- That is all for normal setup.

Cloud is optional. The native PMS, hotel LAN and local Room QR continue to work when cloud is off.

## 2. Start cloud (about 2 minutes)

### Windows

1. Open the `cloud` folder.
2. Double-click **`start-cloud.bat`**.
3. The first run installs packages and builds the app. Wait for the message **Nexuzy PMS Cloud is ready**.
4. The browser opens `http://127.0.0.1:3000/admin` automatically.

### Mac or Linux

Open a terminal in the `cloud` folder and run:

```bash
npm run easy
```

Or run `./start-cloud.sh`.

The command installs packages if needed, builds, starts cloud and prints the admin link. Keep the terminal window open while cloud is running. Press `Ctrl+C` to stop.

## 3. Create the one admin account

1. Open `http://127.0.0.1:3000/admin`.
2. On first run you see **Create your cloud admin account**.
3. Enter an email address and a password with at least 10 characters. Confirm the password.
4. Click **Create admin account**.
5. The **Security & 2FA** screen opens with a QR code.
6. Install Google Authenticator, Microsoft Authenticator or Authy on your phone, then scan the QR code.
7. Enter the 6-digit code from the phone and click **Turn on 2FA**.
8. Two-factor authentication is now on. Next sign-in asks for your password and the 6-digit phone code.

To add 2FA later, sign in and open the **Security & 2FA** tab.

The cloud needs only this **one** admin account. Hotel staff do not get cloud accounts.

## 4. Staff login

Remote staff open the staff portal (`http://127.0.0.1:3000/staff` or your staff domain) and enter:

- Six-digit Staff Login ID
- Their own **Nexuzy PMS username and password**

No separate cloud username or password is needed. Permissions still come from the hotel PMS.

## 5. Where cloud saves data

**Cloud stores no hotel business data.** Rooms, bookings, guests, bills, menus, staff and settings stay in the hotel PMS SQLite database. Cloud only relays live requests through its signed outbound connection and keeps short-lived copies in memory or the shared store.

Cloud creates a `.cloud-data` folder automatically beside the app for its own small control data:

- `.cloud-data/store.json` — one cloud admin account, hotel connection pairing, device credentials, sessions, audit history and short-lived relay requests.
- `.cloud-data/pepper` — automatic signing key.

Do not delete this folder. Back it up if you move cloud to another computer.

No Redis or Upstash is needed for a normal single-server setup. Upstash/Vercel KV is needed only when local files are temporary or shared by several instances, such as Vercel serverless or a Render free instance.

## 6. Connect a hotel PMS

1. In Cloud Admin, open **Connections**.
2. Enter a hotel name and click **Create connection**.
3. First confirm your password (and 2FA code when 2FA is on).
4. Copy the one-time enrollment secret. It is shown once.
5. Click **Approve** on the connection.
6. On the hotel computer, open Nexuzy PMS → **Settings → Nexuzy PMS Cloud**.
7. Enter the Cloud API address, connection ID and one-time enrollment secret.
8. Turn on the switches you need: cloud connection, remote staff access, Internet Room QR.
9. Save, then click **Connect**.
10. Confirm the connection shows **online** and the heartbeat is recent.

## 7. Custom domains (optional)

1. The shared Nexuzy platform hosts (`cloudpms.devilone.in`, `apipms.devilone.in` and `guest.devilone.in`) are configured once in Vercel and your DNS provider. They are base hosts and must **not** be added as hotel custom domains or verified separately for staff and guest routes.
2. Staff use `https://cloudpms.devilone.in/staff` and the hotel's six-digit Staff Login ID.
3. Guest Room QR traffic uses `https://guest.devilone.in` as the shared guest base URL.
4. Use **Custom domains** only when an individual hotel wants to use its own domain. Those hotel-owned domains require both the exact CNAME target shown by Vercel and the Nexuzy TXT ownership record.

Cloud never changes DNS by itself.

## 8. Deploy on Render or Vercel (optional)

### Render — easiest cloud deploy

Use the included `render.yaml` Blueprint in the cloud folder. It creates one Node web service with a 1 GB persistent disk at `/var/data`, sets `CLOUD_DATA_DIR=/var/data` and uses `/api/health` as the health check.

1. Push the cloud repository (or the main repository with root directory `cloud`) to GitHub.
2. In Render, choose **New → Blueprint** and select the repository.
3. Apply the Blueprint. No Redis, no Upstash and no signing secret are needed for this single service.
4. Open `https://<your-service>.onrender.com/api/health` and confirm `storage_mode: "file"`, `storage_persistent: true` and `hotel_data_stored: false`.
5. Open `/admin`, create the one admin account and scan the 2FA QR code.

A Render **free** web service has a temporary filesystem. Use a paid persistent disk as in the Blueprint, or connect Upstash/Vercel KV and set `CLOUD_SIGNING_PEPPER`.

### Vercel — serverless needs shared cloud control storage

Vercel does not keep local files between instances. The cloud still stores no hotel data, but it must keep its small control state (admin account, connection records, sessions, relay requests) in a shared store:

1. Import the cloud repository in Vercel.
2. Set **Root Directory** to the repository root (standalone cloud repo) or `cloud` (main repo).
3. Connect Upstash Redis or Vercel KV in the Vercel project. Vercel adds the env variables automatically.
4. Set `CLOUD_SIGNING_PEPPER` to a long random value (at least 32 random bytes, represented as hex). Add it to the Vercel **Production** environment and every other environment that serves the Cloud API. All instances must use exactly the same value.
5. Add public base domains if needed (`CLOUD_ADMIN_BASE`, `CLOUD_API_BASE`, `CLOUD_GUEST_BASE`, `CLOUD_BASE_HOSTS`).
6. Deploy, open `https://<cloud-host>/api/health` and confirm `storage_mode: "upstash"`, `storage_persistent: true` and `hotel_data_stored: false`. Then open `/admin`, create the admin account and scan the 2FA QR code.

Without Upstash/Vercel KV, `/api/health` shows `status: "degraded"` and a warning. Do not create the admin account on a degraded Vercel deployment because the account will disappear when the instance restarts.

`CLOUD_SIGNING_PEPPER` is mandatory on Vercel and other serverless or multi-instance deployments. If it is missing, health reports `signing_pepper_available: false`, status becomes `degraded`, and signing/enrollment operations fail safely rather than using inconsistent per-instance keys. For a single normal server, VPS or Render service with a persistent disk, cloud creates and reuses `.cloud-data/pepper` automatically.

## 9. Optional environment variables

Normal start needs no environment variables. For advanced use, copy `.env.example` to `.env.local` or add values in your hosting panel.

| Variable | When needed | Purpose |
| --- | --- | --- |
| `PORT` | Optional | Local port for `npm run easy`; default `3000` |
| `CLOUD_DATA_DIR` | Optional (set to `/var/data` on Render disk) | Folder for built-in control storage; default `.cloud-data`. This is a folder path, not a secret |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Vercel, Render free, or multi-server | Shared storage for cloud control data only; no hotel data is stored |
| `KV_REST_API_URL` / `KV_REST_API_TOKEN` | Vercel KV alternative | Shared storage for cloud control data only |
| `CLOUD_ADMIN_BASE`, `CLOUD_API_BASE`, `CLOUD_GUEST_BASE`, `CLOUD_BASE_HOSTS` | Public deployment | Set `CLOUD_GUEST_BASE=https://guest.devilone.in`; public base hosts are platform domains, not hotel custom domains |
| `CLOUD_SIGNING_PEPPER` | Required on Vercel/serverless and multi-instance deployments | Stable signing and encryption key; use the same long random value on every instance. Local single-server installs use `.cloud-data/pepper` automatically. |
| `CLOUD_ADMIN_EMAIL`, `CLOUD_ADMIN_PASSWORD_HASH`, `CLOUD_ADMIN_TOTP_SECRET` | Advanced / legacy | Optional env-managed admin. Not needed for browser setup |
| `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `CLOUD_CNAME_TARGET` | Optional | Automatic Vercel custom domain registration |

Never commit `.env`, `.env.local`, `.cloud-data` or real secrets.

## 10. Checks

```bash
npm ci
npm run typecheck
npm test
npm run build
```

## 11. Security checklist

- Use HTTPS when cloud is on the internet.
- Use a long unique admin password.
- Turn on 2FA from the admin panel and keep the phone app safe.
- Do not share the one-time enrollment secret.
- Keep `.cloud-data` private and backed up.
- Suspend or revoke a connection when a hotel or computer is retired.
- Review the audit history regularly.

## 12. Troubleshooting

- **Node.js is not found:** install Node.js 20.9 or newer from https://nodejs.org, then run `start-cloud.bat` or `npm run easy` again.
- **Browser does not open:** open `http://127.0.0.1:3000/admin` by hand.
- **Port 3000 is in use:** set another port, for example `set PORT=3001` then `start-cloud.bat` on Windows, or `PORT=3001 npm run easy` on Mac/Linux.
- **Wrong authenticator code:** check the phone clock is set to automatic time, then try the new 6-digit code.
- **Native PMS cannot connect:** confirm the connection is approved, the connection ID and one-time secret match, the API address is correct and the clock is accurate.
- **Vercel or Render free loses the admin account:** the filesystem is temporary. Connect Upstash/Vercel KV and set `CLOUD_SIGNING_PEPPER`, or use a Render persistent disk, then create the admin again.
- **Old logo still shows:** hard-refresh the browser cache.

## 13. Disable or remove cloud

1. In the hotel PMS, open **Settings → Nexuzy PMS Cloud** and turn off **Enable cloud connection**, or click **Disconnect**.
2. In Cloud Admin, suspend or revoke the hotel connection and revoke device credentials.
3. Optionally stop the cloud app and remove the server or Vercel project.

Native PMS, hotel LAN, local Room QR and hotel SQLite data continue to work. Cloud removal does not delete hotel business data.
