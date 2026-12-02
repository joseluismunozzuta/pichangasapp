"use client";

import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { db } from "./firebase";
import type { Match, Member, Player, Position } from "./model";
import { matchState, playerScore } from "./model";
import { balanceTeams, firstFreeSlot } from "./teams";
import { formationSlots, FORMATS } from "./formations";
import { localInputToIso } from "./time";

export const displayName = (u: User) => u.displayName || u.email?.split("@")[0] || "Jugador";

// ───────────────────────── Usuarios ─────────────────────────

export async function ensureUserDoc(u: User, name?: string) {
  const ref = doc(db, "users", u.uid);
  const snap = await getDoc(ref);
  if (!snap.exists() || name) {
    await setDoc(ref, { name: name || displayName(u), email: u.email ?? null, createdAt: serverTimestamp() }, { merge: true });
  }
}

// ───────────────────────── Grupos ─────────────────────────

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function createGroup(u: User, name: string) {
  name = name.trim();
  if (name.length < 2) throw new Error("Ponle un nombre al grupo.");
  let code = newCode();
  while ((await getDoc(doc(db, "groupCodes", code))).exists()) code = newCode();
  const gref = doc(collection(db, "groups"));
  const batch = writeBatch(db);
  batch.set(gref, { name, code, createdBy: u.uid, memberIds: [u.uid], adminIds: [u.uid], createdAt: serverTimestamp() });
  batch.set(doc(db, "groupCodes", code), { groupId: gref.id, name });
  batch.set(doc(db, "groups", gref.id, "members", u.uid), {
    name: displayName(u),
    rating: 3,
    position: "ANY",
    joinedAt: serverTimestamp(),
  });
  await batch.commit();
  return gref.id;
}

export async function lookupCode(code: string) {
  const snap = await getDoc(doc(db, "groupCodes", code.trim().toUpperCase()));
  return snap.exists() ? (snap.data() as { groupId: string; name: string }) : null;
}

export async function joinGroup(u: User, code: string) {
  const info = await lookupCode(code);
  if (!info) throw new Error("No existe un grupo con ese código.");
  const batch = writeBatch(db);
  batch.update(doc(db, "groups", info.groupId), { memberIds: arrayUnion(u.uid) });
  batch.set(
    doc(db, "groups", info.groupId, "members", u.uid),
    { name: displayName(u), rating: 3, position: "ANY", joinedAt: serverTimestamp() },
    { merge: true },
  );
  await batch.commit();
  return info.groupId;
}

export async function leaveGroup(u: User, groupId: string) {
  const batch = writeBatch(db);
  batch.delete(doc(db, "groups", groupId, "members", u.uid));
  batch.update(doc(db, "groups", groupId), { memberIds: arrayRemove(u.uid), adminIds: arrayRemove(u.uid) });
  await batch.commit();
}

export async function updateMyPosition(u: User, groupId: string, position: Position) {
  await updateDoc(doc(db, "groups", groupId, "members", u.uid), { position });
}

export async function setMemberRating(groupId: string, uid: string, rating: number) {
  await updateDoc(doc(db, "groups", groupId, "members", uid), { rating: Math.max(1, Math.min(5, Math.round(rating))) });
}

export async function toggleAdmin(groupId: string, uid: string, makeAdmin: boolean) {
  await updateDoc(doc(db, "groups", groupId), { adminIds: makeAdmin ? arrayUnion(uid) : arrayRemove(uid) });
}

// ───────────────────────── Pichangas ─────────────────────────

/** Datos del grupo necesarios para armar equipos: nivel/posición de cada miembro y MVPs ganados. */
export type TeamCtx = { members: Record<string, Member>; mvps: Record<string, number> };

export async function createMatch(
  u: User,
  group: { id: string; name: string; code: string },
  input: {
    format: number;
    location: string;
    startsAt: string; // valor de datetime-local
    title?: string;
    priceTotal?: number | null;
    mapsUrl?: string | null;
    teamMode: "free" | "balanced";
    iPlay: boolean;
  },
  ctx: TeamCtx,
) {
  if (!FORMATS.includes(input.format as (typeof FORMATS)[number])) throw new Error("Elige un formato válido.");
  if (!input.location.trim()) throw new Error("¿Dónde se juega?");
  let iso: string;
  try {
    iso = localInputToIso(input.startsAt);
  } catch {
    throw new Error("Pon fecha y hora.");
  }
  const ref = doc(collection(db, "matches"));
  await setDoc(ref, {
    groupId: group.id,
    groupName: group.name,
    groupCode: group.code,
    createdBy: u.uid,
    title: input.title?.trim() || `Pichanga ${input.format}v${input.format}`,
    format: input.format,
    location: input.location.trim(),
    mapsUrl: input.mapsUrl?.trim() || null,
    startsAt: Timestamp.fromDate(new Date(iso)),
    priceTotal: input.priceTotal || null,
    teamMode: input.teamMode,
    scoreA: null,
    scoreB: null,
    players: {},
    votes: {},
    createdAt: serverTimestamp(),
  });
  if (input.iPlay) await rsvp(u, ref.id, "in", ctx);
  return ref.id;
}

