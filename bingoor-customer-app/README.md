# Bingoor - Customer App (React Native CLI, Android)

Real React Native project (no Expo, React Navigation native stack + custom tabs). Full
shopping flow: home sections, browse/search, product and shop pages, cart, checkout
(COD / online), orders with live tracking, addresses, wishlist, coins, support, profile.
Talks to the `bingoor-backend` API.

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
gradlew assembleDebug        # -> android\app\build\outputs\apk\debug\app-debug.apk
```

Release builds are signed with the key from the CI secrets or
`~/.gradle/gradle.properties`; see `deploy/ANDROID-SIGNING.md`.

## Structure

```
App.tsx
src/
  config.ts        API URL
  api/             axios client (auto token refresh), auth, catalog, cart, orders, user, support
  storage/         tokens in Android Keystore (react-native-keychain)
  context/         Auth (keeps the saved login when offline), Cart, Wishlist
  store/           Redux Toolkit (catalogue cache, delivery point, language)
  navigation/      Auth flow / App flow with MainTabs (React Navigation)
  components/ ui/  shared components and design-system pieces
  screens/         Home, Browse, Search, ProductDetail, Cart, Checkout, Orders, ...
android/           native Android project (open this in Android Studio)
__tests__/         unit tests (npm test)
```

iOS folder is not included.
