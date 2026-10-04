# Weather Window Planner

Final CS430 application by Jordan Jones, developed from the Week 5 design.

## Features

- Home, Saved Plans, Plan Details, and Add or Edit Plan views.
- Cloud Firestore stores five initial plans and all subsequent edits.
- Firebase anonymous authentication gives each browser or app installation its own private plan space. Firestore rules require a matching user ID and validate every plan.
- Live Open-Meteo hourly forecasts matched to each plan's coordinates and time.
- Text and color recommendations based on personal rain and temperature limits.
- Cordova Device and Geolocation plugins, with location requested only after a user action.
- Pending sync and offline cache messages, input validation, and optional import of earlier local records.

Plans are stored under `users/{uid}/plans/{planId}`. Initial setup writes five sample records in one batch, then reads the collection from the server. The sample dates fall within the upcoming five days. The app never substitutes local sample records for a failed database read.

## Firebase project setup

The final app is connected to the `weather-window-planner` Firebase project on the no-cost Spark plan. Its Cloud Firestore Standard database is in `nam5` (United States), anonymous sign-in is enabled, and the supplied rules are published. You can run the app with the included configuration. The setup instructions below are for creating a separate project.

The Firebase web configuration belongs in `src/environments/firebase-config.ts`. Its project identifiers are included in the application bundle; authorization is enforced by the rules rather than by hiding the web configuration. Never add administrator keys or account tokens to this repository.

Enable anonymous sign-in in Firebase Authentication. Create a Cloud Firestore Standard database in production mode, then deploy the supplied `firestore.rules`. The app requires that setup before its first successful connection. Run `npx firebase-tools deploy --only firestore:rules --project YOUR_PROJECT_ID` from an authorized developer account, or publish the same rules in the Firebase console.

First use requires an internet connection. Once signed in, keep the browser or app data to retain access to its anonymous identity. A different installation starts its own space; this version does not provide account recovery or cross-device sign-in. Cloud Firestore caches active plans, and queued changes synchronize when a connection returns. Cached and pending records are labeled separately from a confirmed server read.

## Cordova browser preview

Use Node.js 22 or 24 LTS and npm from this directory:

```text
npm ci
npx cordova platform add browser@7.0.0
npm run prepare:browser
npm run preview:cordova
```

Skip the platform-add command if the browser platform already exists. Open http://127.0.0.1:8106 in Chrome. The server listens on this computer only. A plain `npm start` preview does not include the Cordova runtime.

## Android build

Install JDK 17 or 21, Android SDK platform 36, Build Tools 36.0.0, Android Platform Tools, and Gradle 8.14.2. Set `JAVA_HOME` and `ANDROID_HOME`, and put Gradle on PATH.

```text
npm ci
npx cordova platform add android@15.1.0
npm run prepare:android
```

The installable development APK is generated at `platforms/android/app/build/outputs/apk/debug/app-debug.apk`. It uses the standard Cordova debug signing configuration. It is intended for course demonstration and device testing; store distribution requires release signing.

## Tests

```text
npm test -- --watch=false --browsers=ChromeHeadless
npm run test:node
npm run build
```

Chrome must be installed for the browser tests. Set CHROME_BIN if Karma cannot find it. Tests use a fake database interface and do not claim live database access. Live Firebase reads, updates, reloading, and access rules must also be checked against the configured project.

The final version passed 23 Jasmine browser tests and 12 Node tests. Live verification retrieved five Firebase documents, persisted an edited rain limit and completion status after reload, synchronized an offline edit, and rejected invalid coordinates, extra fields, and another user path. The Android development APK was built and run on an Android 15 emulator.

An optional live check is available with `node tests/firebase-live.cjs`. It creates five public sample records under a new anonymous test identity and verifies server reads, updates, and rule rejections. Run it only when you intend to create that test data in the configured project.

## Weather and privacy

The initial coordinates are public sample coordinates for Lincoln, Nebraska. Location names are labels, not a geocoding search. The app never requests location automatically. Home location coordinates are sent to Open-Meteo for a forecast; selecting Save Plan also stores the plan coordinates in the user's Firebase space. Dates and times use the device's local time zone, temperatures are Fahrenheit, and wind is miles per hour.

Open-Meteo provides the next seven forecast days. Missing or invalid forecast data produces Unavailable. Reconsider means rain exceeds the user's limit or temperature falls below it; Use Caution means the forecast is within 10 rain percentage points or 5°F of a limit. Wind is shown for context. This comparison does not assess severe weather.

## Repository

https://github.com/jordanjones275/jj_app

## Documentation

- Firebase Cloud Firestore: https://firebase.google.com/docs/firestore/quickstart
- Firebase anonymous authentication: https://firebase.google.com/docs/auth/web/anonymous-auth
- Firebase security rules: https://firebase.google.com/docs/firestore/security/get-started
- Firebase offline cache: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- Apache Cordova Device plugin: https://cordova.apache.org/docs/en/latest/reference/cordova-plugin-device/
- Apache Cordova Geolocation plugin: https://cordova.apache.org/docs/en/latest/reference/cordova-plugin-geolocation/
- Open-Meteo Weather Forecast API: https://open-meteo.com/en/docs

The source archive excludes node_modules, generated www output, platforms, plugins, and Angular cache. npm and Cordova recreate these folders.
