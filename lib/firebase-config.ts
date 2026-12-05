// Configuración web de Firebase (es pública por diseño; la seguridad la dan las reglas de Firestore).
export const firebaseConfig = {
  apiKey: "AIzaSyDYryTw5MVpBrUFlOj3D6pyrCdibxLjqjI",
  authDomain: "pichangas-27f3c.firebaseapp.com",
  projectId: "pichangas-27f3c",
  storageBucket: "pichangas-27f3c.firebasestorage.app",
  messagingSenderId: "133536675110",
  appId: "1:133536675110:web:2aacbeb4f622897e2dfde7",
  measurementId: "G-DBQBKQ4KYL",
};

// Clave pública de Web Push (Firebase Console → Configuración del proyecto → Cloud Messaging →
// Certificados push web → Generar par de claves). Es pública: se puede dejar en el código.
export const VAPID_KEY = "BAJHGy80LjNpAPCUiPGfeeOODIWiziXnoF6qW3zulGAnSmtWeKn7HEBw37ZlzhLutD_p-RFxUzUiMdUo0xrJV6A";
