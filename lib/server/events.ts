import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import type { App } from "firebase-admin/app";
import { adminApp } from "./admin";
import { claim, sendToUsers } from "./push";
import { firstName, plural, teamName, uidsWith, url, when, withoutGuests, yapeLine, type ServerMatch } from "./match";

/**
 * created  → pichanga creada (avisa al grupo)
 * paid     → cancha pagada
 * roster   → alguien confirmó o se bajó: se compara con la última foto de la lista y se avisa
 *            se unió / se bajó / subiste de la lista de espera / quedan pocos cupos
 * balanced → la app armó los equipos (a cada uno le dice en qué equipo juega)
 * changed  → cambió la hora o la cancha
 * cancel   → se cancela: avisa y el servidor borra la pichanga
 * noshow   → quien organiza marcó que alguien faltó: se le avisa (una vez por persona)
 * ("joined" se acepta como sinónimo de "roster" por compatibilidad)
 */
export type EventType = "created" | "paid" | "joined" | "roster" | "balanced" | "changed" | "cancel" | "noshow";

type Result = { status: number; sent: number; reason?: string; deleted?: boolean };

const REMINDER_KEYS = ["r24", "r6", "r2", "mvp1", "mvp2", "result"];

/**
 * Avisos que dispara una acción en la app. El servidor revisa que lo que se anuncia de verdad pasó
 * (y que quien lo pide puede anunciarlo) antes de enviar, y nunca envía el mismo aviso dos veces.
 */
