"use client";

import { getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { firebaseConfig } from "./firebase-config";

export const app = getApps()[0] ?? initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Para pruebas locales con `firebase emulators:start` (NEXT_PUBLIC_USE_EMULATORS=1)
declare global {
  // eslint-disable-next-line no-var
  var __emulatorsConnected: boolean | undefined;
}
if (process.env.NEXT_PUBLIC_USE_EMULATORS === "1" && !globalThis.__emulatorsConnected) {
  globalThis.__emulatorsConnected = true;
  connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
  connectFirestoreEmulator(db, "127.0.0.1", 8080);
  connectStorageEmulator(storage, "127.0.0.1", 9199);
}
