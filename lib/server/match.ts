import type { Timestamp } from "firebase-admin/firestore";
import { fmtDate } from "../time";
import { soles } from "../util";

type P = { name: string; status: "in" | "waitlist" | "out"; paid?: boolean };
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
  yape?: { number: string; name: string } | null;
  notified?: Record<string, number>;
  createdAt?: Timestamp;
};

export const uidsWith = (m: ServerMatch, status: P["status"]) =>
  Object.entries(m.players ?? {})
    .filter(([, p]) => p.status === status)
    .map(([u]) => u);

export const when = (m: ServerMatch) => fmtDate(m.startsAt.toDate());
export const hour = (m: ServerMatch) => fmtDate(m.startsAt.toDate(), { weekday: undefined, day: undefined, month: undefined });
export const url = (m: ServerMatch) => `/matches/${m.id}`;
export const cuota = (m: ServerMatch) => (m.priceTotal ? soles(m.priceTotal / (m.format * 2)) : null);
export const yapeLine = (m: ServerMatch) => {
  if (!m.yape) return "";
  const c = cuota(m);
  return `Yapea ${c ?? "tu cuota"} a ${m.yape.name || "quien organiza"} (${m.yape.number}).`;
};
