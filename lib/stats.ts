import { formationSlots } from "./formations";
import { matchState, mvpWinner, type Match, type Member } from "./model";

/** Fila de la tabla general (todos los miembros) */
export type FieldRow = { uid: string; name: string; photoURL?: string | null; played: number; goals: number; mvps: number; won: number; drawn: number; lost: number; noShows: number };
/** Fila de la tabla de arqueros (solo pichangas en las que estuvo en el arco) */
export type KeeperRow = { uid: string; name: string; photoURL?: string | null; played: number; conceded: number; cleanSheets: number; won: number; mvps: number };

/**
 * Estadísticas del grupo a partir de las pichangas terminadas. Cuentan solo los miembros (no los invitados).
 * La tabla general tiene a todos los miembros con todas sus pichangas. Arquero = quien estuvo en el puesto
 * de arco de su equipo; esas pichangas además van a la tabla de arqueros (goles en contra, vallas invictas).
 */
export function groupTables(members: Member[], matches: Match[]) {
  const field: Record<string, FieldRow> = {};
  const keepers: Record<string, KeeperRow> = {};
  for (const mem of members)
    field[mem.uid] = { uid: mem.uid, name: mem.name, photoURL: mem.photoURL, played: 0, goals: 0, mvps: 0, won: 0, drawn: 0, lost: 0, noShows: 0 };

  for (const m of matches) {
    if (matchState(m) !== "finished") continue;
    const slots = formationSlots(m.format);
    const hasScore = m.scoreA != null && m.scoreB != null;
    const mvp = mvpWinner(m);
    for (const [uid, p] of Object.entries(m.players ?? {})) {
      if (p.status !== "in" || p.guestOf || !field[uid]) continue;
      // Confirmó y no fue: suma una falta y nada más
      if (p.noShow) {
        field[uid].noShows++;
        continue;
      }
      const mine = p.team === "A" ? m.scoreA : p.team === "B" ? m.scoreB : null;
      const theirs = p.team === "A" ? m.scoreB : p.team === "B" ? m.scoreA : null;
      const result = hasScore && mine != null && theirs != null ? (mine > theirs ? "W" : mine < theirs ? "L" : "D") : null;
      const isGK = p.team != null && p.slot != null && slots[p.slot]?.role === "GK";
      if (isGK) {
        const k = (keepers[uid] ??= { uid, name: field[uid].name, photoURL: field[uid].photoURL, played: 0, conceded: 0, cleanSheets: 0, won: 0, mvps: 0 });
        k.played++;
        if (theirs != null) {
          k.conceded += theirs;
          if (theirs === 0) k.cleanSheets++;
        }
        if (result === "W") k.won++;
        if (mvp === uid) k.mvps++;
      }
      // La tabla general cuenta todas sus pichangas, juegue donde juegue
      const f = field[uid];
      f.played++;
      if (result === "W") f.won++;
      else if (result === "D") f.drawn++;
      else if (result === "L") f.lost++;
      field[uid].goals += m.goals?.[uid] ?? 0;
      if (mvp === uid) field[uid].mvps++;
    }
  }
  const fieldRows = Object.values(field).sort(
    (a, b) => b.goals - a.goals || b.mvps - a.mvps || b.won - a.won || b.played - a.played || a.name.localeCompare(b.name),
  );
  const avg = (k: KeeperRow) => (k.played ? k.conceded / k.played : 99);
  const keeperRows = Object.values(keepers).sort(
    (a, b) => b.cleanSheets - a.cleanSheets || avg(a) - avg(b) || b.played - a.played || a.name.localeCompare(b.name),
  );
  return { fieldRows, keeperRows };
}
