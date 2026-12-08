"use client";

import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { deleteObject, getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { db, storage } from "./firebase";
import type { Match, MatchPhoto, Member, Player, Position, Profile } from "./model";
import { GUEST_RATING, matchState, PENALTY_OPEN_MS, playerScore, startMs, waitlistOrder } from "./model";
import { balanceTeams, firstFreeSlot, placeInSlots } from "./teams";
import { formationSlots, FORMATS } from "./formations";
import { localInputToIso } from "./time";

export const displayName = (u: User) => u.displayName || u.email?.split("@")[0] || "Jugador";

// ───────────────────────── Perfil ─────────────────────────

/** Crea el documento del usuario la primera vez (sin apodo: eso lo elige en el primer paso). */
export async function ensureUserDoc(u: User) {
  const ref = doc(db, "users", u.uid);
  const snap = await getDoc(ref);
  const google = u.photoURL ?? null;
  if (!snap.exists()) {
    await setDoc(ref, { nickname: "", positions: [], photoURL: google, googlePhotoURL: google, email: u.email ?? null, createdAt: serverTimestamp() });
  } else if (snap.data().googlePhotoURL !== google) {
    await updateDoc(ref, { googlePhotoURL: google });
  }
}

const memberFields = (p: Profile) => ({ name: p.nickname, photoURL: p.photoURL ?? null, position: p.positions[0] ?? "ANY" });

/** Guarda apodo, posiciones y foto, y los copia a todos mis grupos y a mis próximas pichangas. */
export async function saveProfile(u: User, p: Profile) {
  const nickname = p.nickname.trim();
  if (nickname.length < 2) throw new Error("Tu apodo debe tener al menos 2 letras.");
  if (nickname.length > 20) throw new Error("Tu apodo puede tener hasta 20 letras.");
  const profile: Profile = { ...p, nickname };
  await setDoc(doc(db, "users", u.uid), { nickname, positions: profile.positions, photoURL: profile.photoURL ?? null }, { merge: true });

  const groups = await getDocs(query(collection(db, "groups"), where("memberIds", "array-contains", u.uid)));
  const batch = writeBatch(db);
  groups.forEach((g) => batch.update(doc(db, "groups", g.id, "members", u.uid), memberFields(profile)));
  const ids = groups.docs.map((g) => g.id);
  for (let i = 0; i < ids.length; i += 30) {
    const ms = await getDocs(query(collection(db, "matches"), where("groupId", "in", ids.slice(i, i + 30))));
    ms.forEach((m) => {
      const data = m.data() as Match;
      if (data.players?.[u.uid] && matchState({ ...data, id: m.id }) !== "finished") {
        batch.update(m.ref, { [`players.${u.uid}.name`]: nickname, [`players.${u.uid}.photo`]: profile.photoURL ?? null });
      }
    });
  }
  await batch.commit();
}

/** Límite de las reglas de Storage (storage.rules). */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

/** Carga cualquier foto (también las grandes del celular) en un formato que el canvas pueda dibujar. */
async function loadImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Respaldo para navegadores que no decodifican el archivo con createImageBitmap
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error("No pudimos leer esa imagen. Prueba con otra foto (JPG o PNG).");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/**
 * Comprime la foto en el celular antes de subirla: la recorta cuadrada, la reduce y baja la calidad
 * hasta que pese menos que el límite. El usuario puede elegir una foto de cualquier tamaño.
 */
export async function compressAvatar(file: File, maxBytes = AVATAR_MAX_BYTES): Promise<Blob> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Elige una imagen.");
  const img = await loadImage(file);
  const iw = "naturalWidth" in img ? img.naturalWidth : img.width;
  const ih = "naturalHeight" in img ? img.naturalHeight : img.height;
  const side = Math.min(iw, ih); // recorte cuadrado centrado
  const sx = (iw - side) / 2;
  const sy = (ih - side) / 2;

  // Se ve en discos de ~50 px: 512 px sobra; si aún pesa mucho, se achica y se baja la calidad
  for (const size of [512, 384, 256, 160]) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = Math.min(size, side);
    const c = canvas.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(img, sx, sy, side, side, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
      if (blob && blob.size < maxBytes) return blob;
    }
  }
  throw new Error("No pudimos achicar esa imagen. Prueba con otra foto.");
}

