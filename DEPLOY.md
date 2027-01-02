# Cloudflare deployment runbook

## Required account access

Use your own authenticated Cloudflare account. Do not paste passwords, sensitive tokens or secret keys into the public repository or chat. Authenticate Wrangler in your own terminal with the Cloudflare dashboard login flow, or use GitHub Actions encrypted secrets.

## 1. Provision (D1-only preview, no R2 activation)

The current configuration binds the existing project D1 database. It does not require a paid R2 or Stream subscription. D1 is used for chunked media with a 200 MB per-video output limit and 256 MiB shared pilot budget; the legacy direct route retains its 4 MiB limit for compatibility. Each new segment is at most 1 MiB. D1 is not production-scale video storage. Cloudflare free-tier limits still apply.

```sh
npm ci
npx wrangler login
npm run db:remote
npm run deploy
```

Only if the owner approves R2 billing in future: activate R2, create a private bucket, add an R2 binding named MEDIA to wrangler.jsonc, and set VIDEO_PROVIDER to r2 (or configure Stream). Existing D1 preview objects retain their storage key and remain playable.

The deploy command prints the actual Workers HTTPS address. Use that URL and register the owner account. The owner must sign in at /owner-access and generate a one-time reference. The infrastructure operator independently verifies account and session ownership before the guarded promotion below; email match alone is insufficient. No public route grants this role.

Set a random anonymous-view hashing secret:

```sh
npx wrangler secret put VIEW_SALT
```

Use a randomly generated secret from a password manager. Avoid collecting raw IP addresses in analytics.

## 2. Optional Cloudflare Stream (recommended for scalable video)

Enable Stream in the Cloudflare dashboard, review its pricing and quota, and obtain a narrowly scoped account Stream edit token. Store them via Wrangler secrets:

```sh
npx wrangler secret put CF_ACCOUNT_ID
npx wrangler secret put CF_STREAM_TOKEN
npx wrangler secret put CF_STREAM_HOST
```

CF_STREAM_HOST is solely the host such as customer-YOURCODE.cloudflarestream.com (no protocol/path), found in Cloudflare Stream's video player URL. Set `VIDEO_PROVIDER` to `stream` in wrangler.jsonc and redeploy. New uploads use Stream; existing R2 videos remain playable. The Worker generates single-use upload intents and checks provider processing state on request and a scheduled cron. Video status is never trusted from the client. The app uses signed, short-lived Stream iframe and native HLS playback; previously issued tokens may continue to work until their expiry, even after moderation. In R2 mode each media access is checked against the database.

Verify real upload, processing, signed playback, moderation and token expiry against an actual Stream account before launch. Direct POST upload is capped by the UI at 190 MB and max duration is 10 minutes; resumable tus upload is a later improvement.

## 3. Custom domain

In Cloudflare Workers settings, attach a domain you own. Confirm HTTPS. Add `/admin` to your monitoring/review workflow. Never place privileged credentials or admin-only data in public assets.

## 4. Manual GitHub Actions deployment

Configure repository Actions secret `CLOUDFLARE_API_TOKEN`, restricted to the target account's Worker deployment, D1 and required resources. Set `CLOUDFLARE_ACCOUNT_ID` as a repository variable or secret. Run the workflow named **Deploy to Cloudflare** manually after securely configuring the token and account ID. It provisions or reuses the named D1 database and an R2 bucket only when explicitly configured, injects the real database UUID into the ephemeral build configuration, tests, applies migrations and deploys. It does not publish credentials or make an R2 bucket public. The token must permit Workers Scripts and D1 management in the intended account. R2 permissions and prior activation are needed only if R2 is explicitly configured. This workflow does not enable any paid subscription. This workflow triggers on relevant main-branch pushes; never merge a deployment-bearing commit without release approval.

## 5. Production verification

- Register, sign out, sign back in, test both languages.
- Upload an authorized test video. Verify playback on Android, iOS Safari and desktop, interaction and report workflows.
- Test all admin roles, revoked sessions, blocked accounts, hidden video URLs and appeals.
- Inspect Cloudflare usage, error logs, rate limits and quota alerts.
- Establish backup and retention, incident handling and data deletion procedure.
- Complete security and privacy gates in README. Do not open registration publicly before the gates are met.

## 6. Native Android APK

After the Worker is successfully deployed, set the repository variable `ALMUKHBITY_API_BASE_URL` to the confirmed HTTPS origin or enter the URL when the app first opens. Run the native build workflow. See [MOBILE.md](MOBILE.md).

## 7. First-owner access (existing account; no credential sharing)
1. Open the actual HTTPS app at `/owner-access`; owner signs in privately using their existing account password (not in chat). Confirm ownership of the account independently; email registration alone is unverified and does not establish identity.
2. Request owner verification in that signed-in browser. The displayed random reference is not an authentication credential and cannot grant any role. It expires in 15 minutes, is superseded by a newer request for that user, and is invalid if the exact session logs out or expires.
3. Only after independent owner confirmation, authorized Cloudflare database operator executes the following guarded query in the **existing ALMUKHBITY D1** console with the verified owner email and exact request reference, using safely bound parameters in a trusted SQL client or exact verified values in the console. No public API accepts this grant. Never elevate based solely on an email string or a reference provided by an unknown account.

```sql
UPDATE users SET role='super_admin'
WHERE email=? AND role='user' AND status='active'
AND NOT EXISTS(SELECT 1 FROM users WHERE role='super_admin')
AND EXISTS(
 SELECT 1 FROM owner_bootstrap_claims c
 JOIN sessions s ON s.token_hash=c.session_hash AND s.user_id=c.user_id
 WHERE c.user_id=users.id AND c.id=?
 AND c.expires_at>unixepoch() AND s.expires_at>unixepoch()
);
```

Exactly one change is required. The database trigger writes the owner bootstrap audit, consumes pending claims, and revokes previous sessions. The owner signs in again at `/admin`, then verifies role and the dashboard. If there are zero changes, stop and re-verify; never loosen the condition. Do not expose passwords, session hashes, tokens or signing secrets.

Admin deletion is separate from moderation: only super-admin, a previously banned ordinary user, exact username confirmation, reason, current administrator password reauthentication and active session. D1 personal rows and media cascade transactionally, external media fail closed; audit records of moderation remain. Never delete an actual user as a system test. Hide/remove/restore videos are audited moderation states with appeals, not irreversible media erasure. Do not restore D1 Time Travel merely to roll back app code; doing so would overwrite newer user writes.

Before applying migration 0006 or 0007 remotely, capture exact D1 Time Travel bookmark and Worker version; migrations are additive and code rollback can retain tables. If migration fails, do not deploy; inspect migration state. Normal rollback is the previous Worker source/version, preserving database data. database restore requires separate owner approval because it discards newer writes.
