import type { Timestamp } from "firebase/firestore";
import { MATCH_MS } from "./util";

/*
 Modelo en Firestore
 ───────────────────
 users/{uid}                      { nickname, positions[], photoURL, googlePhotoURL, email, createdAt }
 groupCodes/{CODE}                { groupId, name }            → para unirse con código o link
 groups/{gid}                     { name, code, createdBy, memberIds[], adminIds[], createdAt }
 groups/{gid}/members/{uid}       { name (apodo), photoURL, rating 1-5, position (principal), joinedAt }
 matches/{mid}                    { groupId, groupName, groupCode, createdBy, title, format, location, mapsUrl,
                                    startsAt, priceTotal, teamMode, scoreA, scoreB,
                                    players: { uid: Player }, votes: { voterUid: votedUid }, createdAt }
 Las confirmaciones y votos viven dentro del documento del partido: así cada cambio es una sola
 transacción y todos ven la cancha actualizarse en vivo.
*/

export type Position = "GK" | "DEF" | "MID" | "FWD" | "ANY";
export type Status = "in" | "waitlist" | "out";

export type Profile = {
  nickname: string;
  positions: Position[]; // en orden de preferencia
  photoURL: string | null;
  googlePhotoURL: string | null;
};

export type Group = {
  id: string;
  name: string;
  code: string;
  createdBy: string;
  memberIds: string[];
  adminIds: string[];
};

export type Member = {
  uid: string;
  name: string;
  rating: number;
  position: Position;
  photoURL?: string | null;
};

export type Player = {
  name: string;
  status: Status;
  team: "A" | "B" | null;
  slot: number | null;
  paid: boolean;
  photo?: string | null;
  at: number; // ms, orden de llegada
  removedBy?: string; // uid del organizador que lo bajó (si no se bajó él mismo)
  addedBy?: string; // uid del organizador que lo anotó (si no confirmó él mismo)
  /** Invitado: uid del miembro que lo trajo (los invitados solo existen en esta pichanga) */
  guestOf?: string;
  /** Solo invitados: posición que marcó quien lo trajo y nivel (siempre 3) */
  position?: Position;
  rating?: number;
  /** Confirmó pero no fue: lo marca quien organiza o un admin al terminar (y lo puede perdonar) */
  noShow?: boolean;
  noShowBy?: string;
  /** Se anotó cumpliendo el castigo por una falta: va al final de la espera */
  penalty?: boolean;
};

export type Match = {
  id: string;
  groupId: string;
  groupName: string;
  groupCode: string;
  createdBy: string;
  title: string;
  format: number;
  location: string;
  mapsUrl: string | null;
  startsAt: Timestamp;
  priceTotal: number | null;
  teamMode: "free" | "balanced";
  scoreA: number | null;
  scoreB: number | null;
  players: Record<string, Player>;
  votes: Record<string, string>;
  /** Goles de cada jugador (los anota quien organiza o un admin al terminar) */
  goals?: Record<string, number>;
  /** Pago de la cancha: a quién yapear y comprobante */
  fieldPaid?: boolean;
  fieldPaidAt?: Timestamp | null;
  /** Quién reservó/pagó la cancha (el que cobra las cuotas) */
  fieldPaidBy?: string | null;
  yape?: { number: string; name: string } | null;
  receiptURL?: string | null;
  /** Alineación elegida por los jugadores antes de "La app equilibra" (para deshacer) */
  undoLayout?: Record<string, { team: "A" | "B" | null; slot: number | null }> | null;
};

export type PlayerRow = Player & { uid: string };

/** Foto de una pichanga: matches/{id}/photos/{photoId}; el archivo está en Storage matchPhotos/{matchId}/{uid}/… */
export type MatchPhoto = { id: string; url: string; path: string; by: string; byName: string; at: number };

export const GUEST_RATING = 3;

export const isGuest = (p: Pick<Player, "guestOf"> | undefined | null): boolean => !!p?.guestOf;

/** Invitados activos (no bajados) que trajo un miembro. */
export function guestsOf(m: Match, hostUid: string): PlayerRow[] {
  return playersOf(m).filter((p) => p.guestOf === hostUid && p.status !== "out");
}

/** ¿Este usuario puede manejar a este jugador como si fuera él? (él mismo o su invitado) */
export function controls(m: Match, uid: string | null, playerId: string) {
  if (!uid) return false;
  return playerId === uid || m.players?.[playerId]?.guestOf === uid;
}

export function playersOf(m: Match): PlayerRow[] {
  return Object.entries(m.players ?? {})
    .map(([uid, p]) => ({ uid, ...p }))
    .sort((a, b) => a.at - b.at);
}

export function startMs(m: Match) {
  return m.startsAt?.toMillis?.() ?? 0;
}

export function matchState(m: Match): "upcoming" | "live" | "finished" {
  const start = startMs(m);
  const now = Date.now();
  if (now < start) return "upcoming";
  if (now < start + MATCH_MS) return "live";
  return "finished";
}

/** Votos de MVP ordenados: [{uid, votes}] (empate → orden alfabético estable) */
export function mvpTally(m: Match) {
  const count: Record<string, number> = {};
  // Los que faltaron no votan ni reciben votos
  for (const [voter, v] of Object.entries(m.votes ?? {}))
    if (!m.players?.[voter]?.noShow && !m.players?.[v]?.noShow) count[v] = (count[v] ?? 0) + 1;
  return Object.entries(count)
    .map(([uid, votes]) => ({ uid, votes }))
    .sort((a, b) => b.votes - a.votes || a.uid.localeCompare(b.uid));
}

export function mvpWinner(m: Match): string | null {
  if (matchState(m) !== "finished") return null;
  return mvpTally(m)[0]?.uid ?? null;
}

/** Puntaje para balancear: nivel 1-5 + bonus por MVPs (máx +1.5). */
export function playerScore(rating: number, mvps: number) {
  return rating + Math.min(1.5, mvps * 0.5);
}

/** Fue de verdad: confirmado y no marcado como falta. */
export const attended = (p: Pick<Player, "status" | "noShow"> | undefined | null) => p?.status === "in" && !p.noShow;

/** Horas antes del partido en que alguien castigado puede entrar si todavía queda cupo. */
export const PENALTY_OPEN_MS = 3 * 60 * 60 * 1000;

/**
 * Castigo por falta: si faltó a una pichanga del grupo, en la siguiente a la que se anote pierde la
 * prioridad (va al final de la espera). Devuelve la pichanga en la que faltó, o null si está limpio.
 * El castigo se cumple al anotarse en una pichanga posterior a la falta.
 */
export function penaltyFor(uid: string, m: Match, groupMatches: Match[]): Match | null {
  const start = startMs(m);
  const before = groupMatches.filter((g) => g.id !== m.id && startMs(g) < start).sort((a, b) => startMs(b) - startMs(a));
  for (const g of before) {
    const p = g.players?.[uid];
    if (p?.noShow) return g;
    // Ya se anotó (y cumplió o jugó) en una pichanga posterior a cualquier falta anterior
    if (p && (p.status === "in" || p.status === "waitlist")) return null;
  }
  return null;
}

/** Orden de la lista de espera: primero los que llegaron antes; los castigados, al final. */
export function waitlistOrder(a: Pick<Player, "at" | "penalty">, b: Pick<Player, "at" | "penalty">) {
  return Number(!!a.penalty) - Number(!!b.penalty) || a.at - b.at;
}