/** Comprime una foto (ej. captura del Yape) sin recortarla: lado mayor hasta 1600 px y menos de 2 MB. */
export async function compressPhoto(file: File, maxBytes = AVATAR_MAX_BYTES): Promise<Blob> {
  if (file.type && !file.type.startsWith("image/")) throw new Error("Elige una imagen.");
  const img = await loadImage(file);
  const iw = "naturalWidth" in img ? img.naturalWidth : img.width;
  const ih = "naturalHeight" in img ? img.naturalHeight : img.height;
  for (const maxSide of [1600, 1200, 900, 600]) {
    const scale = Math.min(1, maxSide / Math.max(iw, ih));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(iw * scale);
    canvas.height = Math.round(ih * scale);
    const c = canvas.getContext("2d")!;
    c.imageSmoothingQuality = "high";
    c.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
      if (blob && blob.size < maxBytes) return blob;
    }
  }
  throw new Error("No pudimos achicar esa imagen. Prueba con otra foto.");
}

/** Sube la foto de perfil ya comprimida y devuelve su URL pública. */
export async function uploadAvatar(u: User, file: File): Promise<string> {
  const blob = await compressAvatar(file);
  const r = storageRef(storage, `avatars/${u.uid}.jpg`);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return `${await getDownloadURL(r)}&v=${Date.now()}`;
}

// ───────────────────────── Grupos ─────────────────────────

function newCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

export async function createGroup(u: User, profile: Profile, name: string) {
  name = name.trim();
  if (name.length < 2) throw new Error("Ponle un nombre al grupo.");
  let code = newCode();
  while ((await getDoc(doc(db, "groupCodes", code))).exists()) code = newCode();
  const gref = doc(collection(db, "groups"));
  const batch = writeBatch(db);
  batch.set(gref, { name, code, createdBy: u.uid, memberIds: [u.uid], adminIds: [u.uid], createdAt: serverTimestamp() });
  batch.set(doc(db, "groupCodes", code), { groupId: gref.id, name });
  batch.set(doc(db, "groups", gref.id, "members", u.uid), { ...memberFields(profile), rating: 3, joinedAt: serverTimestamp() });
  await batch.commit();
  return gref.id;
}

export async function lookupCode(code: string) {
  const snap = await getDoc(doc(db, "groupCodes", code.trim().toUpperCase()));
  return snap.exists() ? (snap.data() as { groupId: string; name: string }) : null;
}

