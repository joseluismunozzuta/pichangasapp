import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { adminApp } from "./admin";
import { sendToUsers } from "./push";
import { firstName, mvpOf, plural, uidsWith, type ServerMatch } from "./match";

const DAY = 24 * 3600 * 1000;

/**
 * Resumen semanal (lunes 9 a. m. hora de Lima): por cada grupo que jugó en los últimos 7 días,
 * cuántas pichangas hubo, quién sumó más MVPs y quién no faltó a ninguna.
 */
export async function runWeekly(now = Date.now()) {
  const app = adminApp();
  if (!app) return { skipped: "push no configurado" };
  const db = getFirestore(app);
  const snap = await db
    .collection("matches")
    .where("startsAt", ">=", Timestamp.fromMillis(now - 7 * DAY))
    .where("startsAt", "<=", Timestamp.fromMillis(now))
    .get();

  const byGroup = new Map<string, ServerMatch[]>();
  for (const d of snap.docs) {
    const m = { id: d.id, ...d.data() } as ServerMatch;
    if (uidsWith(m, "in").length < 2) continue;
    byGroup.set(m.groupId, [...(byGroup.get(m.groupId) ?? []), m]);
  }

  const week = new Date(now).toISOString().slice(0, 10);
  const log: string[] = [];
  for (const [gid, matches] of byGroup) {
    // Una sola vez por grupo y semana
    try {
      await db.doc(`pushLog/weekly_${gid}_${week}`).create({ at: now });
    } catch {
      continue;
    }
    const group = (await db.doc(`groups/${gid}`).get()).data() as { memberIds: string[]; name: string } | undefined;
    if (!group) continue;

    const names: Record<string, string> = {};
    const games: Record<string, number> = {};
    const mvps: Record<string, number> = {};
    for (const m of matches) {
      for (const u of uidsWith(m, "in").filter((u) => !m.players[u]?.guestOf)) {
        games[u] = (games[u] ?? 0) + 1;
        names[u] = firstName(m.players[u]!.name);
      }
      const mvp = mvpOf(m);
      if (mvp) {
        mvps[mvp.uid] = (mvps[mvp.uid] ?? 0) + 1;
        names[mvp.uid] ??= firstName(m.players[mvp.uid]?.name ?? "");
      }
    }
    const top = (rec: Record<string, number>) => Object.entries(rec).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const mvpTop = top(mvps);
    const allIn = Object.entries(games).filter(([, n]) => n === matches.length).map(([u]) => names[u]!);
    const mostGames = top(games);

    const parts = [plural(matches.length, "pichanga", "pichangas")];
    if (mvpTop) parts.push(`MVP de la semana: ${names[mvpTop[0]] ?? "—"}${mvpTop[1] > 1 ? ` (${mvpTop[1]})` : ""}`);
    if (matches.length > 1 && allIn.length) parts.push(`No faltaron: ${allIn.slice(0, 3).join(", ")}${allIn.length > 3 ? "…" : ""}`);
    else if (matches.length > 1 && mostGames) parts.push(`Más partidos: ${names[mostGames[0]]} (${mostGames[1]})`);

    await sendToUsers(app, group.memberIds, {
      title: `📊 Tu semana en ${group.name}`,
      body: `${parts.join(" · ")}. ¿Armamos la próxima?`,
      url: `/groups/${gid}`,
      tag: `weekly-${gid}`,
    });
    log.push(gid);
  }
  return { sent: log };
}
