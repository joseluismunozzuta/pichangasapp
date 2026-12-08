"use client";

import { useMemo } from "react";
import type { Match, Member } from "@/lib/model";
import { groupTables } from "@/lib/stats";
import { Avatar } from "./ui";
import { Loading } from "./forms";

/** Tabla de estadísticas del grupo: general (todos los miembros) y arqueros aparte. */
export function StatsTables({ members, matches, meId, loading }: { members: Member[]; matches: Match[]; meId: string; loading: boolean }) {
  const { fieldRows, keeperRows } = useMemo(() => groupTables(members, matches), [members, matches]);
  if (loading) return <Loading />;
  const anyGoals = fieldRows.some((r) => r.goals > 0);
  return (
    <>
      <h2>Tabla general</h2>
      <div className="card table-card">
        <div className="table-scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th className="pos">#</th>
                <th className="who">Jugador</th>
                <th title="Partidos jugados">PJ</th>
                <th title="Goles">⚽ G</th>
                <th title="Veces elegido MVP">★ MVP</th>
                <th title="Ganados">PG</th>
                <th title="Empatados">PE</th>
                <th title="Perdidos">PP</th>
                <th title="Faltas: confirmó y no fue">🟥</th>
              </tr>
            </thead>
            <tbody>
              {fieldRows.map((r, i) => (
                <tr key={r.uid} className={r.uid === meId ? "me" : ""}>
                  <td className="pos">{i + 1}</td>
                  <td className="who">
                    <span className="who-cell">
                      <Avatar name={r.name} src={r.photoURL} size={28} />
                      <span>{r.name}</span>
                    </span>
                  </td>
                  <td>{r.played}</td>
                  <td className="strong">{r.goals}</td>
                  <td className={r.mvps ? "gold" : ""}>{r.mvps}</td>
                  <td>{r.won}</td>
                  <td>{r.drawn}</td>
                  <td>{r.lost}</td>
                  <td className={r.noShows ? "red" : ""}>{r.noShows}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          Ordenada por goles, luego MVPs y partidos ganados. 🟥 = faltas (confirmó y no fue): en su siguiente pichanga pierde la prioridad. {!anyGoals && "Los goles los anota quien organiza al terminar cada pichanga."}
        </p>
      </div>

      <h2>🧤 Arqueros</h2>
      <div className="card table-card">
        {keeperRows.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Aún nadie ha jugado de arquero en una pichanga terminada.</p>
        ) : (
          <div className="table-scroll">
            <table className="stats-table">
              <thead>
                <tr>
                  <th className="pos">#</th>
                  <th className="who">Arquero</th>
                  <th title="Partidos en el arco">PJ</th>
                  <th title="Vallas invictas (no le hicieron goles)">VI</th>
                  <th title="Goles en contra">GC</th>
                  <th title="Goles en contra por partido">Prom</th>
                  <th title="Ganados">PG</th>
                  <th title="Veces elegido MVP">★</th>
                </tr>
              </thead>
              <tbody>
                {keeperRows.map((r, i) => (
                  <tr key={r.uid} className={r.uid === meId ? "me" : ""}>
                    <td className="pos">{i + 1}</td>
                    <td className="who">
                      <span className="who-cell">
                        <Avatar name={r.name} src={r.photoURL} size={28} />
                        <span>{r.name}</span>
                      </span>
                    </td>
                    <td>{r.played}</td>
                    <td className="strong">{r.cleanSheets}</td>
                    <td>{r.conceded}</td>
                    <td>{(r.conceded / r.played).toFixed(1)}</td>
                    <td>{r.won}</td>
                    <td className={r.mvps ? "gold" : ""}>{r.mvps}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small" style={{ marginBottom: 0 }}>
          Cuenta las pichangas en las que estuvo en el puesto de arquero en la cancha. VI = vallas invictas, GC = goles en contra.
        </p>
      </div>
    </>
  );
}