export async function joinGroup(u: User, profile: Profile, code: string) {
  const info = await lookupCode(code);
  if (!info) throw new Error("No existe un grupo con ese código.");
  const batch = writeBatch(db);
  batch.update(doc(db, "groups", info.groupId), { memberIds: arrayUnion(u.uid) });
  batch.set(
    doc(db, "groups", info.groupId, "members", u.uid),
    { ...memberFields(profile), rating: 3, joinedAt: serverTimestamp() },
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

/** Nivel, posición y MVPs para armar equipos. Los invitados traen su posición y nivel 3 fijo. */
function traitsOf(players: Players, uid: string, ctx: TeamCtx) {
  const p = players[uid];
  if (p?.guestOf) return { rating: p.rating ?? GUEST_RATING, position: p.position ?? "ANY", mvps: 0 };
  return { rating: ctx.members[uid]?.rating ?? 3, position: ctx.members[uid]?.position ?? "ANY", mvps: ctx.mvps[uid] ?? 0 };
}

/** Reparte a todos los confirmados en equipos parejos (modo "la app equilibra"). */
function rebalance(players: Players, format: number, ctx: TeamCtx) {
  const ins = Object.entries(players).filter(([, p]) => p.status === "in");
  const assignments = balanceTeams(
    ins.map(([uid]) => {
      const t = traitsOf(players, uid, ctx);
      return { userId: uid, score: playerScore(t.rating, t.mvps), position: t.position };
    }),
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
  const slot = firstFreeSlot(format, taken, traitsOf(players, uid, ctx).position);
  players[uid] = { ...players[uid], team, slot };
}

/** Puede entrar alguien castigado: solo si queda cupo a 3 horas (o menos) del partido. */
const penaltyOpen = (m: Match) => startMs(m) - Date.now() <= PENALTY_OPEN_MS;

export async function rsvp(u: User, matchId: string, want: "in" | "out", ctx: TeamCtx, penalized = false) {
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
    const photo = ctx.members[u.uid]?.photoURL ?? null;

    if (want === "in") {
      if (prev?.status === "in" || prev?.status === "waitlist") return;
      // Castigado por una falta: espera aunque haya cupo, salvo que falten 3 horas o menos
      const status = confirmed >= capacity || (penalized && !penaltyOpen(m)) ? "waitlist" : "in";
      players[u.uid] = { name, photo, status, team: null, slot: null, paid: prev?.paid ?? false, at: Date.now(), ...(penalized ? { penalty: true } : {}) };
      if (status === "in") {
        if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
        else autoPlace(players, u.uid, m.format, ctx);
      }
    } else {
      players[u.uid] = { name, photo, status: "out", team: null, slot: null, paid: prev?.paid ?? false, at: Date.now() };
      if (prev?.status === "in") fillFreedSpot(players, m, ctx);
    }
    tx.update(ref, { players });
  });
}

/** Se liberó un cupo: sube el primero de la lista de espera (y se reacomodan los equipos si toca). */
function fillFreedSpot(players: Players, m: Match, ctx: TeamCtx) {
  const next = Object.entries(players)
    .filter(([, p]) => p.status === "waitlist" && (!p.penalty || penaltyOpen(m)))
    .sort((a, b) => waitlistOrder(a[1], b[1]))[0];
  if (next) {
    players[next[0]] = { ...next[1], status: "in" };
    if (m.teamMode !== "balanced") autoPlace(players, next[0], m.format, ctx);
  }
  if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
}

/**
 * El organizador (o un admin) anota a un miembro que no respondió o que dijo que no iba.
 * Cuenta igual que si él mismo hubiera tocado «Voy»: entra con la hora de ahora y, si ya está lleno,
 * va al final de la lista de espera. Queda marcado quién lo anotó (para avisarle).
 */
export async function addPlayer(by: User, matchId: string, uid: string, ctx: TeamCtx, penalized = false) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) !== "upcoming") throw new Error("La pichanga ya empezó.");
    const players: Players = { ...(m.players ?? {}) };
    const prev = players[uid];
    if (prev?.status === "in" || prev?.status === "waitlist") return;
    const member = ctx.members[uid];
    if (!member) throw new Error("Esa persona ya no está en el grupo.");
    const confirmed = Object.values(players).filter((p) => p.status === "in").length;
    const status = confirmed >= m.format * 2 || (penalized && !penaltyOpen(m)) ? "waitlist" : "in";
    players[uid] = {
      name: member.name, photo: member.photoURL ?? null, status, team: null, slot: null, paid: prev?.paid ?? false, at: Date.now(), addedBy: by.uid,
      ...(penalized ? { penalty: true } : {}),
    };
    if (status === "in") {
      if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
      else autoPlace(players, uid, m.format, ctx);
    }
    tx.update(ref, { players });
  });
}

/**
 * El organizador (o un admin) baja a un jugador: pasa a «No van», queda marcado quién lo bajó
 * (para el aviso) y entra el primero de la lista de espera. Si ya había pagado, se conserva la marca.
 */
