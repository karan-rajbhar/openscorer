import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApps, initializeApp } from "firebase/app";
import * as firebaseAuth from "firebase/auth";
import { connectAuthEmulator, initializeAuth, type Persistence } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import {
  EMULATOR_PORTS,
  firebaseEmulatorHost,
  firebaseWebConfig,
  useFirebaseEmulators as withEmulators,
} from "~/lib/firebase/config";

/** In the phone build of `firebase/auth`, not in the types everyone gets. */
const { getReactNativePersistence } = firebaseAuth as unknown as {
  getReactNativePersistence(storage: unknown): Persistence;
};

/**
 * Starts Firebase the way a phone needs it, once: signed in until signing
 * out. On import, and imported before the site's client, which would start
 * it without a memory of who is signed in; its `getFirebaseApp()` then
 * finds it started.
 */
function startFirebase(): void {
  if (getApps().length) return;
  const app = initializeApp(firebaseWebConfig);
  const auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage),
  });
  if (!withEmulators) return;
  const host = firebaseEmulatorHost;
  connectAuthEmulator(auth, `http://${host}:${EMULATOR_PORTS.auth}`, {
    disableWarnings: true,
  });
  connectFirestoreEmulator(getFirestore(app), host, EMULATOR_PORTS.firestore);
  connectStorageEmulator(getStorage(app), host, EMULATOR_PORTS.storage);
}

startFirebase();
