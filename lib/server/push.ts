import { getFirestore, FieldValue, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import type { App } from "firebase-admin/app";

export type Push = { title: string; body: string; url: string; tag?: string };

/** Envía una notificación a todos los dispositivos de esos usuarios. Devuelve cuántas se entregaron. */
export async function sendToUsers(app: App, uids: string[], push: Push): Promise<number> {
  const unique = [...new Set(uids)];
  if (!unique.length) return 0;
  const db = getFirestore(app);
  const refs = unique.map((u) => db.doc(`users/${u}/private/push`));
  const snaps = await db.getAll(...refs);
  const owners: { uid: string; token: string }[] = [];
  snaps.forEach((s, i) => {
    for (const t of (s.data()?.tokens as string[] | undefined) ?? []) owners.push({ uid: unique[i]!, token: t });
  });

  if (process.env.PUSH_DRY_RUN === "1") {
    console.log("[push]", JSON.stringify({ to: unique, devices: owners.length, ...push }));
    return owners.length;
  }
  if (!owners.length) return 0;

  let sent = 0;
  for (let i = 0; i < owners.length; i += 500) {
    const batch = owners.slice(i, i + 500);
    const res = await getMessaging(app).sendEachForMulticast({
      tokens: batch.map((o) => o.token),
      // Solo "data": el service worker (public/sw.js) arma la notificación
      data: { title: push.title, body: push.body, url: push.url, tag: push.tag ?? "" },
      webpush: { headers: { Urgency: "high", TTL: String(6 * 3600) } },
    });
    sent += res.successCount;
    // Borrar tokens de dispositivos que ya no existen
    await Promise.all(
      res.responses.map((r, j) => {
        const code = r.error?.code ?? "";
        if (code.includes("registration-token-not-registered") || code.includes("invalid-registration-token")) {
          return db.doc(`users/${batch[j]!.uid}/private/push`).update({ tokens: FieldValue.arrayRemove(batch[j]!.token) });
        }
        return null;
      }),
    );
  }
  return sent;
}

/** Marca un aviso como enviado (en matches/{id}.notified) solo si no lo estaba. Evita duplicados. */
export async function claim(db: Firestore, matchId: string, key: string): Promise<boolean> {
  const ref = db.doc(`matches/${matchId}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.get(`notified.${key}`)) return false;
    tx.update(ref, { [`notified.${key}`]: Date.now() });
    return true;
  });
}