export async function removePlayer(by: User, matchId: string, uid: string, ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) === "finished") throw new Error("La pichanga ya terminó.");
    const players: Players = { ...(m.players ?? {}) };
    const prev = players[uid];
    if (!prev || prev.status === "out") return;
    players[uid] = { ...prev, status: "out", team: null, slot: null, at: Date.now(), removedBy: by.uid };
    if (prev.status === "in") fillFreedSpot(players, m, ctx);
    tx.update(ref, { players });
  });
}

/**
 * Mover a un jugador a un puesto de la cancha.
 * - Cada jugador (modo libre) se mueve a sí mismo o a sus invitados, solo a un puesto vacío.
 * - Quien creó la pichanga puede mover a cualquiera (también invitados ajenos) y en cualquier modo.
 *   Si el puesto está ocupado, los dos intercambian lugares (así se puede ordenar aunque esté completa).
 *   Si los equipos los armaba la app, pasan a «cada uno elige» para que el cambio no se pierda
 *   con la siguiente confirmación.
 */
export async function takeSlot(u: User, matchId: string, team: "A" | "B", slot: number, who: string = u.uid) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) !== "upcoming") throw new Error("La pichanga ya empezó.");
    if (slot < 0 || slot >= formationSlots(m.format).length) return;
    const organizer = m.createdBy === u.uid;
    const p = m.players?.[who];
    if (p?.status !== "in") return;
    if (!organizer) {
      if (m.teamMode !== "free") throw new Error("Los equipos los está armando la app.");
      if (who !== u.uid && p.guestOf !== u.uid) throw new Error("Solo el organizador puede mover a otros jugadores.");
    }
    if (p.team === team && p.slot === slot) return;
    const other = Object.entries(m.players).find(([id, q]) => id !== who && q.status === "in" && q.team === team && q.slot === slot);
    if (other && !organizer) throw new Error("Ese puesto ya está ocupado.");
    const update: Record<string, unknown> = { [`players.${who}.team`]: team, [`players.${who}.slot`]: slot };
    if (other) {
      // Intercambio: el que estaba ahí pasa al lugar que deja el otro
      update[`players.${other[0]}.team`] = p.team ?? null;
      update[`players.${other[0]}.slot`] = p.slot ?? null;
    }
    if (m.teamMode !== "free") {
      update.teamMode = "free";
      update.undoLayout = null;
    }
    tx.update(ref, update);
  });
}

// ───────────────────────── Invitados ─────────────────────────

const GUEST_POSITIONS: Position[] = ["GK", "DEF", "MID", "FWD", "ANY"];

/**
 * «Llevo un invitado»: anota a alguien que no es del grupo y solo existe en esta pichanga.
 * Ocupa un cupo como cualquiera (si está lleno, va a la lista de espera por orden de llegada),
 * juega con nivel 3 y la posición que marcó quien lo trae. No hace falta que el miembro vaya.
 */
export async function addGuest(u: User, matchId: string, input: { name: string; position: Position }, ctx: TeamCtx) {
  const name = input.name.trim().replace(/\s+/g, " ");
  if (name.length < 2) throw new Error("Ponle un nombre a tu invitado.");
  if (name.length > 20) throw new Error("El nombre puede tener hasta 20 letras.");
  const position = GUEST_POSITIONS.includes(input.position) ? input.position : "ANY";
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) !== "upcoming") throw new Error("La pichanga ya empezó.");
    const players: Players = { ...(m.players ?? {}) };
    const mine = Object.values(players).filter((p) => p.guestOf === u.uid && p.status !== "out");
    if (mine.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new Error(`${name} ya está anotado.`);
    const confirmed = Object.values(players).filter((p) => p.status === "in").length;
    const status = confirmed >= m.format * 2 ? "waitlist" : "in";
    const id = `g_${u.uid}_${Date.now().toString(36)}`;
    players[id] = { name, photo: null, status, team: null, slot: null, paid: false, at: Date.now(), guestOf: u.uid, position, rating: GUEST_RATING };
    if (status === "in") {
      if (m.teamMode === "balanced") rebalance(players, m.format, ctx);
      else autoPlace(players, id, m.format, ctx);
    }
    tx.update(ref, { players });
  });
}

