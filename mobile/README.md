# Kanban for Android

The Android app wraps the web app from the parent folder with [Capacitor](https://capacitorjs.com/). On first launch you choose where tasks are kept, and you can change it later by tapping the sync status at the top:

- **This phone only**: no server needed. Use "Back up tasks" in the ⋮ menu to share a backup file.
- **Connect to a server**: syncs with `serve.py`. The app works offline and merges changes when it can reach the server again. Tasks already on the phone are added to the server.

The app doesn't contact the server while you aren't using it. It syncs when you open it or return to it, after each edit, when the phone gets back online, and when you tap "Sync now" behind the sync status. If the server can't be reached, it retries only while there are unsent edits and the app has the focus: after 15 seconds at first, then less often, up to every 5 minutes. Retrying pauses when you switch to another app, turn the screen off or pull down the notification shade, and continues right away when you come back.

## Morning summary

Each morning at 9:00, a notification lists the tasks that are due that day and the overdue ones. Tap "Morning summary" in the ⋮ menu to change the time or turn it off. Days with nothing due have no notification.

The app plans the notifications for the next 30 days whenever tasks change on the phone, so they also appear without a connection. A change made on another device is included once the app has synced it, which happens only while you use the app. A database counts once you have opened it on the phone.

The app uses the `USE_EXACT_ALARM` permission to be on time. Google Play allows it only for alarm and calendar apps, so replace it before publishing there.

## Server access

The server has no login and uses plain HTTP, so reach it only over your own network or a VPN.

## Install

Copy the APK to your phone and open it. Android asks you to allow installs from the app you opened it with. A later APK installs over the old one and keeps your tasks, as long as it has the same signing key and a higher `versionCode`. Uninstalling deletes tasks that are only on the phone.

## Build

You need Node.js 24, Java 21 and the Android SDK (platform 37), with `ANDROID_HOME` set.

```bash
cd mobile
npm install
npm run apk
```

The APK is written to `android/app/build/outputs/apk/release/`. Signing needs `android/keystore.properties`, which is not in Git:

```properties
storeFile=/path/to/kanban-release.keystore
storePassword=...
keyAlias=kanban
keyPassword=...
```

Without that file, use `npm run apk:debug` for a test build. For each new version, raise `versionCode` and `versionName` in `android/app/build.gradle`.

## Layout

- `src/`: code only the app has: Android connection (`platform.js`), the storage dialog (`settings.js`), the morning summary (`summary.js` for its text, `reminders.js` for the notifications), the ⋮ menu (`header.js`) and phone styles (`mobile.css`)
- `test-summary.js`: tests the summary's text and dates. Run it with `node test-summary.js`
- `build-web.js`: copies the web app and `src/` into `www/`
- `android/`: the Android project
