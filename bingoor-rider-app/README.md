# Bingoor Rider - Delivery Partner App (React Native CLI, Android)

Real React Native project (no Expo, React Navigation native stack). Screens: **Login**,
**Forgot password** and the rider home with **Orders** (new / active / history, OTP
delivery, in-app route map), **Earnings**, **Wallet** and **Profile**.
Talks to the `bingoor-backend` API (`/rider/*`).

## One-time setup (Windows)

1. **Node.js 22 or newer**, **JDK 17**, **Android Studio** (with Android SDK + an emulator).
2. Environment variables:
   - `ANDROID_HOME` = `C:\Users\<you>\AppData\Local\Android\Sdk`
   - add `%ANDROID_HOME%\platform-tools` to `Path`
3. Keep the project path short. If the Android build fails with "path too long", move this
   folder to something like `C:\bingoor-mobile`.

## Run

```bash
npm install
npm start            # Metro bundler (keep this terminal open)
npm run android      # second terminal: builds and installs the app on the emulator/phone
```

Or open the `android` folder in Android Studio (**File -> Open -> bingoor-mobile\android**),
wait for Gradle sync, pick a device at the top and press Run.

Backend first: in `bingoor-backend` run `npm run seed` then `npm run dev`.
Demo login: `9876543210` / `Customer@123`.

## Backend URL

Edit `src/config.ts`:

| Where you run | What to do |
|---|---|
| Android emulator | nothing (uses `http://10.0.2.2:5000/api/v1`) |
| Phone on USB | run `adb reverse tcp:5000 tcp:5000`, set `API_URL_OVERRIDE = 'http://localhost:5000/api/v1'` |
| Phone on Wi-Fi | set `API_URL_OVERRIDE = 'http://<PC-IP>:5000/api/v1'` and allow port 5000 in Windows Firewall |

Debug builds allow plain `http://`. A release build needs an `https://` API.

## Build an APK

```bash
cd android
gradlew assembleRelease      # -> android\app\build\outputs\apk\release\app-release.apk
```

Release signing uses the key from the CI secrets or `~/.gradle/gradle.properties`;
without it the APK is signed with the debug key. See `deploy/ANDROID-SIGNING.md`.

### Phone APK and script-loading errors

From the bingoor-mobile folder on Windows, run:

```bash
npm run android:apk
```

Install android/app/build/outputs/apk/release/app-release.apk on the phone.
Release builds include index.android.bundle and work without Metro. Without the
release key (see `deploy/ANDROID-SIGNING.md`) the APK is signed with the debug key
and must not be given to riders.

Maps are the hosted Google map (`bingoor.com/mobile-map.html` in a WebView) using
the key saved in Admin > Login & Payments, so the APK needs no Maps API key.

Debug builds require Metro. For a USB-connected phone with USB debugging enabled:

```bash
npm start -- --reset-cache  # first terminal; leave running
npm run android:usb        # second terminal; forwards 8081 and installs the app
```

Check adb devices and authorize the phone if it is missing. After reconnecting
USB, run adb reverse tcp:8081 tcp:8081 again and reload the app.

### Windows native build paths

The Android app sets CMAKE_OBJECT_PATH_MAX=250 and uses the project-root .cxx
directory for native staging. This makes CMake hash long generated object paths
so Ninja does not fail with "Filename longer than 260 characters". Changing these
settings generates a fresh native build directory automatically.

## Structure

```
App.tsx
src/
  config.ts        API URL
  api/             axios client (auto token refresh), auth + rider calls
  storage/         tokens in Android Keystore (react-native-keychain)
  context/         AuthContext (keeps the saved login when offline)
  lib/             new-order bell, usePolling (foreground-only polling)
  navigation/      Auth stack (Login, Forgot password) / App stack (RiderHome)
  components/      Button, TextField, AuthLayout, DeliveryMap, BarChart, ErrorBoundary
  screens/         RiderHome, Orders, Earnings, Wallet, Profile, Login, ForgotPassword
android/           native Android project (open this in Android Studio)
__tests__/         unit tests (npm test)
```

iOS folder is not included.
