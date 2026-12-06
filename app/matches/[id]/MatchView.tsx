"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth, useGroup, useGroupMatches, useGroupStats, useMatch, useMembers } from "@/lib/hooks";
import { changeFormat, deleteMatch, updateMatchDetails, removePlayer, reshuffle, rsvp, setScore, setTeamMode, takeSlot, togglePaid, undoBalance, voteMvp } from "@/lib/data";
import { useState } from "react";
import { ConfirmPaidModal, FieldPayment, Modal } from "@/components/Payment";
import { notify } from "@/lib/push";
import { FORMATS, formationSlots } from "@/lib/formations";
import { matchState, mvpTally, mvpWinner, playerScore, playersOf, startMs, type Match } from "@/lib/model";
import { fmtDate, relative, toLocalInput } from "@/lib/time";
import { firstName, previewVersion, soles } from "@/lib/util";
import { Avatar, Kit } from "@/components/ui";
import { Pitch, TEAM_COLORS, TEAM_NAMES } from "@/components/Pitch";
import { Loading, ShareButtons, useAction } from "@/components/forms";
import { DateBlock, SlotsBar, StatusPill } from "@/components/MatchCard";

export function MatchView({ id }: { id: string }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const match = useMatch(id);
  const m = match.data;
  const group = useGroup(m?.groupId, user?.uid);
  const isMember = !!user && !!group.data?.memberIds.includes(user.uid);
  const members = useMembers(m?.groupId, isMember);
  const groupMatches = useGroupMatches(m?.groupId, isMember);
  const { stats, ctx } = useGroupStats(group.data, members.data, groupMatches.data);
  const act = useAction();
  const [confirmPaid, setConfirmPaid] = useState(false);
  const [editing, setEditing] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  if (match.loading || loading) return <Loading />;
  if (!m) return <div className="card" style={{ marginTop: 24 }}>Esta pichanga no existe o fue cancelada.</div>;

  const uid = user?.uid ?? null;
  const canManage = !!uid && (m.createdBy === uid || !!group.data?.adminIds?.includes(uid));
  const state = matchState(m);
  const cap = m.format * 2;
  const start = startMs(m);

  const players = playersOf(m);
  const confirmed = players.filter((p) => p.status === "in");
  const waitlist = players.filter((p) => p.status === "waitlist");
  const out = players.filter((p) => p.status === "out");
  const me = uid ? m.players?.[uid] : undefined;
  const pending = isMember ? stats.filter((s) => !m.players?.[s.uid]) : [];
  // El organizador/admin puede bajar a otros mientras la pichanga no empieza
  const canRemove = (u: string) => canManage && state === "upcoming" && u !== uid;

  const tally = mvpTally(m);
  const mvpId = mvpWinner(m);
  const myVote = uid ? m.votes?.[uid] : undefined;
  const nameOf = (u: string) => ctx.members[u]?.name ?? m.players?.[u]?.name ?? "—";
  const photoOf = (u: string) => (ctx.members[u] ? ctx.members[u].photoURL : m.players?.[u]?.photo) ?? null;

  const scoreOf = (t: "A" | "B") =>
    confirmed.filter((p) => p.team === t).reduce((s, p) => s + playerScore(ctx.members[p.uid]?.rating ?? 3, ctx.mvps[p.uid] ?? 0), 0);
  // Cuota exacta (dos decimales): el total entre los jugadores del formato completo (8v8 → 16)
  const perHead = m.priceTotal ? m.priceTotal / cap : null;
  // Si todavía no se llena, cuánto saldría entre los confirmados de hoy
  const perHeadNow = m.priceTotal && confirmed.length > 0 && confirmed.length < cap ? m.priceTotal / confirmed.length : null;

  // ?v= cambia cuando cambia la lista: WhatsApp guarda la vista previa por link, así que un link nuevo
  // le obliga a generar la vista previa con el conteo de ahora y no la de la primera vez que se compartió
  const v = previewVersion({ confirmed: confirmed.length, format: m.format, title: m.title, location: m.location ?? "", startsMs: start });
  const url = typeof window !== "undefined" ? `${location.origin}/matches/${m.id}?v=${v}` : "";
  // Lista de WhatsApp: los dos últimos números son para los arqueros (🧤). Si alguien ya está en el arco
  // de la cancha, va ahí; el resto se ordena por llegada desde arriba.
  const slotsOf = formationSlots(m.format);
  const isKeeper = (p: (typeof confirmed)[number]) => p.team !== null && p.slot !== null && slotsOf[p.slot]?.role === "GK";
  const keepers = confirmed.filter(isKeeper).slice(0, 2);
  const lineup: (string | null)[] = Array.from({ length: cap }, () => null);
  keepers.forEach((p, i) => (lineup[cap - 1 - i] = p.name));
  for (const p of confirmed.filter((p) => !keepers.includes(p))) {
    const free = lineup.indexOf(null);
    if (free >= 0) lineup[free] = p.name;
  }
  // El clásico mensaje de lista de WhatsApp, pero generado por la app y con link para confirmar
  const waText = [
    `⚽ *${m.title}* — ${m.format}v${m.format}`,
    `📅 ${fmtDate(start, { weekday: "long" })}`,
    `📍 ${m.location}`,
    "",
    ...lineup.map((name, i) => `${i + 1}. ${i >= cap - 2 ? "🧤 " : ""}${name ?? ""}`),
    waitlist.length ? `\n⏳ En espera: ${waitlist.map((p) => firstName(p.name)).join(", ")}` : "",
    "",
    confirmed.length < cap ? `Faltan ${cap - confirmed.length}. Confirma con un toque 👇` : "¡Completo! Lista de espera 👇",
  ].join("\n");

  const ready = !isMember || (!members.loading && !groupMatches.loading);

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
              {perHeadNow && (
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

      <Pitch
        format={m.format}
        players={players}
        meId={uid}
        canPick={m.teamMode === "free" && me?.status === "in" && state === "upcoming"}
        onPick={(team, slot) => act.run(() => takeSlot(user!, m.id, team, slot))}
        mvpId={mvpId}
        photoOf={photoOf}
        balance={isMember ? { a: scoreOf("A"), b: scoreOf("B") } : null}
      />
      {state === "upcoming" && (
        <p className="muted small" style={{ marginTop: 0 }}>
          {m.teamMode === "balanced"
            ? "Equipos automáticos: la app los reequilibra con cada confirmación según nivel, MVPs y posición."
            : me?.status === "in"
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
        canCollect={!!uid && (m.fieldPaidBy ? m.fieldPaidBy === uid : canManage) && !!m.priceTotal && state !== "finished"}
        roster={confirmed.map((p) => ({ name: nameOf(p.uid), paid: p.paid }))}
        url={url}
      />

      {state !== "upcoming" && confirmed.length > 1 && (
        <MvpSection m={m} uid={uid} canManage={canManage} myVote={myVote} tally={tally} nameOf={nameOf} photoOf={photoOf} mvpId={mvpId} act={act} />
      )}

      <h2>Confirmados ({confirmed.length})</h2>
      <div className="card">
        {confirmed.length === 0 && <span className="muted">Nadie aún. ¡Sé el primero!</span>}
        <div className="sheet">
          {confirmed.map((p, i) => (
            <div key={p.uid} className="sheet-row">
              <span className="num">{i + 1}</span>
              <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={36} />
              <span className="grow pname-row">
                {nameOf(p.uid)}
                {p.team && (
                  <span className="muted small" style={{ fontWeight: 500 }}>
                    {" "}· {TEAM_NAMES[p.team]}
                  </span>
                )}
              </span>
              {m.priceTotal ? (
                canManage || p.uid === uid ? (
                  <button
                    className={`btn btn-sm ${p.paid ? "" : "btn-ghost"}`}
                    onClick={() =>
                      // Un jugador que no es admin confirma antes de marcarse como pagado
                      !canManage && !p.paid ? setConfirmPaid(true) : act.run(() => togglePaid(m.id, p.uid, !p.paid))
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

      {waitlist.length > 0 && (
        <>
          <h2>Lista de espera ({waitlist.length})</h2>
          <div className="card bench">
            {waitlist.map((p, i) => (
              <span key={p.uid} className="chip">
                <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={28} />
                {i + 1}. {nameOf(p.uid)}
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
          <div className="card bench">
            {pending.map((p) => (
              <span key={p.uid} className="chip">
                <Avatar name={p.name} src={p.photoURL} size={28} />
                {firstName(p.name)}
              </span>
            ))}
          </div>
        </>
      )}

      {out.length > 0 && (
        <>
          <h2>No van ({out.length})</h2>
          <div className="card bench">
            {out.map((p) => (
              <span key={p.uid} className="chip" style={{ opacity: 0.7 }}>
                <Avatar name={nameOf(p.uid)} src={photoOf(p.uid)} size={28} />
                {firstName(nameOf(p.uid))}
              </span>
            ))}
          </div>
        </>
      )}

      <h2>Pásalo al grupo</h2>
      <div className="card stack">
        <ShareButtons text={waText} url={url} />
        <button className="btn btn-ghost" onClick={() => downloadIcs(m, url)}>Agregar a mi calendario</button>
      </div>

      {canManage && (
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
        open={confirmPaid}
        amount={perHead}
        yape={m.yape}
        onCancel={() => setConfirmPaid(false)}
        onConfirm={() => {
          setConfirmPaid(false);
          if (uid) act.run(() => togglePaid(m.id, uid, true));
        }}
      />

      {removing && m.players?.[removing] && (
        <RemovePlayerModal
          name={nameOf(removing)}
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
                await removePlayer(user, m.id, target, ctx);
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
            <div className="row">
              <div className="grow">
                <StatusPill status={me?.status ?? null} />
                {me?.status === "waitlist" && (
                  <div className="muted small">Puesto {waitlist.findIndex((p) => p.uid === uid) + 1} en espera</div>
                )}
              </div>
              {me?.status !== "in" && me?.status !== "waitlist" && (
                <button className="btn btn-primary btn-lg" style={{ minWidth: 120 }} disabled={!ready || act.busy} onClick={() =>
                    act.run(async () => {
                      await rsvp(user, m.id, "in", ctx);
                      void notify(user, "roster", m.id);
                    })
                  }>
                  {act.busy ? "…" : confirmed.length >= cap ? "Anotarme en espera" : "Voy"}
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
          )}
        </div>
      )}
    </>
  );
}

function MvpSection({
  m,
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
  const confirmed = playersOf(m).filter((p) => p.status === "in");
  const iPlayed = !!uid && m.players?.[uid]?.status === "in";
  return (
    <>
      <h2>MVP del partido</h2>
      {mvpId && (
        <div className="mvp-card" style={{ marginBottom: 10 }}>
          <Avatar name={nameOf(mvpId)} src={photoOf(mvpId)} size={64} />
          <div>
            <div className="kicker" style={{ color: "var(--gold)" }}>★ Figura del partido</div>
            <div className="display" style={{ fontSize: 30, fontWeight: 800, lineHeight: 1 }}>{nameOf(mvpId)}</div>
            <div className="muted small">{tally[0]?.votes} votos</div>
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
            {tally.reduce((s, t) => s + t.votes, 0)} de {confirmed.length} votaron.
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
    </>
  );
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
  inWaitlist,
  paid,
  amount,
  nextUp,
  onCancel,
  onConfirm,
}: {
  name: string;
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
        Le llegará un aviso a {first} y al resto del grupo.
      </p>
      {paid && (
        <p className="warn-box" style={{ marginTop: 12, marginBottom: 0 }}>
          ⚠️ {first} ya pagó su cuota{amount ? <> ({soles(amount)})</> : null}. Acuérdate de devolvérsela o de cuadrarla con quien entre.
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
