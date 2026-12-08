"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useGroup, useGroupMatches, useGroupStats, useMatch, useMembers } from "@/lib/hooks";
import { addGuest, addPlayer, changeFormat, deleteMatch, dropGuest, updateMatchDetails, removePlayer, reshuffle, rsvp, setGoals, setNoShow, setScore, setTeamMode, takeSlot, togglePaid, undoBalance, voteMvp } from "@/lib/data";
import { MatchPhotos } from "@/components/MatchPhotos";
import { useEffect, useState } from "react";
import { ConfirmPaidModal, FieldPayment, Modal } from "@/components/Payment";
import { notify } from "@/lib/push";
import { FORMATS, formationSlots, ROLE_LABEL } from "@/lib/formations";
import {
  controls,
  GUEST_RATING,
  guestsOf,
  matchState,
  mvpTally,
  mvpWinner,
  penaltyFor,
  PENALTY_OPEN_MS,
  playerScore,
  waitlistOrder,
  playersOf,
  startMs,
  type Match,
  type Position,
} from "@/lib/model";
import { fmtDate, relative, toLocalInput } from "@/lib/time";
import { firstName, MATCH_MS, previewVersion, soles } from "@/lib/util";
import { Avatar, Kit } from "@/components/ui";
import { Pitch, TEAM_COLORS, TEAM_NAMES } from "@/components/Pitch";
import { Loading, ShareButtons, useAction } from "@/components/forms";
import { DateBlock, SlotsBar, StatusPill } from "@/components/MatchCard";