/** Quien trajo al invitado lo baja (sale de la lista y entra el primero en espera). */
export async function dropGuest(u: User, matchId: string, guestId: string, ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error("Pichanga no encontrada");
    const m = { id: snap.id, ...snap.data() } as Match;
    if (matchState(m) === "finished") throw new Error("La pichanga ya terminó.");
    const players: Players = { ...(m.players ?? {}) };
    const prev = players[guestId];
    if (!prev || prev.status === "out") return;
    if (prev.guestOf !== u.uid) throw new Error("Solo quien lo trajo puede bajar a su invitado.");
    players[guestId] = { ...prev, status: "out", team: null, slot: null, at: Date.now() };
    if (prev.status === "in") fillFreedSpot(players, m, ctx);
    tx.update(ref, { players });
  });
}

export async function setTeamMode(matchId: string, mode: "free" | "balanced", ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const m = (await tx.get(ref)).data() as Match;
    const players: Players = { ...(m.players ?? {}) };
    const update: Record<string, unknown> = { teamMode: mode, players };
    if (mode === "balanced") {
      // Guardar la alineación que eligieron los jugadores, para poder deshacer
      if (m.teamMode === "free") {
        update.undoLayout = Object.fromEntries(
          Object.entries(players)
            .filter(([, p]) => p.status === "in")
            .map(([uid, p]) => [uid, { team: p.team, slot: p.slot }]),
        );
      }
      rebalance(players, m.format, ctx);
    } else {
      update.undoLayout = null;
    }
    tx.update(ref, update);
  });
}

export async function reshuffle(matchId: string, ctx: TeamCtx) {
  return setTeamMode(matchId, "balanced", ctx);
}

/** Deshace "La app equilibra": vuelve a la alineación que habían elegido los jugadores. */
export async function undoBalance(matchId: string, ctx: TeamCtx) {
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const m = (await tx.get(ref)).data() as Match;
    const layout = m.undoLayout ?? {};
    const players: Players = { ...(m.players ?? {}) };
    const slots = formationSlots(m.format).length;
    const taken = new Set<string>();
    const pending: string[] = [];
    const ins = Object.entries(players)
      .filter(([, p]) => p.status === "in")
      .sort((a, b) => a[1].at - b[1].at);
    for (const [uid] of ins) {
      const prev = layout[uid];
      const key = prev && prev.team && prev.slot !== null && prev.slot < slots ? `${prev.team}${prev.slot}` : null;
      if (key && !taken.has(key)) {
        taken.add(key);
        players[uid] = { ...players[uid], team: prev.team, slot: prev.slot };
      } else {
        players[uid] = { ...players[uid], team: null, slot: null };
        pending.push(uid);
      }
    }
    // Los que confirmaron después del equilibrado van al equipo con menos gente
    for (const uid of pending) autoPlace(players, uid, m.format, ctx);
    tx.update(ref, { teamMode: "free", players, undoLayout: null });
  });
}

/**
 * Cambia el formato de una pichanga ya creada (ej. 7v7 → 8v8 si se suman jugadores).
 * - Subir: los primeros de la lista de espera entran a los cupos nuevos.
 * - Bajar: solo si los confirmados entran en el nuevo formato (ej. 14 confirmados → hasta 7v7).
 * Después se reacomodan los puestos en la nueva formación.
 */
