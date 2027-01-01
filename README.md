# Almukhbity TV

An independent, bilingual Islamic video and learning community. A full-stack Cloudflare web application with installable mobile PWA and a separate administration area. Original visual identity and implementation.

**Status:** working initial release candidate, not yet connected to a live Cloudflare account or certified for public production.

## What is implemented

- Native Flutter client source for Android and iOS; video playback, native picker/camera capture, OS sharing, secure sessions, and server setup.
- Mutual-follow direct messages, reporting of received messages, admin message report queue, private creator analytics, and feed dismissal.
- Responsive short-video feed, vertical scroll, autoplay/pause for R2 video, For You, Following, Trending and Latest.
- Real accounts, sessions, profiles, searchable creators, categories and videos; likes, bookmarks, comments/replies, follows, blocking and sharing.
- Creator uploads with progress, titles/descriptions/tags, language/category, comment preferences; creator video management, status and appeals.
- Immediate publishing after upload or Stream processing, queued post-publication review, reports, admin content actions, verification and audit logging.
- Staff dashboard at `/admin`; role checks on the server, overview metrics, account suspension/bans, review queue, reports, comments, verification, categories, appeals, announcements and audit.
- Cloudflare D1 (SQLite), Workers static assets and API, a hard-capped D1 preview video store (no R2 subscription); optional private R2 bucket and Cloudflare Stream direct upload and signed iframe playback.
- Kiswahili and English core UI, mobile navigation, installable PWA shell, private API responses. No fabricated videos or analytics.

## Live pilot

- Website: https://almukhbity-tv.tidatzacademy.workers.dev/
- Health: https://almukhbity-tv.tidatzacademy.workers.dev/api/health
- Android pilot APK/AAB: https://github.com/tidatz/Almukhbity-Tv/releases/tag/v0.1.0-pilot.1

Cloudflare deployment and the live API smoke test succeeded: signup, login, D1 media upload, byte-range/full-file retrieval and deletion. Enter the verified HTTPS website URL on first launch if the APK requests a server. This is a free-tier pilot with a 200 MB per-video cap (after local conversion) and shared 256 MiB media budget for chunked uploads; the legacy single-request path retains its 4 MiB compatibility limit. Not certified for public-scale production. The owner must register and establish the first super-admin securely.

## Quick start (local)

Requires Node.js 22+ and npm.

```sh
npm ci
npm test
npm run check
npm run db:local
npm run dev
```

Open the URL Wrangler prints. Register an account. To promote your own first account to super admin, run (replace the email with the exact email you registered, then sign out and in):

```sh
npx wrangler d1 execute DB --local --command "UPDATE users SET role='super_admin' WHERE email='owner@example.com' AND NOT EXISTS(SELECT 1 FROM users WHERE role='super_admin');"
```

The same command with `--remote` is for the **owner only**, after verifying your live database and registering your production account. Never expose a super-admin bootstrap route publicly or share passwords/API tokens.

Open `/admin` once signed in. Ordinary users cannot promote themselves.

For a dependency-light development adapter (not production), use `node scripts/local-server.mjs`. It persists local SQLite and video files under `.wrangler/dev/`. This adapter is separate from Wrangler's local database. To promote your local adapter account, use that adapter's database only.

## Deploy to Cloudflare

See [DEPLOY.md](DEPLOY.md). The D1 binding in `wrangler.jsonc` points to the dedicated live database. The manually triggered deployment workflow provisions or reuses named Cloudflare resources and verifies the UUID without committing account credentials. Local migrations still use an isolated local database.

## Mobile

The repository includes a dedicated Flutter native client in `mobile/` in addition to the installable web PWA. It uses bearer sessions stored by the mobile secure-storage plugin and the same backend. See [MOBILE.md](MOBILE.md) for Android APK/AAB builds, iOS compilation, signing and first-time server configuration. Test-signed APK/AAB artifacts do not certify Play Store readiness; a signed IPA requires Apple credentials.

## Project layout

- `mobile/`: Flutter native client source and a unit test
- `public/`: responsive bilingual PWA, service worker and assets
- `src/worker.mjs`: Worker API, authentication, media endpoints, social and moderation logic
- `migrations/`: database migration
- `tests/`: SQLite-based integration tests and local adapter
- `scripts/`: development / deployment helpers
- `.github/workflows/`: CI and manually triggered deployment workflow

## Release limits

Do not claim TikTok-scale or complete feature parity. Ranking is transparent and rule-based, not a large ML model. New D1 media uploads have a 200 MB output cap and reserve bytes from a shared 256 MiB media budget, transfer 1 MiB chunks and support cross-segment playback. Older clients use the bounded legacy path. Compatible formats can be converted on supported client devices; not all codecs are supported. D1 remains a pilot, not mass-scale video storage. R2 mode accepts MP4/WebM with a basic file-header check and offers original-file playback, not transcoding/adaptive quality. The Stream provider requires a paid/enabled account and its real integration must be exercised. The current Stream iframe does not record player-specific video analytics. PWA core copy is bilingual; several admin operations, server errors and technical status labels are English. Email verification and recovery, OAuth, robust spam/abuse detection, advanced recommendation, push notifications, live streaming, real-time chat delivery, dedicated structured lessons, advanced creator analytics, captions, a comprehensive accessibility/security audit, native app-store builds and rigorous load testing are not yet implemented/certified.

Before public release: add verified email and recovery, 2FA or managed identity for staff, stronger rate limits/Turnstile, service quotas and abuse monitoring, video scanning/transcoding, moderation staffing, content removal/appeals policy, consent/privacy/terms and copyright process, backup/restore and monitoring, accessibility and device testing. Obtain permission for any religious recordings, recitations, media and assets uploaded to the platform. Respect scholarly differences; review for policy violations rather than judging an interpretation by automated systems.
