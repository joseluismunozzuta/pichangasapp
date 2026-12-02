"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { auth, db } from "./firebase";
import type { Group, Match, Member } from "./model";
import { matchState, mvpWinner, startMs } from "./model";
import type { TeamCtx } from "./data";

// ───────── Sesión ─────────
const AuthCtx = createContext<{ user: User | null; loading: boolean }>({ user: null, loading: true });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{ user: User | null; loading: boolean }>({ user: null, loading: true });
  useEffect(() => onAuthStateChanged(auth, (user) => setState({ user, loading: false })), []);
  return <AuthCtx.Provider value={state}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);

// ───────── Lecturas en vivo ─────────
type Live<T> = { data: T; loading: boolean; error: string | null };

function useLive<T>(subscribe: ((set: (v: T) => void, fail: (e: Error) => void) => () => void) | null, initial: T, deps: unknown[]): Live<T> {
  const [state, setState] = useState<Live<T>>({ data: initial, loading: true, error: null });
  useEffect(() => {
    if (!subscribe) {
      setState({ data: initial, loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return subscribe(
      (data) => setState({ data, loading: false, error: null }),
      (e) => setState({ data: initial, loading: false, error: e.message }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

export function useMyGroups(uid: string | undefined) {
  return useLive<Group[]>(
    uid
      ? (set, fail) =>
          onSnapshot(
            query(collection(db, "groups"), where("memberIds", "array-contains", uid)),
            (s) => set(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Group).sort((a, b) => a.name.localeCompare(b.name))),
            fail,
          )
      : null,
    [],
    [uid],
  );
}

export function useGroup(id: string | undefined, uid: string | undefined) {
  return useLive<Group | null>(
    id && uid
      ? (set, fail) =>
          onSnapshot(
            doc(db, "groups", id),
            (s) => set(s.exists() ? ({ id: s.id, ...s.data() } as Group) : null),
            // Sin permiso = no eres miembro
            (e) => (e.message.includes("permission") ? set(null) : fail(e)),
          )
      : null,
    null,
    [id, uid],
  );
}

export function useMembers(groupId: string | undefined, enabled = true) {
  return useLive<Member[]>(
    groupId && enabled
      ? (set, fail) =>
          onSnapshot(
            collection(db, "groups", groupId, "members"),
            (s) => set(s.docs.map((d) => ({ uid: d.id, rating: 3, position: "ANY", ...d.data() }) as Member)),
            fail,
          )
      : null,
    [],
    [groupId, enabled],
  );
}

const toMatches = (docs: { id: string; data: () => unknown }[]) =>
  docs.map((d) => ({ id: d.id, players: {}, votes: {}, ...(d.data() as object) }) as Match).sort((a, b) => startMs(a) - startMs(b));

export function useGroupMatches(groupId: string | undefined, enabled = true) {
  return useLive<Match[]>(
    groupId && enabled
      ? (set, fail) => onSnapshot(query(collection(db, "matches"), where("groupId", "==", groupId)), (s) => set(toMatches(s.docs)), fail)
      : null,
    [],
    [groupId, enabled],
  );
}

/** Próximas pichangas de todos mis grupos (Firestore permite hasta 30 grupos en un "in"). */
export function useUpcoming(groupIds: string[]) {
  const key = groupIds.slice().sort().join(",");
  return useLive<Match[]>(
    groupIds.length
      ? (set, fail) =>
          onSnapshot(
            query(collection(db, "matches"), where("groupId", "in", groupIds.slice(0, 30))),
            (s) => set(toMatches(s.docs).filter((m) => startMs(m) > Date.now() - 24 * 36e5)),
            fail,
          )
      : null,
    [],
    [key],
  );
}

export function useMatch(id: string) {
  return useLive<Match | null>(
    (set, fail) =>
      onSnapshot(doc(db, "matches", id), (s) => set(s.exists() ? ({ id: s.id, players: {}, votes: {}, ...s.data() } as Match) : null), fail),
    null,
    [id],
  );
}

// ───────── Estadísticas del grupo ─────────
export type MemberStats = Member & { isAdmin: boolean; mvps: number; played: number; streak: number };

export function useGroupStats(group: Group | null, members: Member[], matches: Match[]) {
  return useMemo(() => {
    const past = matches.filter((m) => matchState(m) === "finished");
    const mvps: Record<string, number> = {};
    const played: Record<string, number> = {};
    for (const m of past) {
      const w = mvpWinner(m);
      if (w) mvps[w] = (mvps[w] ?? 0) + 1;
      for (const [uid, p] of Object.entries(m.players ?? {})) if (p.status === "in") played[uid] = (played[uid] ?? 0) + 1;
    }
    const streakOf = (uid: string) => {
      let n = 0;
      for (const m of [...past].reverse()) {
        if (m.players?.[uid]?.status === "in") n++;
        else break;
      }
      return n;
    };
    const stats: MemberStats[] = members
      .map((m) => ({
        ...m,
        isAdmin: !!group?.adminIds?.includes(m.uid),
        mvps: mvps[m.uid] ?? 0,
        played: played[m.uid] ?? 0,
        streak: streakOf(m.uid),
      }))
      .sort((a, b) => b.mvps - a.mvps || b.played - a.played || a.name.localeCompare(b.name));
    const ctx: TeamCtx = { members: Object.fromEntries(members.map((m) => [m.uid, m])), mvps };
    return { stats, ctx };
  }, [group, members, matches]);
}
