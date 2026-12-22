/**
 * The app's settings, under the names the site's code reads them by
 * (`~/env.js`). Expo puts `EXPO_PUBLIC_*` into the app when it is built;
 * without any, a development build talks to the sample data on the
 * developer's computer. A build for the stores never does unless told to.
 */
const FOR_REAL = process.env.NODE_ENV === "production";

const port = (value: string | undefined) =>
  value ? Number(value) : undefined;

export const env = {
  NODE_ENV: process.env.NODE_ENV ?? "development",
  NEXT_PUBLIC_FIREBASE_API_KEY:
    process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? "demo-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN:
    process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  NEXT_PUBLIC_FIREBASE_PROJECT_ID:
    process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? "demo-openscorer",
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET:
    process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID:
    process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  NEXT_PUBLIC_FIREBASE_APP_ID: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
  NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY: undefined,
  NEXT_PUBLIC_FIREBASE_USE_EMULATOR:
    process.env.EXPO_PUBLIC_FIREBASE_USE_EMULATOR ??
    (FOR_REAL ? "false" : "true"),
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
  (FOR_REAL ? "https://openscorer.in" : "http://127.0.0.1:3005")
).replace(/\/+$/, "");

/** Google's keys for this app (Firebase console); none: no Google sign-in. */
export const GOOGLE = {
  webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
};

/** Made-up data on the developer's computer: anyone may sign in as anyone. */
export const SAMPLE_DATA = env.NEXT_PUBLIC_FIREBASE_USE_EMULATOR === "true";
