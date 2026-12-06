import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import type { App } from "firebase-admin/app";
import { adminCredentialInfo, adminApp } from "./admin";

export type Step = { ok: boolean; step: string; detail?: string };

const errText = (e: unknown) => {
  const err = e as { code?: string; message?: string };
  return `${err?.code ? `[${err.code}] ` : ""}${err?.message ?? String(e)}`.slice(0, 400);
};

/**
 * Notificación de prueba (solo admins de algún grupo): se envía a TODOS los dispositivos de quien la pide
 * y devuelve un diagnóstico paso a paso para saber dónde se corta. Nunca lanza: todo error queda en un paso.
 */
export async function handleTest(idToken: string): Promise<{ status: number; steps: Step[] }> {
  const steps: Step[] = [];
  const done = (status = 200) => ({ status, steps });
  /** Ejecuta un paso; si falla, lo anota con el error real y devuelve null. */
  async function run<T>(step: string, fn: () => Promise<T> | T, okDetail?: (v: T) => string | undefined): Promise<T | null> {
    try {
      const v = await fn();
      steps.push({ ok: true, step, detail: okDetail?.(v) });
      return v;
    } catch (e) {
      console.error(`[push-test] ${step}:`, e);
      steps.push({ ok: false, step, detail: errText(e) });
      return null;
    }
  }

  const env = {
    email: !!process.env.FIREBASE_CLIENT_EMAIL,
    key: !!process.env.FIREBASE_PRIVATE_KEY,
    json: !!process.env.FIREBASE_SERVICE_ACCOUNT,
  };
  if (!env.json && !(env.email && env.key) && !process.env.FIRESTORE_EMULATOR_HOST) {
    steps.push({
      ok: false,
      step: "Variables de entorno",
      detail: `La app no ve ${[!env.email && "FIREBASE_CLIENT_EMAIL", !env.key && "FIREBASE_PRIVATE_KEY"].filter(Boolean).join(" ni ")}. En Netlify revisa que el scope incluya «Functions» y haz un nuevo deploy.`,
    });
    return done();
  }

  const app = await run<App | null>("Credenciales del servidor", () => adminApp(), () => adminCredentialInfo());
  if (!app) return done();
  if (process.env.PUSH_DRY_RUN === "1")
    steps.push({ ok: false, step: "Modo prueba", detail: "PUSH_DRY_RUN=1 está activo en Netlify: los avisos solo se registran, no se envían. Bórrala." });

  const caller = await run("Verificar tu sesión", () => getAuth(app).verifyIdToken(idToken));
  if (!caller) return done();

  const db = getFirestore(app);
  const isAdmin = await run(
    "Leer Firestore con la cuenta de servicio",
    async () => !(await db.collection("groups").where("adminIds", "array-contains", caller.uid).limit(1).get()).empty,
  );
  if (isAdmin === null) return done();
  if (!isAdmin) {
    steps.push({ ok: false, step: "Permiso", detail: "Solo para admins de un grupo." });
    return done(403);
  }

  const tokens = await run(
    "Dispositivos registrados",
    async () => {
      const t = ((await db.doc(`users/${caller.uid}/private/push`).get()).data()?.tokens as string[] | undefined) ?? [];
      if (!t.length) throw new Error("Ningún dispositivo guardado: entra a Perfil en tu celular y toca «Activar».");
      return t;
    },
    (t) => `${t.length} dispositivo(s) con notificaciones activadas`,
  );
  if (!tokens || process.env.PUSH_DRY_RUN === "1") return done();

  const res = await run("Enviar con Firebase Cloud Messaging", () =>
    getMessaging(app).sendEachForMulticast({
      tokens,
      data: { title: "🔔 Prueba de Pichangas PUCP", body: "Si ves esto, las notificaciones funcionan. ⚽", url: "/perfil", tag: "test" },
      webpush: { headers: { Urgency: "high", TTL: "600" } },
    }),
  );
  const dead: string[] = [];
  res?.responses.forEach((r, i) => {
    const code = r.error?.code ?? "";
    const gone = code.includes("registration-token-not-registered") || code.includes("invalid-registration-token");
    if (gone) dead.push(tokens[i]!);
    steps.push({
      ok: r.success,
      step: `Dispositivo ${i + 1}`,
      detail: r.success ? "Entregado a Firebase ✓" : gone ? "Dispositivo viejo o desinstalado: lo borré de tu lista ✓" : errText(r.error),
    });
  });
  // Igual que en los avisos reales: los tokens muertos se borran para no volver a intentarlos
  if (dead.length) await db.doc(`users/${caller.uid}/private/push`).update({ tokens: FieldValue.arrayRemove(...dead) }).catch(() => {});
  return done();
}
