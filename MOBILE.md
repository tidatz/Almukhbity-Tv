# Native Almukhbity TV

A Flutter application, not a website WebView. Source is in `mobile/lib`. Android and iOS project files are generated reproducibly from Flutter's official platform templates then configured by `scripts/prepare-mobile.py`.

## Build requirements and artifacts

GitHub Actions **Android APK and native build validation** generates an installable APK and an Android App Bundle using Flutter's template test signing; it runs the Flutter analyzer and unit test before attempting builds. A workflow run must complete successfully and expose an artifact before it is considered built.

- Android APK artifact: `almukhbity-tv-android-apk-test` (install on a test Android device; permit installation from trusted sources if prompted).
- Android AAB artifact: `almukhbity-tv-android-aab-test` (test signing, not for publishing on Play Store).
- iOS source: manually dispatch the workflow to validate an unsigned device app on a macOS runner. An unsigned `Runner.app` is **not** an installable IPA.

For local native builds with Flutter stable and platform SDKs:

```sh
flutter create --platforms=android,ios --org tv.almukhbity --project-name app --no-pub native-build
python3 -m pip install pillow
python3 scripts/prepare-mobile.py native-build
cd native-build
flutter pub get
flutter analyze --no-fatal-infos --no-fatal-warnings
flutter test
flutter build apk --release --dart-define=API_BASE_URL=https://YOUR-VERIFIED-SERVER
flutter build appbundle --release --dart-define=API_BASE_URL=https://YOUR-VERIFIED-SERVER
```

Persistently signed production application ID is `tv.almukhbity.app`. New ephemeral test pilot version 1.2.3+9 uses `tv.almukhbity.pilot.v123`; it is separately installable, not an in-place update of v122. Server account/data stay on the same backend. The optional server origin must be an actual HTTPS URL. If it is omitted, the app asks the user to enter the official URL on first launch. The server endpoint must be deployed; an APK without that URL is not yet connected to a live service. Do not enter untrusted server addresses or send credentials to anyone claiming to operate a different backend.

## Production signing

The owner must create a long-term Android upload key, safeguard an offline backup, and configure the release signing settings described in Flutter's official Android deployment guide. A test-signed APK cannot be updated in place by an APK signed using a different key; users will need to uninstall the test build first. Never commit private signing material.

For iOS, use a Mac with Xcode and an Apple Developer team. Set the Runner bundle identifier, configure signing and distribution provisioning, satisfy App Store review requirements, and run:

```sh
flutter build ipa --release --dart-define=API_BASE_URL=https://YOUR-VERIFIED-SERVER
```

A real IPA requires correct Apple signing/provisioning; an unsigned app or renamed zip is not a substitute. Store release approval and compliance are separate from a successful build.

## Test checklist

Register, sign out and in, view video, change feed tab, follow, like, save, share, comment, search, upload an authorized MP4, inspect own profile/video state, message a mutual follower, report a message, test blocking and logout/token revocation. Test interruption, rotation, low bandwidth, device storage and media permissions on real Android devices. R2 is basic original-file playback; switch to Cloudflare Stream for adaptive HLS once the account is configured and tested. Do not publicly launch without the safety and operational gates in README.

### Android 1.1.1 installer repair

Fresh test builds use `tv.almukhbity.pilot.v111` to prevent conflict with the old pilot's ephemeral debug certificate. This is a separate Android app; existing server accounts and videos are not removed. A permanent production signing identity requires repository Actions secrets `ALMUKHBITY_ANDROID_KEYSTORE_B64`, `ALMUKHBITY_ANDROID_STORE_PASSWORD`, `ALMUKHBITY_ANDROID_KEY_ALIAS`, and `ALMUKHBITY_ANDROID_KEY_PASSWORD`. Never commit the keystore or passwords. Once supplied the production package is `tv.almukhbity.app`. Without those secrets, do not distribute this as an official release or depend on in-place upgrades between independently signed test builds. Every release now requires APK signature, 16 KB ZIP alignment, ABI inspection, and an actual Android 15 emulator install and launch before artifacts are published.

V1.1.1 adds profile photo uploads (384px on the client; bounded 512 KiB validated images and 32 MiB shared avatar storage on D1), three concurrent upload segments, and the original Almukhbity TV brand assets.

### Upgrade safety
Prior v1.2.2+8 pilot package `tv.almukhbity.pilot.v122` was Android Debug test-signed on an ephemeral runner. A new debug signer cannot update it in place. Do not uninstall or clear its data to force installation. Version 1.2.3+9 uses a distinct pilot ID when no persistent owner-owned signing key is configured. Match package, signer fingerprint and higher versionCode before claiming any in-place update. Stable signing key material remains owner-controlled; no new secrets have been generated or replaced.
