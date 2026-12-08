import type { Timestamp } from "firebase-admin/firestore";
import { fmtDate } from "../time";
import { soles } from "../util";

type P = {
  name: string; status: "in" | "waitlist" | "out"; paid?: boolean; team?: "A" | "B" | null; slot?: number | null; removedBy?: string; addedBy?: string; at?: number; guestOf?: string;
  noShow?: boolean; penalty?: boolean;
};
export type ServerMatch = {
  id: string;
  groupId: string;
  groupName: string;
  createdBy: string;
  title: string;
  format: number;
  location: string;
  startsAt: Timestamp;
  priceTotal: number | null;
  players: Record<string, P>;
  votes: Record<string, string>;
  fieldPaid?: boolean;
  fieldPaidAt?: Timestamp | null;
  yape?: { number: string; name: string } | null;
  teamMode?: "free" | "balanced";
  scoreA?: number | null;
  scoreB?: number | null;
  /** Solo lo escribe el servidor: avisos ya enviados + la última foto de la lista y de fecha/lugar */
  notified?: Record<string, unknown> & {
    roster?: Record<string, P["status"]>;
    details?: { at: number; location: string };
  };
  createdAt?: Timestamp;
};

export const uidsWith = (m: ServerMatch, status: P["status"]) =>
  Object.entries(m.players ?? {})
    // Los que faltaron (confirmados pero no fueron) no cuentan como «in» para los avisos de después
    .filter(([, p]) => p.status === status && !(status === "in" && p.noShow))
    .map(([u]) => u);

/** Los invitados no tienen cuenta: sus avisos van a quien los trajo. */
export const isGuestId = (m: ServerMatch, u: string) => !!m.players?.[u]?.guestOf;
export const withoutGuests = (m: ServerMatch, uids: string[]) => uids.filter((u) => !isGuestId(m, u));

export const when = (m: ServerMatch) => fmtDate(m.startsAt.toDate());
export const hour = (m: ServerMatch) => fmtDate(m.startsAt.toDate(), { weekday: undefined, day: undefined, month: undefined });
export const url = (m: ServerMatch) => `/matches/${m.id}`;
export const cuota = (m: ServerMatch) => (m.priceTotal ? soles(m.priceTotal / (m.format * 2)) : null);
export const yapeLine = (m: ServerMatch) => {
  if (!m.yape) return "";
  const c = cuota(m);
  return `Yapea ${c ?? "tu cuota"} a ${m.yape.name || "quien organiza"} (${m.yape.number}).`;
};

export const firstName = (n: string) => n.trim().split(/\s+/)[0] || n;

/** Equipo A = Blancos, B = Azules (igual que en la app). */
export const teamName = (t: "A" | "B") => (t === "A" ? "Blancos" : "Azules");

/** MVP por votos (empate → uid alfabético, igual que en la app). */
export function mvpOf(m: ServerMatch): { uid: string; votes: number } | null {
  const count: Record<string, number> = {};
  for (const [voter, v] of Object.entries(m.votes ?? {}))
    if (!m.players?.[voter]?.noShow && !m.players?.[v]?.noShow) count[v] = (count[v] ?? 0) + 1;
  const top = Object.entries(count).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return top ? { uid: top[0], votes: top[1] } : null;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
