"use client";

import Link from "next/link";
import type { Match } from "@/lib/model";
import { startMs } from "@/lib/model";
import { APP_TZ, fmtDate, relative } from "@/lib/time";

export function StatusPill({ status }: { status: string | null | undefined }) {
  if (status === "in") return <span className="pill pill-in">✓ Voy</span>;
  if (status === "waitlist") return <span className="pill pill-wait">En espera</span>;
  if (status === "out") return <span className="pill pill-out">No voy</span>;
  return <span className="pill pill-wait">¿Vas?</span>;
}

export function DateBlock({ ms, past = false }: { ms: number; past?: boolean }) {
  const part = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("es-PE", { timeZone: APP_TZ, ...o }).format(new Date(ms)).replace(".", "");
  return (
    <div className={`date-block ${past ? "past" : ""}`}>
      <span className="dow">{part({ weekday: "short" })}</span>
      <span className="day">{part({ day: "numeric" })}</span>
      <span className="mon">{part({ month: "short" })}</span>
    </div>
  );
}

export function SlotsBar({ filled, total }: { filled: number; total: number }) {
  return (
    <div className="slots" aria-label={`${filled} de ${total} confirmados`}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < filled ? "on" : ""} />
      ))}
    </div>
  );
}

export function MatchCard({ m, uid, showGroup = false }: { m: Match; uid?: string; showGroup?: boolean }) {
  const cap = m.format * 2;
  const confirmed = Object.values(m.players ?? {}).filter((p) => p.status === "in").length;
  const start = startMs(m);
  const past = start < Date.now();
  return (
    <Link href={`/matches/${m.id}`} className="card fixture">
      <DateBlock ms={start} past={past} />
      <div style={{ minWidth: 0 }}>
        <div className="row between" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
          <div className="grow">
            {showGroup && <div className="kicker" style={{ fontSize: 12 }}>{m.groupName}</div>}
            <h3>{m.title}</h3>
          </div>
          {!past ? <StatusPill status={uid ? m.players?.[uid]?.status : null} /> : m.scoreA !== null && (
            <span className="fx-format">{m.scoreA}–{m.scoreB}</span>
          )}
        </div>
        <div className="fx-meta">
          {fmtDate(start, { weekday: undefined, day: undefined, month: undefined })} · {m.location}
        </div>
        <div className="attendance">
          <SlotsBar filled={confirmed} total={cap} />
          <div className="row between small">
            <span>
              <b>{confirmed}</b>/{cap} · <span className="fx-format" style={{ fontSize: 12, padding: "0 5px" }}>{m.format}v{m.format}</span>
            </span>
            <span className="muted">
              {past ? relative(start) : confirmed < cap ? `faltan ${cap - confirmed} · ${relative(start)}` : "¡completo!"}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}
