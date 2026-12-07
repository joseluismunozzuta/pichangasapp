"use client";

import { formationSlots, FORMATION_ROWS, ROLE_LABEL } from "@/lib/formations";
import type { PlayerRow } from "@/lib/model";
import { firstName } from "@/lib/util";
import { Face, Kit } from "./ui";

type Props = {
  format: number;
  players: PlayerRow[];
  meId: string | null;
  canPick: boolean; // modo libre y yo estoy confirmado
  onPick?: (team: "A" | "B", slot: number) => void;
  mvpId: string | null;
  photoOf?: (uid: string) => string | null | undefined;
  balance?: { a: number; b: number } | null;
  /** Invitados: nombre de quien lo trajo (null si no es invitado) */
  hostOf?: (uid: string) => string | null;
  /** Mis invitados (se marcan con borde naranja, como "yo" en dorado) */
  mineIds?: string[];
  /** Jugador elegido para moverlo (se marca con un aro que late) */
  selectedId?: string | null;
  /** Tocar a un jugador de la cancha: elegirlo o, si el organizador ya eligió a otro, intercambiarlos */
  onPlayerTap?: (uid: string) => void;
  /** A quién se puede tocar en la cancha */
  canTap?: (uid: string) => boolean;
  /** El organizador ya eligió a alguien: tocar a otro jugador los intercambia */
  swapping?: boolean;
};

export const TEAM_NAMES = { A: "Blancos", B: "Azules" } as const;
export const TEAM_COLORS = { A: "#ffffff", B: "#2f6bff" } as const;

export function Pitch({ format, players, meId, canPick, onPick, mvpId, photoOf, balance, hostOf, mineIds = [], selectedId, onPlayerTap, canTap, swapping }: Props) {
  const slots = formationSlots(format);
  const confirmed = players.filter((p) => p.status === "in");
  const bySlot = (team: "A" | "B", idx: number) => confirmed.find((p) => p.team === team && p.slot === idx);
  const count = (t: "A" | "B") => confirmed.filter((p) => p.team === t).length;
  const formation = FORMATION_ROWS[format]?.name;

  const renderTeam = (team: "A" | "B") =>
    slots.map((s) => {
      const p = bySlot(team, s.index);
      // Blancos abajo, Azules arriba (espejado), como la previa de un partido en la tele
      const left = team === "A" ? s.x : 100 - s.x;
      const top = team === "A" ? 100 - s.y / 2 : s.y / 2;
      const host = p ? (hostOf?.(p.uid) ?? null) : null;
      const cls = `player ${team.toLowerCase()} ${s.role === "GK" ? "gk" : ""} ${p ? "" : "empty"} ${p && p.uid === meId ? "me" : ""} ${host ? "guest" : ""} ${p && mineIds.includes(p.uid) ? "mine" : ""} ${p && p.uid === selectedId ? "selected" : ""} ${p && swapping && p.uid !== selectedId && canTap?.(p.uid) ? "swap-target" : ""} ${left < 20 || left > 80 ? "edge" : ""}`;
      const style = { left: `${left}%`, top: `${top}%` };
      if (p) {
        const title = `${p.name}${host ? ` · invitado de ${host}` : ""} · ${ROLE_LABEL[s.role]}`;
        const body = (
          <>
            <span className="disc">
              <Face name={p.name} src={photoOf?.(p.uid) ?? p.photo} />
              {p.uid === mvpId && <span className="badge-mvp" aria-label="MVP">★</span>}
              {swapping && p.uid !== selectedId && canTap?.(p.uid) && <span className="badge-swap" aria-hidden>⇄</span>}
            </span>
            {/* Invitado: píldora naranja «INV | Piero» (quién lo trajo se ve en la lista y al tocarlo) */}
            {host ? (
              <span className="pname guest-name" aria-label={`${p.name}, invitado de ${host}`}>
                <b>INV</b>
                <span className="gn">{pitchName(p.name)}</span>
              </span>
            ) : (
              <span className="pname">{pitchName(p.name)}</span>
            )}
          </>
        );
        if (onPlayerTap && canTap?.(p.uid)) {
          const action =
            p.uid === selectedId ? `Soltar a ${p.name}` : swapping ? `Intercambiar con ${p.name}` : `Elegir a ${p.name} para moverlo`;
          return (
            <div key={`${team}${s.index}`} className={cls} style={style} title={title}>
              <button className="slot-btn" onClick={() => onPlayerTap(p.uid)} aria-label={action} aria-pressed={p.uid === selectedId}>
                {body}
              </button>
            </div>
          );
        }
        return (
          <div key={`${team}${s.index}`} className={cls} style={style} title={title}>
            {body}
          </div>
        );
      }
      const label = s.role === "GK" ? "Arco" : ROLE_LABEL[s.role];
      if (canPick) {
        return (
          <div key={`${team}${s.index}`} className={cls} style={style}>
            <button className="slot-btn" onClick={() => onPick?.(team, s.index)} aria-label={`Jugar de ${ROLE_LABEL[s.role]} en ${TEAM_NAMES[team]}`}>
              <span className="disc">+</span>
              <span className="pname">{label}</span>
            </button>
          </div>
        );
      }
      return (
        <div key={`${team}${s.index}`} className={cls} style={style}>
          <span className="disc" />
          <span className="pname">{label}</span>
        </div>
      );
    });

  const balancePct = balance && balance.a + balance.b > 0 ? Math.round((balance.a / (balance.a + balance.b)) * 100) : null;

  return (
    <div className="pitch-wrap">
      <TeamHead team="B" count={count("B")} format={format} formation={formation} pos="top" />
      <div className="pitch" role="img" aria-label="Alineaciones">
        <div className="line mid" />
        <div className="line circle" />
        <div className="spot" />
        <div className="line box-top" />
        <div className="line six-top" />
        <div className="line arc-top" />
        <div className="line box-bot" />
        <div className="line six-bot" />
        <div className="line arc-bot" />
        {renderTeam("B")}
        {renderTeam("A")}
      </div>
      <TeamHead team="A" count={count("A")} format={format} formation={formation} pos="bottom" />
      {hostOf && confirmed.some((p) => hostOf(p.uid)) && (
        <p className="guest-legend muted small">
          <span className="guest-name-demo">INV</span>
          Invitado: juega solo esta pichanga. En la lista ves quién lo trajo.
        </p>
      )}
      {balancePct !== null && confirmed.length >= 4 && (
        <div className="strength small muted">
          <div className="row between">
            <span>Fuerza {TEAM_NAMES.A} {balancePct}%</span>
            <span>{100 - balancePct}% {TEAM_NAMES.B}</span>
          </div>
          <div className="strength-bar">
            <div style={{ width: `${balancePct}%`, background: TEAM_COLORS.A }} />
            <div style={{ flex: 1, background: TEAM_COLORS.B }} />
          </div>
        </div>
      )}
    </div>
  );
}

/** Nombre en la cancha: solo el primero y con mayúscula inicial («PIERO tapia» → «Piero»), ocupa menos que en mayúsculas. */
function pitchName(name: string) {
  const first = firstName(name.trim());
  return first.charAt(0).toLocaleUpperCase("es") + first.slice(1).toLocaleLowerCase("es");
}

function TeamHead({ team, count, format, formation, pos }: { team: "A" | "B"; count: number; format: number; formation?: string; pos: "top" | "bottom" }) {
  return (
    <div className={`team-head ${pos}`}>
      <span className="team-name">
        <Kit color={TEAM_COLORS[team]} />
        {TEAM_NAMES[team]}
      </span>
      <span className="team-meta">
        {count}/{format} · {formation}
      </span>
    </div>
  );
}
