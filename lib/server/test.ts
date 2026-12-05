import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { adminCredentialInfo, adminApp } from "./admin";

/**
 * Notificación de prueba (solo admins de algún grupo): se envía a TODOS los dispositivos de quien la pide
 * y devuelve un diagnóstico paso a paso para saber dónde se corta.
 */
export async function handleTest(idToken: string) {
  const steps: { ok: boolean; step: string; detail?: string }[] = [];
  const cred = adminCredentialInfo();
  let app;
  try {
    app = adminApp();
  } catch (e) {
    steps.push({ ok: false, step: "Credenciales del servidor", detail: `No se pudieron leer: ${(e as Error).message}` });
    return { status: 200, steps };
  }
  if (!app) {
    steps.push({ ok: false, step: "Credenciales del servidor", detail: "Netlify no le pasa FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY a la app. Revisa que estén en el scope «Functions» y vuelve a desplegar." });
    return { status: 200, steps };
  }
  steps.push({ ok: true, step: "Credenciales del servidor", detail: cred });
  if (process.env.PUSH_DRY_RUN === "1") steps.push({ ok: false, step: "Modo prueba", detail: "PUSH_DRY_RUN=1 está activo en Netlify: los avisos solo se registran, no se envían. Bórrala." });

  const caller = await getAuth(app)
    .verifyIdToken(idToken)
    .catch((e: Error) => {
      steps.push({ ok: false, step: "Verificar tu sesión", detail: e.message });
      return null;
    });
  if (!caller) return { status: 200, steps };
  steps.push({ ok: true, step: "Verificar tu sesión" });

  const db = getFirestore(app);
  try {
    const admin = await db.collection("groups").where("adminIds", "array-contains", caller.uid).limit(1).get();
    if (admin.empty) return { status: 403, steps: [...steps, { ok: false, step: "Permiso", detail: "Solo para admins de un grupo." }] };
  } catch (e) {
    steps.push({ ok: false, step: "Leer Firestore", detail: (e as Error).message });
    return { status: 200, steps };
  }

  const tokens = ((await db.doc(`users/${caller.uid}/private/push`).get()).data()?.tokens as string[] | undefined) ?? [];
  steps.push({
    ok: tokens.length > 0,
    step: "Dispositivos registrados",
    detail: tokens.length ? `${tokens.length} dispositivo(s) con notificaciones activadas` : "Ningún dispositivo guardado: entra a Perfil en tu celular y toca «Activar»",
  });
  if (!tokens.length || process.env.PUSH_DRY_RUN === "1") return { status: 200, steps };

  try {
    const res = await getMessaging(app).sendEachForMulticast({
      tokens,
      data: { title: "🔔 Prueba de Pichangas PUCP", body: "Si ves esto, las notificaciones funcionan. ⚽", url: "/perfil", tag: "test" },
      webpush: { headers: { Urgency: "high", TTL: "600" } },
    });
    res.responses.forEach((r, i) =>
      steps.push({
        ok: r.success,
        step: `Envío al dispositivo ${i + 1}`,
        detail: r.success ? "Entregado a Firebase" : `${r.error?.code ?? ""} ${r.error?.message ?? ""}`.trim(),
      }),
    );
  } catch (e) {
    steps.push({ ok: false, step: "Enviar con Firebase Cloud Messaging", detail: (e as Error).message });
  }
  return { status: 200, steps };
}
