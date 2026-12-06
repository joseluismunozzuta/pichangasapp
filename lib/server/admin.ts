// Firebase Admin (solo servidor: ruta /api/notify y función programada de Netlify).
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { initializeFirestore } from "firebase-admin/firestore";
import { firebaseConfig } from "../firebase-config";

/**
 * Credenciales: variables de entorno en Netlify (Site configuration → Environment variables):
 *   FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY  (de la llave JSON de la cuenta de servicio)
 *   o FIREBASE_SERVICE_ACCOUNT con el JSON completo.
 * Sin credenciales las notificaciones simplemente no se envían.
 */
/** Limpia la llave privada tal como suele quedar al pegarla en Netlify (comillas, \\n literales, \r). */
function cleanKey(k: string) {
  let key = k.trim();
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) key = key.slice(1, -1);
  return key.replace(/\\n/g, "\n").replace(/\r/g, "");
}

export function adminApp(): App | null {
  if (getApps().length) return getApps()[0]!;
  const projectId = firebaseConfig.projectId;
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  const email = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const key = process.env.FIREBASE_PRIVATE_KEY;
  let app: App;
  if (json) app = initializeApp({ credential: cert(JSON.parse(json)), projectId });
  else if (email && key) app = initializeApp({ credential: cert({ projectId, clientEmail: email, privateKey: cleanKey(key) }), projectId });
  else if (process.env.FIRESTORE_EMULATOR_HOST) app = initializeApp({ projectId }); // pruebas locales
  else return null;
  // En funciones serverless, REST arranca mucho más rápido que gRPC (evita timeouts en frío)
  if (!process.env.FIRESTORE_EMULATOR_HOST) initializeFirestore(app, { preferRest: true });
  return app;
}