export async function handleEvent(idToken: string, type: EventType, matchId: string): Promise<Result> {
  const app = adminApp();
  if (!app) return { status: 503, sent: 0, reason: "push no configurado" };
  const caller = await getAuth(app).verifyIdToken(idToken).catch(() => null);
  if (!caller) return { status: 401, sent: 0, reason: "token inválido" };
  const db = getFirestore(app);
  const ref = db.doc(`matches/${matchId}`);

  const snap = await ref.get();
  if (!snap.exists) return { status: 404, sent: 0, reason: "no existe" };
  const m = { id: snap.id, ...snap.data() } as ServerMatch;
  const group = (await db.doc(`groups/${m.groupId}`).get()).data() as { memberIds: string[]; adminIds: string[]; name: string } | undefined;
  if (!group?.memberIds?.includes(caller.uid)) return { status: 403, sent: 0, reason: "no es miembro" };
  const isManager = m.createdBy === caller.uid || !!group.adminIds?.includes(caller.uid);
  const others = (uids: string[]) => uids.filter((u) => u !== caller.uid);
  const cap = m.format * 2;
  const confirmed = uidsWith(m, "in");
  const upcoming = m.startsAt.toMillis() > Date.now();

  if (type === "created") {
    if (m.createdBy !== caller.uid) return { status: 403, sent: 0, reason: "no la creó" };
    if (!(await claim(db, m.id, "created"))) return { status: 200, sent: 0, reason: "ya enviado" };
    await ref.update({ "notified.roster": rosterOf(m), "notified.details": detailsOf(m) });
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

  if (type === "roster" || type === "joined") {
    return rosterChanged(app, caller.uid, isManager, m.id, group.memberIds);
  }

  if (type === "balanced") {
    if (m.teamMode !== "balanced") return { status: 409, sent: 0, reason: "no está equilibrado" };
    if (!upcoming) return { status: 200, sent: 0, reason: "ya pasó" };
    if (!(await claim(db, m.id, "balanced"))) return { status: 200, sent: 0, reason: "ya enviado" };
    let sent = 0;
    for (const t of ["A", "B"] as const) {
      const team = confirmed.filter((u) => m.players[u]?.team === t);
      const rivals = confirmed.length - team.length;
      sent += await sendToUsers(app, others(team), {
        title: `🧩 Equipos armados: juegas por los ${teamName(t)}`,
        body: `${m.title} · ${when(m)} · ${team.length} vs ${rivals}. Revisa tu puesto en la cancha.`,
        url: url(m),
        tag: `teams-${m.id}`,
      });
    }
    return { status: 200, sent };
  }

  if (type === "changed") {
    if (!isManager) return { status: 403, sent: 0, reason: "no es organizador" };
    const before = m.notified?.details;
    const now = detailsOf(m);
    if (before && before.at === now.at && before.location === now.location) return { status: 200, sent: 0, reason: "sin cambios" };
    const timeChanged = !before || before.at !== now.at;
    const placeChanged = !before || before.location !== now.location;
    const update: Record<string, unknown> = { "notified.details": now };
    // Si cambió la hora, los recordatorios se vuelven a programar
    if (timeChanged) for (const k of REMINDER_KEYS) update[`notified.${k}`] = FieldValue.delete();
    await ref.update(update);
    if (!upcoming) return { status: 200, sent: 0, reason: "ya pasó" };
    const title =
      before && timeChanged && !placeChanged
        ? "🕒 Cambió la hora de la pichanga"
        : before && placeChanged && !timeChanged
          ? "📍 Cambió la cancha"
          : "📣 Cambió la pichanga";
    const sent = await sendToUsers(app, others([...confirmed, ...uidsWith(m, "waitlist")]), {
      title,
      body: `${m.title}: ahora es ${when(m)} en ${m.location}. Si ya no puedes, bájate.`,
      url: url(m),
      tag: `changed-${m.id}`,
    });
    return { status: 200, sent };
  }

  if (type === "cancel") {
    if (!isManager) return { status: 403, sent: 0, reason: "no es organizador" };
    let sent = 0;
    if (upcoming) {
      sent = await sendToUsers(app, others([...confirmed, ...uidsWith(m, "waitlist")]), {
        title: "❌ Se canceló la pichanga",
        body: `${m.title} · ${when(m)} en ${m.location}. ¡Nos vemos en la próxima!`,
        url: `/groups/${m.groupId}`,
        tag: `cancel-${m.id}`,
      });
    }
    await ref.delete();
    return { status: 200, sent, deleted: true };
  }
  if (type === "noshow") {
    if (!isManager) return { status: 403, sent: 0, reason: "no es organizador" };
    const already = new Set((m.notified?.noShow as string[] | undefined) ?? []);
    const fresh = Object.entries(m.players ?? {})
      .filter(([u, p]) => p.noShow && !p.guestOf && !already.has(u))
      .map(([u]) => u);
    if (!fresh.length) return { status: 200, sent: 0, reason: "nada nuevo" };
    await ref.update({ "notified.noShow": FieldValue.arrayUnion(...fresh) });
    const sent = await sendToUsers(app, fresh, {
      title: "🟥 Te marcaron una falta",
      body: `Confirmaste ${m.title} y no fuiste. En tu siguiente pichanga vas sin prioridad: entras si a 3 h del partido queda cupo.`,
      url: url(m),
      tag: `noshow-${m.id}`,
    });
    return { status: 200, sent };
  }
  return { status: 400, sent: 0, reason: "tipo desconocido" };
}

/** Nombre de quien organiza, para el aviso al que bajaron (puede no estar anotado en la pichanga). */
async function managerName(db: Firestore, m: ServerMatch, uid: string) {
  const fromMatch = m.players?.[uid]?.name;
  if (fromMatch) return firstName(fromMatch);
  const member = (await db.doc(`groups/${m.groupId}/members/${uid}`).get()).data() as { name?: string } | undefined;
  return member?.name ? firstName(member.name) : "El organizador";
}

const rosterOf = (m: ServerMatch) => Object.fromEntries(Object.entries(m.players ?? {}).map(([u, p]) => [u, p.status]));
const detailsOf = (m: ServerMatch) => ({ at: m.startsAt.toMillis(), location: m.location });

/** Compara la lista actual con la última que vio el servidor y avisa lo que cambió. */
async function rosterChanged(app: App, callerUid: string, isManager: boolean, matchId: string, memberIds: string[]): Promise<Result> {
  const db = getFirestore(app);
  const ref = db.doc(`matches/${matchId}`);
  const diff = await db.runTransaction(async (tx) => {
    const s = await tx.get(ref);
    if (!s.exists) return null;
    const m = { id: s.id, ...s.data() } as ServerMatch;
    const now = rosterOf(m);
    let prev = m.notified?.roster;
    if (!prev) {
      // Pichanga anterior a estos avisos: suponemos que solo cambió quien avisa
      prev = { ...now };
      delete prev[callerUid];
    }
    tx.update(ref, { "notified.roster": now });
    return { m, prev, now };
  });
  if (!diff) return { status: 404, sent: 0, reason: "no existe" };
  const { m, prev, now } = diff;
  if (m.startsAt.toMillis() <= Date.now()) return { status: 200, sent: 0, reason: "ya empezó" };

  // Nombres de quienes trajeron invitados y no están anotados (pueden traer invitado sin ir)
  const memberNames: Record<string, string> = {};
  for (const host of new Set(Object.values(m.players ?? {}).map((p) => p.guestOf).filter((h): h is string => !!h && !m.players[h]))) {
    const member = (await db.doc(`groups/${m.groupId}/members/${host}`).get()).data() as { name?: string } | undefined;
    if (member?.name) memberNames[host] = member.name;
  }

  const cap = m.format * 2;
  const confirmed = uidsWith(m, "in");
  const missing = cap - confirmed.length;
  const prevMissing = cap - Object.values(prev).filter((st) => st === "in").length;
  // Invitados: «Pepe (invitado de Lucho)»; no reciben avisos (no tienen cuenta), los recibe quien los trajo
  const hostOf = (u: string) => m.players[u]?.guestOf;
  const nameOf = (u: string) => {
    const name = firstName(m.players[u]?.name ?? "Alguien");
    const host = hostOf(u);
    return host ? `${name} (invitado de ${firstName(m.players[host]?.name ?? memberNames[host] ?? "un amigo")})` : name;
  };
  const notMe = (uids: string[]) => withoutGuests(m, uids).filter((u) => u !== callerUid);
  const silent = memberIds.filter((u) => !m.players?.[u]);
  const faltan = missing > 0 ? `Falta${missing === 1 ? "" : "n"} ${missing}.` : "¡Completo!";

  const joined = Object.keys(now).filter((u) => now[u] === "in" && prev[u] !== "in" && prev[u] !== "waitlist");
  const promoted = Object.keys(now).filter((u) => now[u] === "in" && prev[u] === "waitlist");
  const left = Object.keys(prev).filter((u) => prev[u] === "in" && now[u] !== "in");
  let sent = 0;

  // ¿Lo anotó el organizador? (solo si quien avisa es organizador/admin y es quien lo anotó)
  const addedByCaller = (u: string) => isManager && m.players[u]?.addedBy === callerUid && u !== callerUid && !hostOf(u);
  for (const u of Object.keys(now).filter((u) => (now[u] === "in" || now[u] === "waitlist") && prev[u] !== "in" && prev[u] !== "waitlist")) {
    if (!addedByCaller(u) || !(await claim(db, m.id, `added_${u}_${m.players[u]?.at ?? 0}`))) continue;
    const who = await managerName(db, m, callerUid);
    sent += await sendToUsers(app, [u], {
      title: now[u] === "in" ? "✅ Te anotaron en la pichanga" : "⏳ Te anotaron en la lista de espera",
      body: `${who} te anotó en ${m.title} · ${when(m)} en ${m.location}. Si no puedes ir, bájate para que entre otro.`,
      url: url(m),
      tag: `added-${m.id}`,
    });
  }

  for (const u of joined) {
    if (!(await claim(db, m.id, `joined_${u}`))) continue; // un aviso por persona, aunque entre y salga
    sent += await sendToUsers(app, notMe([...confirmed, m.createdBy]).filter((x) => x !== u), {
      title: addedByCaller(u) ? `🙋 ${await managerName(db, m, callerUid)} anotó a ${nameOf(u)}` : `🙋 ${nameOf(u)} se unió a la pichanga`,
      body: `${m.title}: van ${confirmed.length}/${cap}. ${faltan}`,
      url: url(m),
      tag: `roster-${m.id}`,
    });
  }

  for (const u of promoted) {
    const host = hostOf(u);
    if (host) {
      sent += await sendToUsers(app, [host], {
        title: `🎉 Se liberó un cupo: ¡${firstName(m.players[u]?.name ?? "tu invitado")} ya está dentro!`,
        body: `${m.title} · ${when(m)} en ${m.location}. Avísale a tu invitado; si al final no viene, bájalo para que entre otro.`,
        url: url(m),
        tag: `promoted-${m.id}`,
      });
      continue;
    }
    sent += await sendToUsers(app, [u], {
      title: "🎉 Se liberó un cupo: ¡ya estás dentro!",
      body: `${m.title} · ${when(m)} en ${m.location}. Si al final no puedes, bájate para que entre otro.`,
      url: url(m),
      tag: `promoted-${m.id}`,
    });
  }

  for (const u of left) {
    // ¿Lo bajó el organizador? (solo cuenta si quien avisa es organizador/admin y es quien lo bajó)
    const removed = isManager && m.players[u]?.removedBy === callerUid && u !== callerUid;
    const host = hostOf(u);
    // Si bajaron a un invitado, el aviso le llega a quien lo trajo (salvo que él mismo lo haya bajado)
    if (removed && host === callerUid) {
      // nada: lo bajó quien lo trajo
    } else if (removed && (await claim(db, m.id, `removed_${u}_${m.players[u]?.at ?? 0}`))) {
      sent += await sendToUsers(app, [host ?? u], {
        title: host ? `🚫 Bajaron a tu invitado ${firstName(m.players[u]?.name ?? "")}` : "🚫 Te bajaron de la pichanga",
        body: host
          ? `${await managerName(db, m, callerUid)} lo sacó de ${m.title} · ${when(m)}. Si es un error, háblale.`
          : `${await managerName(db, m, callerUid)} te sacó de ${m.title} · ${when(m)}. Si es un error, háblale.`,
        url: url(m),
        tag: `removed-${m.id}`,
      });
    }
    if (!(await claim(db, m.id, `left_${u}`))) continue;
    const inFromWaitlist = promoted.map(nameOf);
    sent += await sendToUsers(app, notMe([...confirmed, m.createdBy]).filter((x) => x !== u && !promoted.includes(x)), {
      title: removed ? `🚫 ${nameOf(u)} no irá` : `😬 Se bajó ${nameOf(u)}`,
      body: inFromWaitlist.length
        ? `${m.title}: entra ${inFromWaitlist.join(", ")} desde la lista de espera.`
        : `${m.title}: van ${confirmed.length}/${cap}. ${faltan} ¿Alguien más se anima?`,
      url: url(m),
      tag: `roster-${m.id}`,
    });
  }

  // Quedan 1 o 2 cupos: avisar a los que aún no respondieron (una vez por cantidad)
  if ((missing === 1 || missing === 2) && missing !== prevMissing && !uidsWith(m, "waitlist").length) {
    if (await claim(db, m.id, `spots${missing}`)) {
      sent += await sendToUsers(app, withoutGuests(m, silent), {
        title: missing === 1 ? "🔥 Queda 1 cupo" : "🔥 Quedan 2 cupos",
        body: `${m.title} · ${when(m)} en ${m.location}. Van ${confirmed.length}/${cap}, ¿te apuntas?`,
        url: url(m),
        tag: `spots-${m.id}`,
      });
    }
  }
  return { status: 200, sent, reason: plural(joined.length + promoted.length + left.length, "cambio", "cambios") };
}