export async function changeFormat(matchId: string, format: number, ctx: TeamCtx) {
  if (!FORMATS.includes(format as (typeof FORMATS)[number])) throw new Error("Formato inválido.");
  const ref = doc(db, "matches", matchId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const m = { id: snap.id, ...snap.data() } as Match;
    if (m.format === format) return;
    const players: Players = { ...(m.players ?? {}) };
    const confirmed = Object.values(players).filter((p) => p.status === "in").length;
    const capacity = format * 2;
    if (confirmed > capacity) {
      throw new Error(
        `Hay ${confirmed} confirmados y un ${format}v${format} admite ${capacity}. Para bajar de formato tienen que bajarse ${confirmed - capacity} primero.`,
      );
    }
    // Cupos nuevos: sube la lista de espera en orden de llegada
    const waiting = Object.entries(players)
      .filter(([, p]) => p.status === "waitlist")
      .sort((a, b) => a[1].at - b[1].at)
      .slice(0, capacity - confirmed);
    for (const [uid, p] of waiting) players[uid] = { ...p, status: "in", team: null, slot: null };

    if (m.teamMode === "balanced") {
      rebalance(players, format, ctx);
    } else {
      // Modo libre: cada uno conserva su equipo y, en lo posible, su rol (arquero, defensa…)
      const oldSlots = formationSlots(m.format);
      const ins = Object.entries(players)
        .filter(([, p]) => p.status === "in")
        .sort((a, b) => a[1].at - b[1].at);
      const teams: Record<"A" | "B", [string, Player][]> = { A: [], B: [] };
      const loose: [string, Player][] = [];
      for (const e of ins) (e[1].team ? teams[e[1].team] : loose).push(e);
      // Si un equipo quedó con más jugadores que el nuevo formato, los últimos en llegar pasan al otro
      for (const t of ["A", "B"] as const) while (teams[t].length > format) loose.push(teams[t].pop()!);
      for (const e of loose) (teams.A.length <= teams.B.length ? teams.A : teams.B).push(e);
      for (const t of ["A", "B"] as const) {
        const placed = placeInSlots(
          teams[t].map(([uid, p]) => ({
            userId: uid,
            score: 0,
            position: p.team === t && p.slot !== null ? (oldSlots[p.slot]?.role ?? "ANY") : traitsOf(players, uid, ctx).position,
          })),
          t,
          format,
        );
        for (const a of placed) players[a.userId] = { ...players[a.userId], team: a.team, slot: a.slot };
      }
    }
    // Si el nombre era el automático ("Pichanga 7v7"), se actualiza con el nuevo formato
    const title = /^Pichanga \d+v\d+$/.test(m.title) ? `Pichanga ${format}v${format}` : m.title;
    tx.update(ref, { format, players, title });
  });
}

/** Marca la cancha como pagada, con a quién yapear y la foto del comprobante (opcional). */
export async function setFieldPayment(
  u: User,
  matchId: string,
  input: { number: string; name: string; receipt?: File | null; keepReceipt?: string | null },
) {
  const number = input.number.replace(/\D/g, "");
  if (number.length < 9) throw new Error("Pon el número de celular al que se yapea (9 dígitos).");
  let receiptURL = input.keepReceipt ?? null;
  if (input.receipt) {
    const blob = await compressPhoto(input.receipt);
    const r = storageRef(storage, `receipts/${u.uid}/${matchId}.jpg`);
    await uploadBytes(r, blob, { contentType: "image/jpeg" });
    receiptURL = `${await getDownloadURL(r)}&v=${Date.now()}`;
  }
  const ref = doc(db, "matches", matchId);
  const wasPaid = (await getDoc(ref)).data()?.fieldPaid === true;
  await updateDoc(ref, {
    fieldPaid: true,
    yape: { number, name: input.name.trim() },
    receiptURL,
    fieldPaidBy: u.uid,
    // Desde aquí se cuentan los recordatorios de cuota (cada 12 h)
    ...(wasPaid ? {} : { fieldPaidAt: serverTimestamp() }),
  });
}

export async function unsetFieldPaid(matchId: string) {
  await updateDoc(doc(db, "matches", matchId), { fieldPaid: false, fieldPaidAt: null });
}

