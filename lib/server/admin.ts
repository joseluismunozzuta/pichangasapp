// Firebase Admin (solo servidor: ruta /api/notify y función programada de Netlify).
import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { firebaseConfig } from "../firebase-config";

/**
 * Credenciales: variables de entorno en Netlify (Site configuration → Environment variables):
 *   FIREBASE_CLIENT_EMAIL y FIREBASE_PRIVATE_KEY  (de la llave JSON de la cuenta de servicio)
 *   o FIREBASE_SERVICE_ACCOUNT con el JSON completo.
 * Sin credenciales las notificaciones simplemente no se envían.
 */
export function adminApp(): App | null {
  if (getApps().length) return getApps()[0]!;
  const projectId = firebaseConfig.projectId;
  const json = process.env.FIREBASE_SERVICE_ACCOUNT;
  const email = process.env.FIREBASE_CLIENT_EMAIL;
  const key = process.env.FIREBASE_PRIVATE_KEY;
  if (json) return initializeApp({ credential: cert(JSON.parse(json)), projectId });
  if (email && key) {
    return initializeApp({ credential: cert({ projectId, clientEmail: email, privateKey: key.replace(/\\n/g, "\n") }), projectId });
  }
  if (process.env.FIRESTORE_EMULATOR_HOST) return initializeApp({ projectId }); // pruebas locales
  return null;
}
