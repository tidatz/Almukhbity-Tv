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

The deploy command prints the actual Workers HTTPS address. Use that URL and register the owner account. The owner can grant the first super-admin role with the guarded SQL command in README, then assign other staff from the dashboard.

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

Configure repository Actions secret `CLOUDFLARE_API_TOKEN`, restricted to the target account's Worker deployment, D1 and required resources. Set `CLOUDFLARE_ACCOUNT_ID` as a repository variable or secret. Run the workflow named **Deploy to Cloudflare** manually after securely configuring the token and account ID. It provisions or reuses the named D1 database and an R2 bucket only when explicitly configured, injects the real database UUID into the ephemeral build configuration, tests, applies migrations and deploys. It does not publish credentials or make an R2 bucket public. The token must permit Workers Scripts and D1 management in the intended account. R2 permissions and prior activation are needed only if R2 is explicitly configured. This workflow does not enable any paid subscription. The workflow is never triggered automatically on pushes to avoid unintended production publication.

## 5. Production verification

- Register, sign out, sign back in, test both languages.
- Upload an authorized test video. Verify playback on Android, iOS Safari and desktop, interaction and report workflows.
- Test all admin roles, revoked sessions, blocked accounts, hidden video URLs and appeals.
- Inspect Cloudflare usage, error logs, rate limits and quota alerts.
- Establish backup and retention, incident handling and data deletion procedure.
- Complete security and privacy gates in README. Do not open registration publicly before the gates are met.

## 6. Native Android APK

After the Worker is successfully deployed, set the repository variable `ALMUKHBITY_API_BASE_URL` to the confirmed HTTPS origin or enter the URL when the app first opens. Run the native build workflow. See [MOBILE.md](MOBILE.md).
