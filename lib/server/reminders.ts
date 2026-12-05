import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { adminApp } from "./admin";
import { claim, sendToUsers } from "./push";
import { hour, uidsWith, url, yapeLine, type ServerMatch } from "./match";

const H = 3600 * 1000;

/**
 * Recordatorios programados (corre cada 10 minutos en Netlify):
 * - 24 h antes: a los confirmados, y a los que no respondieron si aún faltan jugadores
 * - 6 h y 2 h antes: a los confirmados
 * - 2 h después de que termina (dura 90 min): a los que jugaron, para votar al MVP;
 *   12 h más tarde, otra vez a los que aún no votaron
 */
export async function runReminders(now = Date.now()) {
  const app = adminApp();
  if (!app) return { skipped: "push no configurado" };
  const db = getFirestore(app);
  const log: string[] = [];

  // Próximas (hasta 24 h)
  const upcoming = await db
    .collection("matches")
    .where("startsAt", ">", Timestamp.fromMillis(now))
    .where("startsAt", "<=", Timestamp.fromMillis(now + 24 * H))
    .get();
  for (const d of upcoming.docs) {
    const m = { id: d.id, ...d.data() } as ServerMatch;
    const left = m.startsAt.toMillis() - now;
    const confirmed = uidsWith(m, "in");
    const cap = m.format * 2;
    const key = left > 6 * H ? "r24" : left > 2 * H ? "r6" : "r2";
    if (!(await claim(db, m.id, key))) continue;

    if (key === "r24") {
      await sendToUsers(app, confirmed, {
        title: "⏰ Mañana hay pichanga",
        body: `${m.title} · ${hour(m)} en ${m.location}. Van ${confirmed.length}/${cap}.`,
        url: url(m),
        tag: `r-${m.id}`,
      });
      if (confirmed.length < cap) {
        const group = (await db.doc(`groups/${m.groupId}`).get()).data() as { memberIds: string[] } | undefined;
        const answered = new Set(Object.keys(m.players ?? {}));
        const silent = (group?.memberIds ?? []).filter((u) => !answered.has(u));
        await sendToUsers(app, silent, {
          title: `Faltan ${cap - confirmed.length} para mañana, ¿vas?`,
          body: `${m.title} · ${hour(m)} en ${m.location}. Confirma con un toque.`,
          url: url(m),
          tag: `r-${m.id}`,
        });
      }
    } else if (key === "r6") {
      await sendToUsers(app, confirmed, {
        title: "⚽ Hoy juegas",
        body: `${m.title} a las ${hour(m)} en ${m.location}. Si no puedes, bájate ya para que entre alguien de la lista de espera.`,
        url: url(m),
        tag: `r-${m.id}`,
      });
    } else {
      const unpaid = confirmed.filter((u) => !m.players[u]?.paid);
      const paidUids = new Set(confirmed.filter((u) => m.players[u]?.paid));
      await sendToUsers(app, unpaid, {
        title: "⏱️ En 2 horas es la pichanga",
        body: `${hour(m)} en ${m.location}. ${yapeLine(m) || "Llega 10 minutos antes."}`,
        url: url(m),
        tag: `r-${m.id}`,
      });
      await sendToUsers(app, [...paidUids], {
        title: "⏱️ En 2 horas es la pichanga",
        body: `${hour(m)} en ${m.location}. Llega 10 minutos antes.`,
        url: url(m),
        tag: `r-${m.id}`,
      });
    }
    log.push(`${key}:${m.id}`);
  }

  // Terminadas hace 2 a 24 h → votar MVP
  const END = 1.5 * H;
  const past = await db
    .collection("matches")
    .where("startsAt", ">=", Timestamp.fromMillis(now - END - 24 * H))
    .where("startsAt", "<=", Timestamp.fromMillis(now - END - 2 * H))
    .get();
  for (const d of past.docs) {
    const m = { id: d.id, ...d.data() } as ServerMatch;
    const played = uidsWith(m, "in");
    if (played.length < 2) continue;
    const since = now - m.startsAt.toMillis() - END; // desde que terminó
    const key = since >= 14 * H ? "mvp2" : "mvp1";
    if (key === "mvp2" && !m.notified?.mvp1) continue; // el segundo aviso solo si hubo un primero
    if (!(await claim(db, m.id, key))) continue;
    const pending = played.filter((u) => !m.votes?.[u]);
    await sendToUsers(app, pending, {
      title: key === "mvp1" ? "🏆 ¿Quién fue el MVP?" : "🏆 Aún no votas por el MVP",
      body: `${m.title}: elige a la figura del partido. Toma 5 segundos.`,
      url: url(m),
      tag: `mvp-${m.id}`,
    });
    log.push(`${key}:${m.id}`);
  }
  return { sent: log };
}
