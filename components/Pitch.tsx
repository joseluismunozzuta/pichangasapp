"use client";

import { formationSlots, FORMATION_ROWS, ROLE_LABEL } from "@/lib/formations";
import type { PlayerRow } from "@/lib/model";
import { firstName, initials } from "@/lib/util";

type Props = {
  format: number;
  players: PlayerRow[];
  meId: string | null;
  canPick: boolean; // modo libre y yo estoy confirmado
  onPick?: (team: "A" | "B", slot: number) => void;
  mvpId: string | null;
  balance?: { a: number; b: number } | null;
};

export const TEAM_NAMES = { A: "Blancos", B: "Rojos" } as const;

export function Pitch({ format, players, meId, canPick, onPick, mvpId, balance }: Props) {
  const slots = formationSlots(format);
  const confirmed = players.filter((p) => p.status === "in");
  const bySlot = (team: "A" | "B", idx: number) => confirmed.find((p) => p.team === team && p.slot === idx);
  const count = (t: "A" | "B") => confirmed.filter((p) => p.team === t).length;
  const formation = FORMATION_ROWS[format]?.name;

  const renderTeam = (team: "A" | "B") =>
    slots.map((s) => {
      const p = bySlot(team, s.index);
      // Equipo A abajo, equipo B arriba (espejado), como la previa de un partido
      const left = team === "A" ? s.x : 100 - s.x;
      const top = team === "A" ? 100 - s.y / 2 : s.y / 2;
      const cls = `player ${team.toLowerCase()} ${s.role === "GK" ? "gk" : ""} ${p ? "" : "empty"} ${p && p.uid === meId ? "me" : ""}`;
      const style = { left: `${left}%`, top: `${top}%` };
      if (p) {
        return (
          <div key={`${team}${s.index}`} className={cls} style={style} title={`${p.name} · ${ROLE_LABEL[s.role]}`}>
            <span className="disc">
              {initials(p.name)}
              {p.uid === mvpId && <span className="badge-mvp">🏆</span>}
            </span>
            <span className="pname">{firstName(p.name)}</span>
          </div>
        );
      }
      const label = s.role === "GK" ? "Arco" : ROLE_LABEL[s.role];
      if (canPick) {
        return (
          <div key={`${team}${s.index}`} className={cls} style={style}>
            <button className="slot-btn" onClick={() => onPick?.(team, s.index)} title={`Jugar de ${ROLE_LABEL[s.role]} en ${TEAM_NAMES[team]}`}>
              <span className="disc">+</span>
              <span className="pname">{label}</span>
            </button>
          </div>
        );
      }
      return (
        <div key={`${team}${s.index}`} className={cls} style={style}>
          <span className="disc">?</span>
          <span className="pname">{label}</span>
        </div>
      );
    });

  const balancePct = balance && balance.a + balance.b > 0 ? Math.round((balance.a / (balance.a + balance.b)) * 100) : null;

  return (
    <div className="pitch-wrap">
      <TeamHead team="B" count={count("B")} format={format} formation={formation} />
      <div className="pitch" role="img" aria-label="Alineaciones">
        <div className="line mid" />
        <div className="line circle" />
        <div className="spot" />
        <div className="line box-top" />
        <div className="line six-top" />
        <div className="line box-bot" />
        <div className="line six-bot" />
        {renderTeam("B")}
        {renderTeam("A")}
      </div>
      <TeamHead team="A" count={count("A")} format={format} formation={formation} />
      {balancePct !== null && confirmed.length >= 4 && (
        <div className="small muted" style={{ marginTop: 4 }}>
          <div className="row between">
            <span>Fuerza {TEAM_NAMES.A}: {balancePct}%</span>
            <span>{TEAM_NAMES.B}: {100 - balancePct}%</span>
          </div>
          <div className="progress" style={{ background: "var(--team-b)" }}>
            <div style={{ width: `${balancePct}%`, background: "var(--team-a)" }} />
          </div>
        </div>
      )}
    </div>
  );
}

function TeamHead({ team, count, format, formation }: { team: "A" | "B"; count: number; format: number; formation?: string }) {
  return (
    <div className="team-head">
      <span className="team-name">
        <span className="team-dot" style={{ background: team === "A" ? "var(--team-a)" : "var(--team-b)" }} />
        {TEAM_NAMES[team]}
      </span>
      <span className="muted">
        {count}/{format} · {formation}
      </span>
    </div>
  );
}
