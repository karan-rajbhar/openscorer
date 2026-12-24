/**
 * The app's settings, under the names the site's code reads them by
 * (`~/env.js`). Expo puts `EXPO_PUBLIC_*` into the app when it is built;
 * without any, a development build talks to the sample data on the
 * developer's computer. A build for the stores never does unless told to.
 */
const FOR_REAL = process.env.NODE_ENV === "production";

/** Sample data, or OpenScorer itself: a release build, or one told to. */
const USE_EMULATOR =
  process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR ??
  (FOR_REAL ? "false" : "true");

/**
 * OpenScorer's own Firebase project, the one `apphosting.yaml` names for the
 * site. Public by design: every phone receives these.
 */
const LIVE =
  USE_EMULATOR === "true"
    ? null
    : {
        apiKey: "AIzaSyDVt0kQPhHY_ZAnqgOGhs6UwiVT66L4HMg",
        authDomain: "openscorer.in",
        projectId: "openscorer",
        storageBucket: "openscorer.firebasestorage.app",
        messagingSenderId: "974951388185",
        appId: "1:974951388185:web:fc69392d3bcc2ba5c64688",
        googleWebClientId:
          "974951388185-vflv3cssv4em1hfqitcsphkjc4rgs3a9.apps.googleusercontent.com",
        // `app.json` has the same id, turned round, as the way back from Google.
        googleIosClientId:
          "974951388185-sc5tifr4s1c0mk1tbd9ilv662ai1ps12.apps.googleusercontent.com",
      };

const port = (value: string | undefined) =>
  value ? Number(value) : undefined;

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  NEXT_PUBLIC_FIREBASE_API_KEY:
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? LIVE?.apiKey ?? "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? LIVE?.authDomain,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID:
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ??
    LIVE?.projectId ??
    "demo-openscorer",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET ?? LIVE?.storageBucket,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ??
    LIVE?.messagingSenderId,
  NEXT_PUBLIC_FIREBASE_APP_ID:
    process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? LIVE?.appId,
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: undefined,
  NEXT_PUBLIC_FIREBASE_USE_EMULATOR: USE_EMULATOR,
  NEXT_PUBLIC_FIREBASE_EMULATOR_HOST:
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST,
  // `firebase.json`'s ports, or a private copy's.
  NEXT_PUBLIC_FIREBASE_EMULATOR_AUTH_PORT: port(
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_AUTH_PORT,
  ),
  NEXT_PUBLIC_FIREBASE_EMULATOR_FIRESTORE_PORT: port(
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_FIRESTORE_PORT,
  ),
  NEXT_PUBLIC_FIREBASE_EMULATOR_STORAGE_PORT: port(
    process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_STORAGE_PORT,
  ),
};

/** Where the site is: its server does all the writing. */
export const SITE_URL = (
  process.env.EXPO_PUBLIC_SITE_URL ??
  (LIVE ? "https://openscorer.in" : "http://127.0.0.1:3005")
).replace(/\/+$/, "");

/** Google's ids for this app; none (sample data): no Google sign-in. */
export const GOOGLE = {
  webClientId:
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? LIVE?.googleWebClientId,
  iosClientId:
    process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? LIVE?.googleIosClientId,
};

/**
 * The build for Google Play. The store brings its updates, and does not take
 * an app that offers another one from somewhere else.
 */
export const FROM_PLAY = process.env.EXPO_PUBLIC_STORE === "play";

/** Made-up data on the developer's computer: anyone may sign in as anyone. */
export const SAMPLE_DATA = USE_EMULATOR === "true";
