import { formationSlots, type Role } from "./formations";

export type Candidate = { userId: string; score: number; position: string };
export type Assignment = { userId: string; team: "A" | "B"; slot: number | null };

/**
 * Arma dos equipos parejos.
 * 1) Separa a los que prefieren ir al arco (uno por equipo, si hay).
 * 2) Reparte al resto de mayor a menor puntaje, siempre al equipo con menor suma (greedy),
 *    respetando que ambos equipos tengan el mismo tamaño (±1).
 * 3) Mejora local: prueba intercambios 1 a 1 entre equipos mientras reduzcan la diferencia.
 * 4) Ubica a cada jugador en un puesto de la formación según su posición preferida.
 */
export function balanceTeams(players: Candidate[], format: number): Assignment[] {
  const sorted = [...players].sort((a, b) => b.score - a.score || Math.random() - 0.5);
  const A: Candidate[] = [];
  const B: Candidate[] = [];
  const sum = (t: Candidate[]) => t.reduce((s, p) => s + p.score, 0);

  const gks = sorted.filter((p) => p.position === "GK");
  const rest = sorted.filter((p) => !gks.slice(0, 2).includes(p));
  if (gks[0]) A.push(gks[0]);
  if (gks[1]) B.push(gks[1]);

  const maxPerTeam = Math.ceil(players.length / 2);
  for (const p of rest) {
    if (A.length >= maxPerTeam) B.push(p);
    else if (B.length >= maxPerTeam) A.push(p);
    else (sum(A) <= sum(B) ? A : B).push(p);
  }

  // Mejora por intercambios (sin mover arqueros)
  for (let pass = 0; pass < 5; pass++) {
    let improved = false;
    for (let i = 0; i < A.length; i++) {
      for (let j = 0; j < B.length; j++) {
        if (A[i].position === "GK" || B[j].position === "GK") continue;
        const diff = Math.abs(sum(A) - sum(B));
        const newDiff = Math.abs(sum(A) - A[i].score + B[j].score - (sum(B) - B[j].score + A[i].score));
        if (newDiff + 1e-9 < diff) {
          [A[i], B[j]] = [B[j], A[i]];
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  return [...placeInSlots(A, "A", format), ...placeInSlots(B, "B", format)];
}

export function placeInSlots(team: Candidate[], side: "A" | "B", format: number): Assignment[] {
  const slots = formationSlots(format);
  const free = new Set(slots.map((s) => s.index));
  const out: Assignment[] = [];
  const pending: Candidate[] = [];
  for (const p of team) {
    const s = slots.find((s) => free.has(s.index) && s.role === (p.position as Role));
    if (s) {
      free.delete(s.index);
      out.push({ userId: p.userId, team: side, slot: s.index });
    } else pending.push(p);
  }
  // Los demás llenan puestos libres (priorizando jugadores de campo antes que el arco)
  const order = [...free].sort((a, b) => (slots[a].role === "GK" ? 1 : 0) - (slots[b].role === "GK" ? 1 : 0) || a - b);
  for (const p of pending) {
    const idx = order.shift();
    out.push({ userId: p.userId, team: side, slot: idx ?? null });
  }
  return out;
}

/** Primer puesto libre de un equipo, priorizando la posición preferida del jugador. */
export function firstFreeSlot(format: number, taken: number[], position: string): number | null {
  const slots = formationSlots(format).filter((s) => !taken.includes(s.index));
  if (!slots.length) return null;
  const pref = slots.find((s) => s.role === position);
  if (pref) return pref.index;
  const field = slots.find((s) => s.role !== "GK");
  return (field ?? slots[0]).index;
}
