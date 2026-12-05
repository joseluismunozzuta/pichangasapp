import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { adminApp } from "./admin";
import { claim, sendToUsers } from "./push";
import { uidsWith, url, when, yapeLine, type ServerMatch } from "./match";

export type EventType = "created" | "paid" | "joined";

/**
 * Avisos que dispara una acción en la app. El servidor revisa que lo que se anuncia de verdad pasó
 * (y que quien lo pide puede anunciarlo) antes de enviar, y nunca envía el mismo aviso dos veces.
 */
export async function handleEvent(idToken: string, type: EventType, matchId: string) {
  const app = adminApp();
  if (!app) return { status: 503, sent: 0, reason: "push no configurado" };
  const caller = await getAuth(app).verifyIdToken(idToken).catch(() => null);
  if (!caller) return { status: 401, sent: 0, reason: "token inválido" };
  const db = getFirestore(app);

  const snap = await db.doc(`matches/${matchId}`).get();
  if (!snap.exists) return { status: 404, sent: 0, reason: "no existe" };
  const m = { id: snap.id, ...snap.data() } as ServerMatch;
  const group = (await db.doc(`groups/${m.groupId}`).get()).data() as { memberIds: string[]; adminIds: string[]; name: string } | undefined;
  if (!group?.memberIds?.includes(caller.uid)) return { status: 403, sent: 0, reason: "no es miembro" };
  const isManager = m.createdBy === caller.uid || group.adminIds?.includes(caller.uid);
  const others = (uids: string[]) => uids.filter((u) => u !== caller.uid);
  const cap = m.format * 2;
  const confirmed = uidsWith(m, "in");

  if (type === "created") {
    if (m.createdBy !== caller.uid) return { status: 403, sent: 0, reason: "no la creó" };
    if (!(await claim(db, m.id, "created"))) return { status: 200, sent: 0, reason: "ya enviado" };
    const sent = await sendToUsers(app, others(group.memberIds), {
      title: `⚽ Nueva pichanga en ${m.groupName}`,
      body: `${m.title} · ${when(m)} · ${m.location}. ${m.format}v${m.format}, ¿vas?`,
      url: url(m),
      tag: `created-${m.id}`,
    });
    return { status: 200, sent };
  }

  if (type === "paid") {
    if (!isManager) return { status: 403, sent: 0, reason: "no es organizador" };
    if (!m.fieldPaid) return { status: 409, sent: 0, reason: "la cancha no está pagada" };
    if (!(await claim(db, m.id, "paid"))) return { status: 200, sent: 0, reason: "ya enviado" };
    const sent = await sendToUsers(app, others([...confirmed, ...uidsWith(m, "waitlist")]), {
      title: "✅ Cancha pagada: ¡pichanga súper confirmada!",
      body: `${m.title} · ${when(m)}. ${yapeLine(m)}`.trim(),
      url: url(m),
      tag: `paid-${m.id}`,
    });
    return { status: 200, sent };
  }

  if (type === "joined") {
    if (m.players?.[caller.uid]?.status !== "in") return { status: 409, sent: 0, reason: "no está confirmado" };
    if (!(await claim(db, m.id, `joined_${caller.uid}`))) return { status: 200, sent: 0, reason: "ya enviado" };
    const name = m.players[caller.uid]!.name;
    const missing = cap - confirmed.length;
    const sent = await sendToUsers(app, others([...confirmed, m.createdBy]), {
      title: `🙋 ${name} se unió a la pichanga`,
      body: `${m.title}: van ${confirmed.length}/${cap}. ${missing > 0 ? `Faltan ${missing}.` : "¡Completo!"}`,
      url: url(m),
      tag: `joined-${m.id}`,
    });
    return { status: 200, sent };
  }
  return { status: 400, sent: 0, reason: "tipo desconocido" };
}