export function MatchView({ id }: { id: string }) {
  const router = useRouter();
  const { user, profile, loading } = useAuth();
  const match = useMatch(id);
  const m = match.data;
  const group = useGroup(m?.groupId, user?.uid);
  const isMember = !!user && !!group.data?.memberIds.includes(user.uid);
  const members = useMembers(m?.groupId, isMember);
  const groupMatches = useGroupMatches(m?.groupId, isMember);
  const { stats, ctx } = useGroupStats(group.data, members.data, groupMatches.data);
  const act = useAction();
  // Id del jugador (yo o mi invitado) que se va a marcar como pagado
  const [confirmPaid, setConfirmPaid] = useState<string | null>(null);
  const [guestForm, setGuestForm] = useState(false);
  // A quién muevo al tocar un puesto: yo o uno de mis invitados (el organizador, a cualquiera)
  const [mover, setMover] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  useScrollToMvp(!match.loading && !loading && !!m);

  if (match.loading || loading) return <Loading />;
  if (!m) return <div className="card" style={{ marginTop: 24 }}>Esta pichanga no existe o fue cancelada.</div>;

  const uid = user?.uid ?? null;
  const canManage = !!uid && (m.createdBy === uid || !!group.data?.adminIds?.includes(uid));
  const state = matchState(m);
  const cap = m.format * 2;
  const start = startMs(m);

  const players = playersOf(m);
  const confirmed = players.filter((p) => p.status === "in");
  const waitlist = players.filter((p) => p.status === "waitlist").sort(waitlistOrder);
  // Al terminar, los que confirmaron y no fueron (marcados por quien organiza) no cuentan como que jugaron
  const played = confirmed.filter((p) => !p.noShow);
  // Castigo: si faltó a la pichanga anterior a la que se anota, pierde la prioridad en esta
  const penaltyOf = (u: string) => (isMember ? penaltyFor(u, m, groupMatches.data) : null);
  // Los invitados bajados no se listan en «No van»: no son del grupo
  const out = players.filter((p) => p.status === "out" && !p.guestOf);
  const me = uid ? m.players?.[uid] : undefined;
  const myPenalty = uid && (!me || me.status === "out") ? penaltyOf(uid) : null;
  const pending = isMember ? stats.filter((s) => !m.players?.[s.uid]) : [];
  // El organizador/admin puede bajar a otros mientras la pichanga no empieza; cada miembro, a sus invitados
  // El organizador/admin también anota a quien no respondió o dijo que no (cuenta como si tocara «Voy»)
  const canAdd = (u: string) => canManage && state === "upcoming" && !!ctx.members[u] && !m.players?.[u]?.guestOf;
  const addOne = (u: string) =>
    act.run(async () => {
      await addPlayer(user!, m.id, u, ctx, !!penaltyOf(u));
      void notify(user!, "roster", m.id);
    });
  const canRemove = (u: string) => state === "upcoming" && u !== uid && (canManage || m.players?.[u]?.guestOf === uid);

  const tally = mvpTally(m);
  const mvpId = mvpWinner(m);
  const myVote = uid ? m.votes?.[uid] : undefined;
  const nameOf = (u: string) => ctx.members[u]?.name ?? m.players?.[u]?.name ?? "—";
  const photoOf = (u: string) => (ctx.members[u] ? ctx.members[u].photoURL : m.players?.[u]?.photo) ?? null;
  // Invitados: viven solo en esta pichanga y siempre se muestran con quién los trajo
  const hostOf = (u: string) => {
    const host = m.players?.[u]?.guestOf;
    return host ? nameOf(host) : null;
  };
  const label = (u: string, short = false) => {
    const host = hostOf(u);
    const name = short ? firstName(nameOf(u)) : nameOf(u);
    return host ? `${name} (inv. de ${firstName(host)})` : name;
  };
  const myGuests = uid && isMember ? guestsOf(m, uid) : [];
  const movable = [...(uid && me?.status === "in" ? [uid] : []), ...myGuests.filter((g) => g.status === "in").map((g) => g.uid)];
  const freePick = m.teamMode === "free" && state === "upcoming";
  // Solo quien creó la pichanga mueve a cualquiera (también invitados ajenos) y puede intercambiar
  const isOrganizer = !!uid && m.createdBy === uid && state === "upcoming";
  const inField = (u: string) => m.players?.[u]?.status === "in";
  const canTap = (u: string) => inField(u) && (isOrganizer || (freePick && movable.includes(u)));
  const selectedId = mover && canTap(mover) ? mover : null;
  // Jugador normal: si no eligió a nadie, se mueve él. El organizador siempre elige primero a quién.
  const moverId = selectedId ?? (isOrganizer ? null : freePick ? (movable[0] ?? null) : null);
  const moveTo = (team: "A" | "B", slot: number) => {
    if (!moverId) return;
    setMover(null);
    act.run(() => takeSlot(user!, m.id, team, slot, moverId));
  };
  const tapPlayer = (u: string) => {
    if (u === selectedId) return setMover(null);
    const target = m.players?.[u];
    // El organizador ya eligió a alguien: tocar a otro jugador los intercambia
    if (isOrganizer && selectedId && target?.team && target.slot !== null) return moveTo(target.team, target.slot);
    setMover(u);
  };
  const otherSelected = selectedId && !movable.includes(selectedId) ? selectedId : null;

  const scoreOf = (t: "A" | "B") =>
    confirmed
      .filter((p) => p.team === t)
      .reduce(
        (s, p) =>
          s + (p.guestOf ? playerScore(p.rating ?? GUEST_RATING, 0) : playerScore(ctx.members[p.uid]?.rating ?? 3, ctx.mvps[p.uid] ?? 0)),
        0,
      );
  // Cuota exacta (dos decimales): el total entre los jugadores del formato completo (8v8 → 16)
  const perHead = m.priceTotal ? m.priceTotal / cap : null;
  // Si todavía no se llena, cuánto saldría entre los confirmados de hoy
  const perHeadNow = m.priceTotal && confirmed.length > 0 && confirmed.length < cap ? m.priceTotal / confirmed.length : null;

  // ?v= cambia cuando cambia la lista: WhatsApp guarda la vista previa por link, así que un link nuevo
  // le obliga a generar la vista previa con el conteo de ahora y no la de la primera vez que se compartió
  const v = previewVersion({ confirmed: confirmed.length, format: m.format, title: m.title, location: m.location ?? "", startsMs: start });
  const url = typeof window !== "undefined" ? `${location.origin}/matches/${m.id}?v=${v}` : "";
  // Lista de WhatsApp separada por equipos (como están en la cancha). En cada equipo el último número
  // es el arco (🧤): si alguien ya está de arquero va ahí; el resto se ordena por llegada desde arriba.
  const slotsOf = formationSlots(m.format);
  const isKeeper = (p: (typeof confirmed)[number]) => p.team !== null && p.slot !== null && slotsOf[p.slot]?.role === "GK";
  const teamList = (t: "A" | "B") => {
    const mine = confirmed.filter((p) => p.team === t);
    const keeper = mine.find(isKeeper);
    const lines: (string | null)[] = Array.from({ length: m.format }, () => null);
    if (keeper) lines[m.format - 1] = label(keeper.uid);
    for (const p of mine.filter((p) => p !== keeper)) {
      const free = lines.indexOf(null);
      if (free >= 0) lines[free] = label(p.uid);
    }
    return [
      `${t === "A" ? "⚪" : "🔵"} *${TEAM_NAMES[t]}* (${mine.length}/${m.format})`,
      ...lines.map((name, i) => `${i + 1}. ${i === m.format - 1 ? "🧤 " : ""}${name ?? ""}`),
    ];
  };
  const noTeam = confirmed.filter((p) => p.team !== "A" && p.team !== "B");
  // El clásico mensaje de lista de WhatsApp, pero generado por la app y con link para confirmar
  const waText = [
    `⚽ *${m.title}* — ${m.format}v${m.format}`,
    `📅 ${fmtDate(start, { weekday: "long" })}`,
    `📍 ${m.location}`,
    "",
    ...teamList("A"),
    "",
    ...teamList("B"),
    ...(noTeam.length ? [`\n🔄 Por ubicar: ${noTeam.map((p) => label(p.uid, true)).join(", ")}`] : []),
    ...(waitlist.length ? [`\n⏳ En espera: ${waitlist.map((p) => label(p.uid, true)).join(", ")}`] : []),
    "",
    confirmed.length < cap ? `Faltan ${cap - confirmed.length}. Confirma con un toque 👇` : "¡Completo! Lista de espera 👇",
  ].join("\n");

  const over = state === "finished";
  const scorers = played
    .map((p) => ({ uid: p.uid, team: p.team, n: m.goals?.[p.uid] ?? 0 }))
    .filter((s) => s.n > 0)
    .sort((a, b) => b.n - a.n);
  const ready = !isMember || (!members.loading && !groupMatches.loading);

  // Al terminar: solo los que jugaron ven el aviso para invitar al grupo a votar al MVP
  const iPlayed = !!uid && me?.status === "in" && !me.noShow;
  const votesIn = Object.keys(m.votes ?? {}).length;
  const voters = played.filter((p) => !p.guestOf).length;
  const mvpText = [
    `🏁 *Terminó ${m.title}*`,
    ...(m.scoreA !== null && m.scoreB !== null ? [`⚪ ${TEAM_NAMES.A} ${m.scoreA}–${m.scoreB} ${TEAM_NAMES.B} 🔵`] : []),
    "",
    "🏆 ¿Quién fue el MVP? Vota aquí, toma 5 segundos 👇",
    `${url}#mvp`,
    ...(votesIn > 0 ? ["", `Van ${votesIn} de ${voters} votos.`] : []),
  ].join("\n");

  return (
    <>
      <div className="muted small" style={{ marginTop: 18 }}>
        {isMember ? <Link href={`/groups/${m.groupId}`}>← {m.groupName}</Link> : m.groupName}
      </div>
      <div className="row match-head" style={{ gap: 14, flexWrap: "nowrap", alignItems: "stretch" }}>
        <div style={{ width: 68 }}>
          <DateBlock ms={start} past={state === "finished"} />
        </div>
        <div className="grow">
          <div className="kicker">{state === "live" ? "En juego" : state === "finished" ? "Finalizado" : relative(start)}</div>
          <h1 style={{ margin: "2px 0 0" }}>{m.title}</h1>
        </div>
      </div>
      {state === "finished" && iPlayed && played.length > 1 && Date.now() < start + MATCH_MS + 24 * 3600 * 1000 && (
        <div className="finished-card" style={{ marginTop: 16 }}>
          <div className="kicker" style={{ color: "var(--gold)" }}>🏁 Pichanga terminada</div>
          <div className="display" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.1, margin: "4px 0 6px" }}>
            ¿Quién fue el MVP?
          </div>
          <p className="muted small" style={{ margin: "0 0 12px" }}>
            {votesIn === 0 ? "Nadie ha votado todavía." : `Van ${votesIn} de ${voters} votos.`}{" "}
            {myVote ? "Tú ya votaste." : <a href="#mvp">Vota tú también ↓</a>} Pásale la voz al grupo para que nadie se quede sin votar.
          </p>
          <a className="btn btn-wa btn-block" href={`https://wa.me/?text=${encodeURIComponent(mvpText)}`} target="_blank" rel="noreferrer">
            Invita al grupo a votar por el MVP
          </a>
        </div>
      )}

      <div className="match-facts">
        <div className="fact">
          <div className="k">Hora</div>
          <div className="v">{fmtDate(start, { weekday: "long", day: undefined, month: undefined })}</div>
        </div>
        <div className="fact">
          <div className="k">Cancha</div>
          <div className="v">{m.mapsUrl ? <a href={m.mapsUrl} target="_blank" rel="noreferrer">{m.location}</a> : m.location}</div>
        </div>
        <div className="fact">
          <div className="k">Formato</div>
          <div className="v">{m.format} vs {m.format}</div>
        </div>
        {perHead && (
          <div className="fact">
            <div className="k">Cuota</div>
            <div className="v">
              {soles(perHead)} c/u <span className="muted small">({soles(m.priceTotal!)} ÷ {cap})</span>
              {perHeadNow && !over && (
                <div className="muted small">
                  Si solo vamos los {confirmed.length} de hoy: {soles(perHeadNow)}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {canManage && state === "upcoming" && user && (
        editing ? (
          <EditDetails m={m} onDone={(changed) => (setEditing(false), changed && void notify(user, "changed", m.id))} />
        ) : (
          <button className="btn btn-sm btn-ghost" style={{ marginTop: 10 }} onClick={() => setEditing(true)}>
            ✎ Editar nombre, fecha o cancha
          </button>
        )
      )}

      {state === "finished" && m.scoreA !== null && (
        <div className="scoreboard" style={{ marginTop: 16 }}>
          <span className="team">
            <Kit color={TEAM_COLORS.A} />
            {TEAM_NAMES.A}
          </span>
          <span className="score">
            {m.scoreA}–{m.scoreB}
          </span>
          <span className="team b">
            {TEAM_NAMES.B}
            <Kit color={TEAM_COLORS.B} />
          </span>
        </div>
      )}
      {over && scorers.length > 0 && (
        <p className="muted small scorers">⚽ {scorers.map((s) => `${label(s.uid, true)}${s.n > 1 ? ` ×${s.n}` : ""}`).join(" · ")}</p>
      )}

      {/* Terminada: ya no se confirma; quedan el MVP, la alineación con la que se jugó y los pagos */}
      {!over && (
      <div className="card" style={{ marginTop: 16 }}>
        <div className="row between">
          <span>
            <span className="big-count">{confirmed.length}</span>
            <span className="muted display" style={{ fontSize: 22, fontWeight: 700 }}>/{cap} confirmados</span>
          </span>
          {confirmed.length < cap ? (
            <span className="pill pill-wait">Faltan {cap - confirmed.length}</span>
          ) : (
            <span className="pill pill-in">¡Completo!</span>
          )}
        </div>
        <div style={{ marginTop: 10 }}>
          <SlotsBar filled={confirmed.length} total={cap} />
        </div>
      </div>
      )}

      {over && <h2>Así jugamos</h2>}
      <Pitch
        format={m.format}
        players={over ? players.filter((p) => !p.noShow) : players}
        meId={uid}
        canPick={!!moverId && (freePick || isOrganizer) && !act.busy}
        onPick={moveTo}
        selectedId={selectedId}
        onPlayerTap={act.busy ? undefined : tapPlayer}
        canTap={canTap}
        swapping={isOrganizer && !!selectedId}
        mvpId={mvpId}
        photoOf={photoOf}
        balance={isMember ? { a: scoreOf("A"), b: scoreOf("B") } : null}
        hostOf={hostOf}
        mineIds={myGuests.map((g) => g.uid)}
      />
      {(isOrganizer ? movable.length > 0 || !!otherSelected : freePick && movable.length > 1) && (
        <div className="mover" role="group" aria-label="A quién mover">
          <span className="muted small">Mover a:</span>
          {movable.includes(uid ?? "") && (
            <button type="button" aria-pressed={uid === moverId} onClick={() => setMover(uid === selectedId ? null : uid)}>
              Tú
            </button>
          )}
          {/* Mis invitados aparte y en naranja: no se confunden con «Tú» */}
          {myGuests.some((g) => movable.includes(g.uid)) && <span className="mover-sep" aria-hidden />}
          {movable
            .filter((id) => id !== uid)
            .map((id) => (
              <button
                key={id}
                type="button"
                className="mover-guest"
                aria-pressed={id === moverId}
                aria-label={`Tu invitado ${nameOf(id)}`}
                onClick={() => setMover(id === selectedId ? null : id)}
              >
                <b>INV</b>
                {firstName(nameOf(id))}
              </button>
            ))}
          {otherSelected && (
            <button type="button" className="mover-other" aria-pressed onClick={() => setMover(null)} aria-label={`Soltar a ${nameOf(otherSelected)}`}>
              {label(otherSelected, true)} ✕
            </button>
          )}
        </div>
      )}
      {isOrganizer && (
        <div className="org-hint" role="status">
          <span className="k">Organizador</span>
          <span>
            {selectedId
              ? `Moviendo a ${selectedId === uid ? "ti" : firstName(nameOf(selectedId))}: toca un lugar vacío, o a otro jugador para intercambiarlos de lugar. Tócalo de nuevo para soltarlo.`
              : "Puedes mover a cualquiera: toca a un jugador y luego el puesto al que va. Si está ocupado, intercambian lugares."}
            {m.teamMode === "balanced" && " Si mueves a alguien, la app deja de reequilibrar sola."}
          </span>
        </div>
      )}
      {state === "upcoming" && !isOrganizer && (
        <p className="muted small" style={{ marginTop: 0 }}>
          {m.teamMode === "balanced"
            ? "Equipos automáticos: la app los reequilibra con cada confirmación según nivel, MVPs y posición."
            : moverId && confirmed.length >= cap
              ? "La cancha está llena: si quieres cambiar de puesto, pídeselo a quien creó la pichanga."
              : moverId && moverId !== uid
              ? `Toca un lugar vacío en la cancha para mover a ${firstName(nameOf(moverId))}.`
              : moverId
                ? "Elige tu puesto: toca un lugar vacío en la cancha para moverte."
                : "Cada jugador elige su puesto en la cancha."}
        </p>
      )}

      {canManage && state === "upcoming" && (
        <div className="row">
          {m.teamMode === "free" ? (
            <button className="btn btn-sm" disabled={!ready || act.busy} onClick={() =>
                act.run(async () => {
                  await setTeamMode(m.id, "balanced", ctx);
                  if (user) void notify(user, "balanced", m.id);
                })
              }>
              Que la app equilibre
            </button>
          ) : (
            <>
              <button className="btn btn-sm" disabled={!ready || act.busy} onClick={() => act.run(() => reshuffle(m.id, ctx))}>
                Volver a sortear
              </button>
              {m.undoLayout && (
                <button className="btn btn-sm" disabled={!ready || act.busy} onClick={() => act.run(() => undoBalance(m.id, ctx))}>
                  ↶ Deshacer
                </button>
              )}
              <button className="btn btn-sm btn-ghost" disabled={act.busy} onClick={() => act.run(() => setTeamMode(m.id, "free", ctx))}>
                Dejar que elijan
              </button>
            </>
          )}
        </div>
      )}

      {canManage && state === "upcoming" && (
        <div className="card" style={{ marginTop: 12 }}>
          <div className="kicker" style={{ marginBottom: 8 }}>Cambiar formato</div>
          <div className="seg">
            {FORMATS.map((f) => {
              const fits = confirmed.length <= f * 2;
              return (
                <label key={f} title={fits ? "" : `Hay ${confirmed.length} confirmados: no entran en ${f}v${f}`}>
                  <input
                    type="radio"
                    name="format-change"
                    checked={m.format === f}
                    disabled={!fits || act.busy || !ready}
                    onChange={() => act.run(() => changeFormat(m.id, f, ctx))}
                  />
                  <span style={fits ? undefined : { opacity: 0.35, cursor: "not-allowed", textDecoration: "line-through" }}>
                    {f}v{f}
                  </span>
                </label>
              );
            })}
          </div>
          <p className="muted small" style={{ marginBottom: 0 }}>
            Al subir, entran los primeros de la lista de espera. Solo se puede bajar si los {confirmed.length} confirmados caben.
          </p>
        </div>
      )}

      {canManage && state === "upcoming" && m.teamMode === "balanced" && m.undoLayout && (
        <p className="muted small" style={{ marginTop: 6 }}>«Deshacer» vuelve a los puestos que cada jugador había elegido.</p>
      )}

      <FieldPayment
        m={m}
        user={user}
        canManage={canManage}
        perHead={perHead}
        // Botón de cobro: solo para quien reservó/pagó la cancha (o el organizador en pichangas antiguas)
        canCollect={!!uid && (m.fieldPaidBy ? m.fieldPaidBy === uid : canManage) && !!m.priceTotal && (!over || confirmed.some((p) => !p.paid))}
        roster={confirmed.map((p) => ({ name: label(p.uid), paid: p.paid }))}
        url={url}
      />

      {state !== "upcoming" && played.length > 1 && (
        <MvpSection m={m} state={state} uid={uid} canManage={canManage} myVote={myVote} tally={tally} nameOf={nameOf} photoOf={photoOf} mvpId={mvpId} act={act} />
      )}

      {over && (canManage || scorers.length > 0) && played.length > 1 && (
        <GoalsSection m={m} confirmed={played} canManage={canManage} label={label} act={act} />
      )}

      {state !== "upcoming" && <MatchPhotos m={m} user={user} myName={profile?.nickname || user?.displayName || "Jugador"} canManage={canManage} />}

      <h2>{over ? "Jugaron" : "Confirmados"} ({over ? played.length : confirmed.length})</h2>
      {over && canManage && (
        <p className="muted small" style={{ marginTop: -6 }}>
          ¿Alguien confirmó y no vino? Tócale «¿Faltó?»: no suma el partido y en su siguiente pichanga pierde la prioridad. La cuota la sigue debiendo.
        </p>
      )}
      <div className="card">
        {confirmed.length === 0 && <span className="muted">Nadie aún. ¡Sé el primero!</span>}
        <div className="sheet">
          {(over ? [...played, ...confirmed.filter((p) => p.noShow)] : confirmed).map((p, i) => (
            <div key={p.uid} className={`sheet-row ${p.noShow ? "no-show" : ""}`}>
              <span className="num">{i + 1}</span>
              <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={36} />
              <span className="grow who">
                <span className="who-name">
                  {nameOf(p.uid)}
                  {over && (m.goals?.[p.uid] ?? 0) > 0 && <span className="muted small"> · ⚽ {m.goals![p.uid]}</span>}
                </span>
                {(p.team || p.guestOf || p.noShow || (over && canManage)) && (
                  <span className="who-meta">
                    {p.noShow && <span className="tag-penalty">🟥 Faltó</span>}
                    {over && canManage && !p.guestOf && (
                      <button
                        className="link-btn"
                        disabled={act.busy}
                        onClick={() =>
                          p.noShow
                            ? act.run(() => setNoShow(user!, m.id, p.uid, false))
                            : confirm(`¿${nameOf(p.uid)} confirmó y no vino? Se le marca la falta y en su siguiente pichanga pierde la prioridad.`) &&
                              act.run(async () => {
                                await setNoShow(user!, m.id, p.uid, true);
                                void notify(user!, "noshow", m.id);
                              })
                        }
                      >
                        {p.noShow ? "Perdonar" : "¿Faltó?"}
                      </button>
                    )}
                    {p.team && !p.noShow && <span>{TEAM_NAMES[p.team]}</span>}
                    {p.guestOf && (
                      <span className="tag-guest" title="Juega solo esta pichanga">
                        Invitado de {firstName(hostOf(p.uid) ?? "")}
                      </span>
                    )}
                  </span>
                )}
              </span>
              {m.priceTotal ? (
                canManage || controls(m, uid, p.uid) ? (
                  <button
                    className={`btn btn-sm ${p.paid ? "" : "btn-ghost"}`}
                    onClick={() =>
                      // Un jugador que no es admin confirma antes de marcarse como pagado (él o su invitado)
                      !canManage && !p.paid ? setConfirmPaid(p.uid) : act.run(() => togglePaid(m.id, p.uid, !p.paid))
                    }
                  >
                    {p.paid ? "✓ Pagó" : "Marcar pago"}
                  </button>
                ) : p.paid ? (
                  <span className="pill pill-in">Pagó</span>
                ) : null
              ) : null}
              {canRemove(p.uid) && (
                <button
                  className="btn btn-sm btn-ghost btn-remove"
                  aria-label={`Bajar a ${nameOf(p.uid)}`}
                  title="No irá"
                  onClick={() => setRemoving(p.uid)}
                >
                  ✕
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {waitlist.length > 0 && !over && (
        <>
          <h2>Lista de espera ({waitlist.length})</h2>
          <div className="card bench">
            {waitlist.map((p, i) => (
              <span key={p.uid} className="chip">
                <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={28} />
                {i + 1}. {nameOf(p.uid)}
                {p.penalty && <span className="tag-penalty" title="Faltó a la pichanga anterior: entra si a 3 h queda cupo">🟥 sin prioridad</span>}
                {p.guestOf && <span className="tag-guest">INV · de {firstName(hostOf(p.uid) ?? "")}</span>}
                {canRemove(p.uid) && (
                  <button className="chip-x" aria-label={`Sacar a ${nameOf(p.uid)} de la espera`} onClick={() => setRemoving(p.uid)}>
                    ✕
                  </button>
                )}
              </span>
            ))}
          </div>
          <p className="muted small">Si alguien se baja, el primero de la lista entra automáticamente.</p>
        </>
      )}

      {pending.length > 0 && state === "upcoming" && (
        <>
          <h2>Sin responder ({pending.length})</h2>
          {canManage && <p className="muted small" style={{ marginTop: -6 }}>¿Te confirmó por otro lado? Tócale «✓ Irá» y entra como si lo hubiera marcado él ahora.</p>}
          <div className="card bench">
            {pending.map((p) => (
              <span key={p.uid} className="chip">
                <Avatar name={p.name} src={p.photoURL} size={28} />
                {firstName(p.name)}
                {canAdd(p.uid) && (
                  <button className="chip-add" disabled={!ready || act.busy} aria-label={`Anotar a ${p.name}: irá`} title="Irá" onClick={() => addOne(p.uid)}>
                    ✓ Irá
                  </button>
                )}
              </span>
            ))}
          </div>
        </>
      )}

      {out.length > 0 && !over && (
        <>
          <h2>No van ({out.length})</h2>
          <div className="card bench">
            {out.map((p) => (
              <span key={p.uid} className="chip">
                <span className="row" style={{ gap: 8, opacity: 0.7 }}>
                  <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={28} />
                  {firstName(nameOf(p.uid))}
                </span>
                {canAdd(p.uid) && (
                  <button className="chip-add" disabled={!ready || act.busy} aria-label={`Anotar a ${nameOf(p.uid)}: irá`} title="Irá" onClick={() => addOne(p.uid)}>
                    ✓ Irá
                  </button>
                )}
              </span>
            ))}
          </div>
        </>
      )}

      {!over && (
        <>
          <h2>Pásalo al grupo</h2>
          <div className="card stack">
            <ShareButtons text={waText} url={url} />
            <button className="btn btn-ghost" onClick={() => downloadIcs(m, url)}>Agregar a mi calendario</button>
          </div>
        </>
      )}

      {canManage && !over && (
        <button
          className="btn btn-danger btn-sm"
          style={{ marginTop: 24 }}
          onClick={() => {
            if (confirm("¿Cancelar y borrar esta pichanga? Se avisará a los confirmados."))
              act.run(async () => {
                // El servidor avisa a los confirmados y la borra; si los avisos no están configurados, se borra desde aquí
                const r = user ? await notify(user, "cancel", m.id) : null;
                if (!r?.deleted) await deleteMatch(m.id);
                router.push(`/groups/${m.groupId}`);
              });
          }}
        >
          Cancelar y borrar pichanga
        </button>
      )}

      {act.error && <p className="error">{act.error}</p>}

      <ConfirmPaidModal
        open={!!confirmPaid}
        amount={perHead}
        yape={m.yape}
        guestName={confirmPaid && confirmPaid !== uid ? firstName(nameOf(confirmPaid)) : null}
        onCancel={() => setConfirmPaid(null)}
        onConfirm={() => {
          const target = confirmPaid;
          setConfirmPaid(null);
          if (target && controls(m, uid, target)) act.run(() => togglePaid(m.id, target, true));
        }}
      />

      {guestForm && user && (
        <GuestModal
          full={confirmed.length >= cap}
          onCancel={() => setGuestForm(false)}
          onSave={(input) =>
            act.run(async () => {
              await addGuest(user, m.id, input, ctx);
              setGuestForm(false);
              void notify(user, "roster", m.id);
            })
          }
          busy={act.busy}
          error={act.error}
        />
      )}

      {removing && m.players?.[removing] && (
        <RemovePlayerModal
          name={nameOf(removing)}
          host={m.players[removing].guestOf === uid ? "me" : hostOf(removing)}
          inWaitlist={m.players[removing].status === "waitlist"}
          paid={!!m.priceTotal && m.players[removing].paid}
          amount={perHead}
          nextUp={m.players[removing].status === "in" && waitlist[0] ? nameOf(waitlist[0].uid) : null}
          onCancel={() => setRemoving(null)}
          onConfirm={() => {
            const target = removing;
            setRemoving(null);
            if (user)
              act.run(async () => {
                if (m.players?.[target]?.guestOf === user.uid) await dropGuest(user, m.id, target, ctx);
                else await removePlayer(user, m.id, target, ctx);
                void notify(user, "roster", m.id);
              });
          }}
        />
      )}

      {state === "upcoming" && (
        <div className="sticky-cta">
          {!user || (!group.loading && !isMember) ? (
            <Link
              className="btn btn-primary btn-lg btn-block"
              href={`/join/${m.groupCode}?next=${encodeURIComponent(`/matches/${m.id}`)}`}
            >
              Unirme al grupo para confirmar
            </Link>
          ) : (
            <>
            {(myPenalty || me?.penalty) && me?.status !== "in" && (
              <p className="penalty-note">
                🟥 <b>Faltaste a «{(myPenalty ?? penaltyOf(uid!))?.title ?? "la pichanga anterior"}».</b> En esta pichanga no tienes prioridad: vas al final de
                la lista de espera y, si a 3 horas del partido todavía queda cupo, entras.
              </p>
            )}
            <div className="row">
              <div className="grow">
                <StatusPill status={me?.status ?? null} />
                {me?.status === "waitlist" && (
                  <div className="muted small">
                    Puesto {waitlist.findIndex((p) => p.uid === uid) + 1} en espera
                    {me.penalty && " · sin prioridad por falta"}
                  </div>
                )}
              </div>
              {me?.status !== "in" && me?.status !== "waitlist" && (
                <button className="btn btn-primary btn-lg" style={{ minWidth: 120 }} disabled={!ready || act.busy} onClick={() =>
                    act.run(async () => {
                      await rsvp(user, m.id, "in", ctx, !!myPenalty);
                      void notify(user, "roster", m.id);
                    })
                  }>
                  {act.busy
                    ? "…"
                    : myPenalty && (confirmed.length >= cap || start - Date.now() > PENALTY_OPEN_MS)
                      ? "Anotarme sin prioridad"
                      : confirmed.length >= cap
                        ? "Anotarme en espera"
                        : "Voy"}
                </button>
              )}
              {me?.status !== "out" && (
                <button className="btn btn-lg btn-danger" disabled={!ready || act.busy} onClick={() =>
                    act.run(async () => {
                      await rsvp(user, m.id, "out", ctx);
                      void notify(user, "roster", m.id);
                    })
                  }>
                  {me ? "Me bajo" : "No voy"}
                </button>
              )}
            </div>
            </>
          )}
          {user && isMember && (
            <div className="row" style={{ marginTop: 8, alignItems: "center" }}>
              <button
                className="btn btn-sm btn-ghost"
                disabled={!ready || act.busy}
                onClick={() => setGuestForm(true)}
              >
                ＋ Llevo un invitado
              </button>
              {myGuests.length > 0 && (
                <span className="muted small grow">
                  Tus invitados: {myGuests.map((g) => `${firstName(g.name)}${g.status === "waitlist" ? " (en espera)" : ""}`).join(", ")}
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function MvpSection({
  m,
  state,
  uid,
  canManage,
  myVote,
  tally,
  nameOf,
  photoOf,
  mvpId,
  act,
}: {
  m: Match;
  state: ReturnType<typeof matchState>;
  uid: string | null;
  canManage: boolean;
  myVote: string | undefined;
  tally: { uid: string; votes: number }[];
  nameOf: (u: string) => string;
  photoOf: (u: string) => string | null;
  mvpId: string | null;
  act: ReturnType<typeof useAction>;
}) {
  const { user } = useAuth();
  // Los que faltaron no votan ni aparecen para votar
  const confirmed = playersOf(m).filter((p) => p.status === "in" && !p.noShow);
  const iPlayed = !!uid && m.players?.[uid]?.status === "in" && !m.players[uid].noShow;
  // Votan los que jugaron con cuenta; los invitados no votan (pero sí se puede votar por ellos)
  const voters = confirmed.filter((p) => !p.guestOf).length;
  return (
    <section id="mvp" className="anchor">
      <h2>MVP del partido</h2>
      {mvpId && (
        <div className="mvp-card" style={{ marginBottom: 10 }}>
          <Avatar name={nameOf(mvpId)} src={photoOf(mvpId)} size={64} />
          <div>
            <div className="kicker" style={{ color: "var(--gold)" }}>★ Figura del partido</div>
            <div className="display" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{nameOf(mvpId)}</div>
            <div className="muted small">{tally[0]?.votes} voto{tally[0]?.votes === 1 ? "" : "s"}</div>
          </div>
        </div>
      )}
      {iPlayed && (
        <div className="card">
          <p className="muted small" style={{ marginTop: 0 }}>
            {myVote ? "Tu voto quedó registrado. Puedes cambiarlo." : "¿Quién la rompió hoy? No puedes votarte a ti mismo."}
          </p>
          <div className="vote-grid">
            {confirmed
              .filter((p) => p.uid !== uid)
              .map((p) => (
                <button key={p.uid} className={`vote-btn ${myVote === p.uid ? "selected" : ""}`} onClick={() => act.run(() => voteMvp(user!, m, p.uid))}>
                  <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={30} />
                  {nameOf(p.uid)}
                </button>
              ))}
          </div>
        </div>
      )}
      {!iPlayed && state === "finished" && (
        <p className="muted small">
          {user ? (
            "Solo votan los que jugaron esta pichanga."
          ) : (
            <>
              <Link href={`/login?next=${encodeURIComponent(`/matches/${m.id}#mvp`)}`}>Entra con Google</Link> para votar si jugaste.
            </>
          )}
        </p>
      )}
      {tally.length > 0 && (
        <div className="card">
          {tally.map((t, i) => (
            <div key={t.uid} className="row between" style={{ padding: "4px 0" }}>
              <span>
                {i === 0 ? <span style={{ color: "var(--gold)" }}>★ </span> : ""}
                <b>{nameOf(t.uid)}</b>
              </span>
              <span className="muted">
                {t.votes} voto{t.votes > 1 ? "s" : ""}
              </span>
            </div>
          ))}
          <p className="muted small" style={{ marginBottom: 0 }}>
            {tally.reduce((s, t) => s + t.votes, 0)} de {voters} votaron.
          </p>
        </div>
      )}
      {canManage && (
        <form
          className="card row"
          style={{ marginTop: 10 }}
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            act.run(() => setScore(m.id, Number(fd.get("a")), Number(fd.get("b"))));
          }}
        >
          <span className="muted small">Resultado:</span>
          <input name="a" type="number" min="0" defaultValue={m.scoreA ?? ""} placeholder={TEAM_NAMES.A} style={{ width: 90 }} />
          <span>–</span>
          <input name="b" type="number" min="0" defaultValue={m.scoreB ?? ""} placeholder={TEAM_NAMES.B} style={{ width: 90 }} />
          <button className="btn btn-sm">Guardar</button>
        </form>
      )}
    </section>
  );
}

/** Si el link trae #mvp (el mensaje de WhatsApp o el aviso push), baja a la votación cuando la página ya cargó. */
function useScrollToMvp(ready: boolean) {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (!ready || done || location.hash !== "#mvp") return;
    // Se espera un momento a que carguen miembros y la cancha para que la posición no salte
    const t = setTimeout(() => {
      const el = document.getElementById("mvp");
      if (!el) return;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.classList.add("flash");
      setDone(true);
    }, 600);
    return () => clearTimeout(t);
  }, [ready, done]);
}

function downloadIcs(m: Match, url: string) {
  const ics = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s: string) => s.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const start = new Date(startMs(m));
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pichanga//ES",
    "BEGIN:VEVENT",
    `UID:pichanga-${m.id}@pichanga`,
    `DTSTAMP:${ics(new Date())}`,
    `DTSTART:${ics(start)}`,
    `DTEND:${ics(end)}`,
    `SUMMARY:${esc(`⚽ ${m.title} (${m.format}v${m.format})`)}`,
    `LOCATION:${esc(m.location)}`,
    `DESCRIPTION:${esc(url)}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT3H",
    "ACTION:DISPLAY",
    "DESCRIPTION:Hoy hay pichanga",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar;charset=utf-8" }));
  a.download = `pichanga-${m.id}.ics`;
  a.click();
}

/** Formulario para cambiar nombre, fecha/hora o cancha. Avisa a los confirmados si algo cambió. */
function EditDetails({ m, onDone }: { m: Match; onDone: (changed: boolean) => void }) {
  const act = useAction();
  const initial = toLocalInput(new Date(startMs(m)));
  return (
    <form
      className="card form"
      style={{ marginTop: 12 }}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const input = {
          title: String(fd.get("title") ?? ""),
          startsAt: String(fd.get("startsAt") ?? ""),
          location: String(fd.get("location") ?? ""),
          mapsUrl: String(fd.get("mapsUrl") ?? ""),
        };
        const changed = input.startsAt !== initial || input.location.trim() !== m.location;
        act.run(async () => {
          await updateMatchDetails(m.id, input);
          onDone(changed);
        });
      }}
    >
      <label>
        Nombre
        <input name="title" defaultValue={m.title} maxLength={60} />
      </label>
      <div className="grid-2">
        <label>
          Fecha y hora
          <input name="startsAt" type="datetime-local" defaultValue={initial} required />
        </label>
        <label>
          Cancha
          <input name="location" defaultValue={m.location} required maxLength={80} />
        </label>
      </div>
      <label>
        Link de Google Maps (opcional)
        <input name="mapsUrl" type="url" defaultValue={m.mapsUrl ?? ""} placeholder="https://maps.app.goo.gl/…" />
      </label>
      <p className="muted small" style={{ margin: 0 }}>Si cambias la fecha o la cancha, les llega un aviso a los confirmados.</p>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-ghost" onClick={() => onDone(false)}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={act.busy}>
          {act.busy ? "Guardando…" : "Guardar cambios"}
        </button>
      </div>
      {act.error && <p className="error">{act.error}</p>}
    </form>
  );
}

/** Confirmación antes de bajar a alguien (solo organizador/admin). */
function RemovePlayerModal({
  name,
  host,
  inWaitlist,
  paid,
  amount,
  nextUp,
  onCancel,
  onConfirm,
}: {
  name: string;
  /** Invitado: "me" si es mío; si no, el nombre de quien lo trajo */
  host?: string | null;
  inWaitlist: boolean;
  paid: boolean;
  amount: number | null;
  nextUp: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const first = firstName(name);
  return (
    <Modal open onClose={onCancel} label={`Bajar a ${name}`}>
      <div className="kicker" style={{ color: "var(--red)" }}>Bajar jugador</div>
      <h3 style={{ fontSize: 28, margin: "6px 0 10px" }}>¿{first} no irá?</h3>
      <p style={{ margin: 0 }}>
        {inWaitlist ? (
          <>Sale de la lista de espera y pasa a «No van».</>
        ) : (
          <>
            Sale de los confirmados y pasa a «No van».{" "}
            {nextUp ? <>Entra <b>{firstName(nextUp)}</b> desde la lista de espera.</> : <>Queda un cupo libre.</>}
          </>
        )}{" "}
        {host === "me" ? (
          <>Le llegará un aviso al resto del grupo.</>
        ) : host ? (
          <>Es invitado de {firstName(host)}: le llegará un aviso a {firstName(host)} y al resto del grupo.</>
        ) : (
          <>Le llegará un aviso a {first} y al resto del grupo.</>
        )}
      </p>
      {paid && (
        <p className="warn-box" style={{ marginTop: 12, marginBottom: 0 }}>
          ⚠️ {first} ya {host === "me" ? "tiene su cuota pagada" : "pagó su cuota"}{amount ? <> ({soles(amount)})</> : null}. Acuérdate de devolvérsela o de cuadrarla con quien entre.
        </p>
      )}
      <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={onCancel}>
          Mejor no
        </button>
        <button className="btn btn-danger" onClick={onConfirm}>
          Sí, no irá
        </button>
      </div>
    </Modal>
  );
}

const GUEST_POSITIONS: { key: Position; abbr: string }[] = [
  { key: "GK", abbr: "ARQ" },
  { key: "DEF", abbr: "DEF" },
  { key: "MID", abbr: "MED" },
  { key: "FWD", abbr: "DEL" },
  { key: "ANY", abbr: "Todo" },
];

/** «Llevo un invitado»: nombre y posición. Juega con nivel 3 y solo existe en esta pichanga. */
function GuestModal({
  full,
  busy,
  error,
  onCancel,
  onSave,
}: {
  full: boolean;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (input: { name: string; position: Position }) => void;
}) {
  const [position, setPosition] = useState<Position>("ANY");
  return (
    <Modal open onClose={onCancel} label="Llevo un invitado">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          onSave({ name: String(new FormData(e.currentTarget).get("name") ?? ""), position });
        }}
      >
        <div className="kicker">Invitado</div>
        <h3 style={{ fontSize: 28, margin: "6px 0 4px" }}>¿A quién traes?</h3>
        <label>
          Nombre
          <input name="name" required minLength={2} maxLength={20} placeholder="Ej. Pepe (primo de Lucho)" autoFocus />
        </label>
        <div>
          <div className="muted small" style={{ marginBottom: 6 }}>Posición: {ROLE_LABEL[position]}</div>
          <div className="seg seg-5">
            {GUEST_POSITIONS.map((p) => (
              <label key={p.key}>
                <input type="radio" name="guest-pos" checked={position === p.key} onChange={() => setPosition(p.key)} />
                <span>{p.abbr}</span>
              </label>
            ))}
          </div>
        </div>
        <p className="muted small" style={{ margin: 0 }}>
          Juega solo esta pichanga, con nivel 3 para armar equipos. Tú lo mueves en la cancha, marcas su pago y lo bajas si no viene.
          No hace falta que tú vayas. {full ? <b>Ya está completo: entra a la lista de espera.</b> : null}
        </p>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={busy}>
            {busy ? "…" : full ? "Anotarlo en espera" : "Anotarlo"}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
      </form>
    </Modal>
  );
}

/** Goles por jugador, por equipo. Quien organiza o un admin los anota con − / +; el resto solo los ve. */
function GoalsSection({
  m,
  confirmed,
  canManage,
  label,
  act,
}: {
  m: Match;
  confirmed: ReturnType<typeof playersOf>;
  canManage: boolean;
  label: (u: string, short?: boolean) => string;
  act: ReturnType<typeof useAction>;
}) {
  const goalsOf = (u: string) => m.goals?.[u] ?? 0;
  const row = (p: (typeof confirmed)[number]) =>
    !canManage && goalsOf(p.uid) === 0 ? null : (
      <div key={p.uid} className="goal-row">
        <span className="grow">{label(p.uid)}</span>
        {canManage ? (
          <span className="stepper">
            <button
              className="btn btn-sm btn-ghost"
              aria-label={`Quitar gol a ${label(p.uid)}`}
              disabled={act.busy || goalsOf(p.uid) === 0}
              onClick={() => act.run(() => setGoals(m.id, p.uid, goalsOf(p.uid) - 1))}
            >
              −
            </button>
            <span className="n">{goalsOf(p.uid)}</span>
            <button
              className="btn btn-sm"
              aria-label={`Sumar gol a ${label(p.uid)}`}
              disabled={act.busy}
              onClick={() => act.run(() => setGoals(m.id, p.uid, goalsOf(p.uid) + 1))}
            >
              +
            </button>
          </span>
        ) : (
          <b>⚽ {goalsOf(p.uid)}</b>
        )}
      </div>
    );
  const loose = confirmed.filter((p) => p.team !== "A" && p.team !== "B");
  return (
    <>
      <h2>Goles</h2>
      {canManage && (
        <p className="muted small" style={{ marginTop: -6 }}>
          Anota quién hizo los goles: suman a la tabla de estadísticas del grupo.
        </p>
      )}
      {(["A", "B"] as const).map((t) => {
        const players = confirmed.filter((p) => p.team === t);
        const total = players.reduce((s, p) => s + goalsOf(p.uid), 0);
        const score = t === "A" ? m.scoreA : m.scoreB;
        const rows = players.map(row).filter(Boolean);
        if (!rows.length) return null;
        return (
          <div key={t} className="card" style={{ marginBottom: 8 }}>
            <div className="row between">
              <span className="kicker">
                {t === "A" ? "⚪" : "🔵"} {TEAM_NAMES[t]}
              </span>
              {canManage && score != null && (
                <span className="small" style={{ color: total === score ? "var(--muted)" : "var(--gold)" }}>
                  {total} de {score} goles anotados
                </span>
              )}
            </div>
            {rows}
          </div>
        );
      })}
      {loose.length > 0 && canManage && <div className="card">{loose.map(row)}</div>}
    </>
  );
}
