# Almukhbity TV: experience and verification plan

The goal is a video-first Islamic learning community with its own visual design, Kiswahili and English. Scope is the journey from guest to creator; not a copy of another company's brand/interface. This inventory distinguishes functioning features, pilots that need device validation, and dependencies not available on the no-billing infrastructure.

| Journey stage | Existing implementation | Next acceptance requirement |
|---|---|---|
| Guest browsing | Public vertical video feed, browser and native clients; registration at interaction; web resumes like/save/follow/comment after sign-in | Fast first frame; native resume of individual interaction; no fabricated demo engagement |
| Account | Email/password, username, session, profile photo, language, sign-out, deletion | Phone OTP and external providers need credentials and security review; age controls and account recovery need policy/testing |
| Feed | For You, Following, Friends, Trending, autoplay, pause, looping, seek, double tap, save, report; web data-saver and bounded video prefetch | Native data-saver, watch completion, low-bandwidth buffering and recommendations; avoid unnecessary collection |
| Search | Real topic, user and video search on the server; web recent-search history | Native search history, better filtering, hashtags and relevant suggestions |
| Profile | Avatar, posts/saved/liked, creator stats; three-column grid | Native real cover thumbnails, private posts and pinning |
| Social | Follow, mutual-friends feed, comments/replies, saves, notifications, DMs, blocks and reports | Comment likes/pins, private collections, reposts, message-media consent and retention |
| Create | Gallery/camera selection on Android, local conversion for supported formats, automatic fallback title, optional metadata, chunked retry transport; web local device draft recovery | Native local draft recovery, background queue, trimming, captions/cover/voiceover, per-video privacy |
| Moderation | Published first, review queue, user reports, moderation actions, appeals, audit | Automated classifiers and staffing escalation; moderation remains necessary |
| Analytics | Creator totals, views/watch seconds, likes and recommendations from behavior/topic | Accurate completion, retention cohorts and transparent ranking settings |
| LIVE | Not available on current free storage/video architecture | Real streaming ingest, media delivery, moderation, capacity test and explicit infrastructure approval |
| Money | Deferred by owner | Payments, wallet, gifts, shop, subscriptions, fraud controls and separate compliance scope |
| Releases | Verified Cloudflare deployment, Flutter source tests, APK signature/package verification and emulator install gate | Persistent Android release keystore, physical device tests, Apple's signed distribution |

No R2 or paid Cloudflare Stream service is enabled; D1 media storage has a 200 MB per-video limit plus a 256 MiB shared pilot allocation plus 32 MiB for profile photos. Do not market this as unlimited storage or production-scale parity. The pilot is useful but cannot replace independent device, load, security and moderation testing.