type Players = Record<string, Player>;

/** Reparte a todos los confirmados en equipos parejos (modo "la app equilibra"). */
function rebalance(players: Players, format: number, ctx: TeamCtx) {
  const ins = Object.entries(players).filter(([, p]) => p.status === "in");
  const assignments = balanceTeams(
    ins.map(([uid]) => ({
      userId: uid,
      score: playerScore(ctx.members[uid]?.rating ?? 3, ctx.mvps[uid] ?? 0),
      position: ctx.members[uid]?.position ?? "ANY",
    })),
    format,
  );
  for (const a of assignments) {
    players[a.userId] = { ...players[a.userId], team: a.team, slot: a.slot };
  }
}

/** Ubica al jugador en el equipo con menos gente, en su posición preferida si está libre (modo libre). */
function autoPlace(players: Players, uid: string, format: number, ctx: TeamCtx) {
  const others = Object.entries(players).filter(([id, p]) => id !== uid && p.status === "in");
  const countA = others.filter(([, p]) => p.team === "A").length;
  const countB = others.filter(([, p]) => p.team === "B").length;
  const team = countA <= countB ? "A" : "B";
  const taken = others.filter(([, p]) => p.team === team && p.slot !== null).map(([, p]) => p.slot as number);
  const slot = firstFreeSlot(format, taken, ctx.members[uid]?.position ?? "ANY");
  players[uid] = { ...players[uid], team, slot };
}

export async function rsvp(u: User, matchId: string, want: "in" | "out", ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) === "finished") return;
    const players: Players = { ...(m.players ?? {}) };
    const prev = players[u.uid];
    const capacity = m.format * 2;
    const confirmed = Object.values(players).filter((p) => p.status === "in").length;
    const name = ctx.members[u.uid]?.name || displayName(u);

    if (want === "in") {
      if (prev?.status === "in" || prev?.status === "waitlist") return;
      const status = confirmed >= capacity ? "waitlist" : "in";
      players[u.uid] = { name, status, team: null, slot: null, paid: prev?.paid ?? false, at: Date.now() };
      if (status === "in") {
        if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
        else autoPlace(players, u.uid, m.format, ctx);
      }
    } else {
      players[u.uid] = { name, status: "out", team: null, slot: null, paid: prev?.paid ?? false, at: Date.now() };
      if (prev?.status === "in") {
        // Se liberó un cupo: sube el primero de la lista de espera
        const next = Object.entries(players)
          .filter(([, p]) => p.status === "waitlist")
          .sort((a, b) => a[1].at - b[1].at)[0];
        if (next) {
          players[next[0]] = { ...next[1], status: "in" };
          if (m.teamMode !== "balanced") autoPlace(players, next[0], m.format, ctx);
        }
        if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
      }
    }
    tx.update(ref, { players });
  });
}

/** Modo libre: el jugador toma un puesto vacío de la cancha. */
export async function takeSlot(u: User, matchId: string, team: "A" | "B", slot: number) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const m = snap.data() as Match;
    if (m.teamMode !== "free" || slot < 0 || slot >= formationSlots(m.format).length) return;
    const me = m.players?.[u.uid];
    if (me?.status !== "in") return;
    const occupied = Object.values(m.players).some((p) => p.status === "in" && p.team === team && p.slot === slot);
    if (occupied) return;
    tx.update(ref, { [`players.${u.uid}.team`]: team, [`players.${u.uid}.slot`]: slot });
  });
}

export async function setTeamMode(matchId: string, mode: "free" | "balanced", ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const m = (await tx.get(ref)).data() as Match;
    const players: Players = { ...(m.players ?? {}) };
    if (mode === "balanced") rebalance(players, m.format, ctx);
    tx.update(ref, { teamMode: mode, players });
  });
}

export async function reshuffle(matchId: string, ctx: TeamCtx) {
  return setTeamMode(matchId, "balanced", ctx);
}

export async function togglePaid(matchId: string, uid: string, paid: boolean) {
  await updateDoc(doc(db, "matches", matchId), { [`players.${uid}.paid`]: paid });
}

export async function setScore(matchId: string, a: number, b: number) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) throw new Error("Resultado inválido");
  await updateDoc(doc(db, "matches", matchId), { scoreA: a, scoreB: b });
}

export async function voteMvp(u: User, m: Match, votedUid: string) {
  if (votedUid === u.uid) return;
  if (m.players?.[u.uid]?.status !== "in" || m.players?.[votedUid]?.status !== "in") return;
  await updateDoc(doc(db, "matches", m.id), { [`votes.${u.uid}`]: votedUid });
}

export async function removeVote(u: User, matchId: string) {
  await updateDoc(doc(db, "matches", matchId), { [`votes.${u.uid}`]: deleteField() });
}

export async function deleteMatch(matchId: string) {
  await deleteDoc(doc(db, "matches", matchId));
}
