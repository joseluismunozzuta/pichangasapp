"use client";

import Link from "next/link";
import type { Match } from "@/lib/model";
import { startMs } from "@/lib/model";
import { fmtDate, relative } from "@/lib/time";

export function StatusPill({ status }: { status: string | null | undefined }) {
  if (status === "in") return <span className="pill pill-in">✓ Voy</span>;
  if (status === "waitlist") return <span className="pill pill-wait">En espera</span>;
  if (status === "out") return <span className="pill pill-out">No voy</span>;
  return <span className="pill pill-wait">¿Vas?</span>;
}

export function MatchCard({ m, uid, showGroup = false }: { m: Match; uid?: string; showGroup?: boolean }) {
  const cap = m.format * 2;
  const confirmed = Object.values(m.players ?? {}).filter((p) => p.status === "in").length;
  const pct = Math.min(100, Math.round((confirmed / cap) * 100));
  const start = startMs(m);
  const past = start < Date.now();
  return (
    <Link href={`/matches/${m.id}`} className="card match-link">
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div className="grow">
          {showGroup && <div className="muted small">{m.groupName}</div>}
          <h3 style={{ fontSize: 17 }}>{m.title}</h3>
          <div className="muted small">
            {fmtDate(start)} · {relative(start)} · 📍 {m.location}
          </div>
        </div>
        {!past && <StatusPill status={uid ? m.players?.[uid]?.status : null} />}
      </div>
      <div className="row between small" style={{ marginTop: 10 }}>
        <span>
          <b>{confirmed}</b>/{cap} confirmados · {m.format}v{m.format}
        </span>
        {confirmed < cap && !past && <span className="muted">faltan {cap - confirmed}</span>}
        {confirmed >= cap && <span style={{ color: "var(--accent)" }}>¡Completo!</span>}
      </div>
      <div className="progress" style={{ marginTop: 6 }}>
        <div style={{ width: `${pct}%` }} />
      </div>
    </Link>
  );
}
