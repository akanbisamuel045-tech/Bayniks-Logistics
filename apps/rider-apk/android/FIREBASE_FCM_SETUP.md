# Firebase Cloud Messaging (FCM) Setup for Bayniks Rider APK

`apps/rider-apk/android/app/build.gradle` automatically enables the `com.google.gms.google-services` Gradle plugin (`com.google.gms:google-services:4.4.4`) whenever `apps/rider-apk/android/app/google-services.json` is present. Push delivery in native JS is handled by `registerDispatchPushNotifications()` inside `src/services/nativeDevice.service.ts` (`@capacitor/push-notifications`, high-priority channel `bayniks_dispatch_alerts`).

## 1. Provisioning Firebase (`google-services.json`)
1. Open the Firebase Console and add an Android app with package name **`com.bayniks.rider`**.
2. Add your debug and release keystore SHA-256 signing fingerprints.
3. Download **`google-services.json`** and copy it to:
   - `apps/rider-apk/android/app/google-services.json` (git-ignored; see `google-services.example.json` for schema).
4. Set release signing environment variables before building a release bundle/APK:
   - `BAYNIKS_KEYSTORE_PATH`
   - `BAYNIKS_KEYSTORE_PASSWORD`
   - `BAYNIKS_KEY_ALIAS`
   - `BAYNIKS_KEY_PASSWORD`

## 2. Backend & Build Verification
- Configure Firebase Admin credentials (`FIREBASE_SERVICE_ACCOUNT_JSON` / FCM server key) in `apps/api/.env` so `PATCH /api/v1/riders/fcm-token` dispatches live background job offers.
- Run `npm run cap:sync --workspace=rider-apk` followed by `./gradlew assembleDebug` (or `assembleRelease`) inside `apps/rider-apk/android`.