export async function togglePaid(matchId: string, uid: string, paid: boolean) {
  await updateDoc(doc(db, "matches", matchId), { [`players.${uid}.paid`]: paid });
}

export async function setScore(matchId: string, a: number, b: number) {
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) throw new Error("Resultado inválido");
  await updateDoc(doc(db, "matches", matchId), { scoreA: a, scoreB: b });
}

/** Goles de un jugador en una pichanga (0 lo borra). Solo quien organiza o un admin. */
export async function setGoals(matchId: string, uid: string, goals: number) {
  const n = Math.max(0, Math.min(30, Math.round(goals)));
  await updateDoc(doc(db, "matches", matchId), { [`goals.${uid}`]: n > 0 ? n : deleteField() });
}

// ───────────────────────── Fotos de la pichanga ─────────────────────────

/** Sube una foto (comprimida en el celular) a la pichanga. Solo quienes jugaron. */
export async function uploadMatchPhoto(u: User, m: Match, file: File, byName: string) {
  if (m.players?.[u.uid]?.status !== "in") throw new Error("Solo los que jugaron pueden subir fotos.");
  const blob = await compressPhoto(file, 2.5 * 1024 * 1024);
  const path = `matchPhotos/${m.id}/${u.uid}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const r = storageRef(storage, path);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  const url = await getDownloadURL(r);
  await addDoc(collection(db, "matches", m.id, "photos"), { url, path, by: u.uid, byName, at: Date.now() });
}

export async function deleteMatchPhoto(u: User, matchId: string, photo: MatchPhoto) {
  await deleteDoc(doc(db, "matches", matchId, "photos", photo.id));
  // El archivo solo lo puede borrar quien lo subió; si lo borra el organizador queda solo el archivo
  if (photo.by === u.uid) await deleteObject(storageRef(storage, photo.path)).catch(() => null);
}

/** Marcar (o perdonar) que un jugador confirmado no fue. Solo quien organiza o un admin, al terminar. */
export async function setNoShow(by: User, matchId: string, uid: string, noShow: boolean) {
  await updateDoc(
    doc(db, "matches", matchId),
    noShow
      ? { [`players.${uid}.noShow`]: true, [`players.${uid}.noShowBy`]: by.uid, [`votes.${uid}`]: deleteField(), [`goals.${uid}`]: deleteField() }
      : { [`players.${uid}.noShow`]: deleteField(), [`players.${uid}.noShowBy`]: deleteField() },
  );
}

export async function voteMvp(u: User, m: Match, votedUid: string) {
  if (votedUid === u.uid) return;
  if (m.players?.[u.uid]?.noShow || m.players?.[votedUid]?.noShow) return;
  if (m.players?.[u.uid]?.status !== "in" || m.players?.[votedUid]?.status !== "in") return;
  await updateDoc(doc(db, "matches", m.id), { [`votes.${u.uid}`]: votedUid });
}

export async function removeVote(u: User, matchId: string) {
  await updateDoc(doc(db, "matches", matchId), { [`votes.${u.uid}`]: deleteField() });
}

/** Cambia nombre, fecha/hora o cancha (solo quien organiza). */
export async function updateMatchDetails(
  matchId: string,
  input: { title: string; startsAt: string; location: string; mapsUrl: string },
) {
  if (!input.location.trim()) throw new Error("¿Dónde se juega?");
  let iso: string;
  try {
    iso = localInputToIso(input.startsAt);
  } catch {
    throw new Error("Pon fecha y hora.");
  }
  await updateDoc(doc(db, "matches", matchId), {
    title: input.title.trim() || "Pichanga",
    startsAt: Timestamp.fromDate(new Date(iso)),
    location: input.location.trim(),
    mapsUrl: input.mapsUrl.trim() || null,
  });
}

export async function deleteMatch(matchId: string) {
  await deleteDoc(doc(db, "matches", matchId));
}
