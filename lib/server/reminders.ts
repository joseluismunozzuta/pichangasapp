import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { adminApp } from "./admin";
import { claim, sendToUsers } from "./push";
import { MATCH_MS } from "../util";
import { PENALTY_OPEN_MS } from "../model";
import { firstName, hour, mvpOf, plural, teamName, uidsWith, url, yapeLine, type ServerMatch } from "./match";

const H = 3600 * 1000;

/**
 * Recordatorios programados (corre cada 10 minutos en Netlify):
 * - 24 h antes: a los confirmados, y a los que no respondieron si aún faltan jugadores
 * - 6 h y 2 h antes: a los confirmados
 * - 2 h después de que termina (dura 1 h): a los que jugaron, para votar al MVP;
 *   12 h más tarde, otra vez a los que aún no votaron
 * - Cuota pendiente: cada 12 h desde que se marcó la cancha como pagada, a los inscritos que no han
 *   pagado, hasta que empieza el partido
 * - 24 h después de que termina: resultado y MVP para todo el grupo
 * - 3 h antes: si queda cupo, entran los que esperaban sin prioridad por una falta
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
      const unpaid = confirmed.filter((u) => !m.players[u]?.paid && u !== m.createdBy);
      const paidUids = new Set(confirmed.filter((u) => !unpaid.includes(u)));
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

  // Castigados por falta: a 3 h del partido, si queda cupo, entran por orden de llegada
  for (const d of upcoming.docs) {
    const startsAt = (d.data().startsAt as Timestamp).toMillis();
    if (startsAt - now > PENALTY_OPEN_MS) continue;
    const promoted = await db.runTransaction(async (tx) => {
      const snap = await tx.get(d.ref);
      const m = { id: snap.id, ...snap.data() } as ServerMatch;
      const free = m.format * 2 - uidsWith(m, "in").length;
      if (free <= 0) return [] as string[];
      const waiting = Object.entries(m.players ?? {})
        .filter(([, p]) => p.status === "waitlist" && p.penalty)
        .sort((a, b) => (a[1].at ?? 0) - (b[1].at ?? 0))
        .slice(0, free)
        .map(([u]) => u);
      if (!waiting.length) return [];
      const update: Record<string, unknown> = {};
      // Entran sin puesto («por ubicar»): el organizador los acomoda en la cancha
      for (const u of waiting) Object.assign(update, { [`players.${u}.status`]: "in", [`players.${u}.team`]: null, [`players.${u}.slot`]: null });
      tx.update(d.ref, update);
      return waiting;
    });
    if (!promoted.length) continue;
    const m = { id: d.id, ...d.data() } as ServerMatch;
    const players = (d.data().players ?? {}) as ServerMatch["players"];
    // Avisos: al castigado que entró (o a quien trajo al invitado)
    const notifyTo = [...new Set(promoted.map((u) => players[u]?.guestOf ?? u))];
    await sendToUsers(app, notifyTo, {
      title: "✅ Quedó cupo: entraste a la pichanga",
      body: `${m.title} · ${hour(m)} en ${m.location}. ¡No faltes esta vez!`,
      url: url(m),
      tag: `r-${m.id}`,
    });
    log.push(`penalty_in:${m.id}:${promoted.length}`);
  }

  // Terminadas hace 2 a 26 h → votar MVP, cobrar, anunciar resultado
  const END = MATCH_MS;
  const past = await db
    .collection("matches")
    .where("startsAt", ">=", Timestamp.fromMillis(now - END - 26 * H))
    .where("startsAt", "<=", Timestamp.fromMillis(now - END - 2 * H))
    .get();
  for (const d of past.docs) {
    const m = { id: d.id, ...d.data() } as ServerMatch;
    const played = uidsWith(m, "in");
    if (played.length < 2) continue;
    const since = now - m.startsAt.toMillis() - END; // desde que terminó

    // Votar MVP (2 h) y segundo aviso (14 h) a quien no votó
    const mvpKey = since >= 14 * H ? "mvp2" : "mvp1";
    if (since < 24 * H && !(mvpKey === "mvp2" && !m.notified?.mvp1) && (await claim(db, m.id, mvpKey))) {
      const pending = played.filter((u) => !m.votes?.[u]);
      await sendToUsers(app, pending, {
        title: mvpKey === "mvp1" ? "🏆 ¿Quién fue el MVP?" : "🏆 Aún no votas por el MVP",
        body: `${m.title}: elige a la figura del partido. Toma 5 segundos.`,
        url: `${url(m)}#mvp`,
        tag: `mvp-${m.id}`,
      });
      log.push(`${mvpKey}:${m.id}`);
    }

    // Resultado y MVP (24 h, cuando ya cerró la votación)
    if (since >= 24 * H && (await claim(db, m.id, "result"))) {
      const mvp = mvpOf(m);
      const hasScore = m.scoreA != null && m.scoreB != null;
      if (mvp || hasScore) {
        const group = (await db.doc(`groups/${m.groupId}`).get()).data() as { memberIds: string[] } | undefined;
        const score = hasScore ? `${teamName("A")} ${m.scoreA} – ${m.scoreB} ${teamName("B")}` : "";
        const mvpName = mvp ? firstName(m.players[mvp.uid]?.name ?? "") : "";
        await sendToUsers(app, group?.memberIds ?? played, {
          title: mvp ? `🏆 ${mvpName} es el MVP de ${m.title}` : `📋 Resultado de ${m.title}`,
          body: [score, mvp ? `MVP con ${plural(mvp.votes, "voto", "votos")}. ¡Felicitaciones!` : ""].filter(Boolean).join(" · "),
          url: url(m),
          tag: `result-${m.id}`,
        });
      }
      log.push(`result:${m.id}`);
    }
  }
  // Cuota pendiente: cada 12 h desde que se marcó la cancha como pagada, a los confirmados que no pagaron
  // (no a quien organiza, que es quien cobra). Se detiene cuando todos pagaron o al empezar el partido.
  const open = await db.collection("matches").where("startsAt", ">", Timestamp.fromMillis(now)).get();
  for (const d of open.docs) {
    const m = { id: d.id, ...d.data() } as ServerMatch;
    const paidAt = m.fieldPaidAt?.toMillis?.();
    if (!m.fieldPaid || !paidAt) continue;
    const round = Math.floor((now - paidAt) / (12 * H));
    if (round < 1) continue;
    const owing = uidsWith(m, "in").filter((u) => !m.players[u]?.paid && u !== m.createdBy);
    if (!owing.length) continue;
    if (!(await claim(db, m.id, `pay_${paidAt}_${round}`))) continue;
    // La cuota de un invitado se la recordamos a quien lo trajo
    const unpaid = owing.filter((u) => !m.players[u]?.guestOf);
    const guestsByHost: Record<string, string[]> = {};
    for (const u of owing) {
      const host = m.players[u]?.guestOf;
      if (host) (guestsByHost[host] ??= []).push(firstName(m.players[u]!.name));
    }
    for (const [host, names] of Object.entries(guestsByHost)) {
      await sendToUsers(app, [host], {
        title: `💸 Falta la cuota de tu invitado ${names.join(" y ")}`,
        body: `${m.title}. ${yapeLine(m) || "Pásale la cuota a quien organiza."} Luego márcalo como pagado en la app.`,
        url: url(m),
        tag: `pay-guest-${m.id}`,
      });
    }
    await sendToUsers(app, unpaid, {
      title: "💸 Recuerda pagar tu cuota",
      body: `${m.title}. ${yapeLine(m) || "Pásale tu cuota a quien organiza."} Luego márcate como pagado en la app.`,
      url: url(m),
      tag: `pay-${m.id}`,
    });
    log.push(`pay_${round}:${m.id}`);
  }
  return { sent: log };
}
