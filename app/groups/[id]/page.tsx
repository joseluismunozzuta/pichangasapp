"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { StatsTables } from "@/components/StatsTables";
import { useRouter } from "next/navigation";
import { useAuth, useGroup, useGroupMatches, useGroupStats, useMembers } from "@/lib/hooks";
import { createMatch, leaveGroup, setMemberRating, toggleAdmin } from "@/lib/data";
import { Avatar, Crest } from "@/components/ui";
import { notify } from "@/lib/push";
import { Loading, ShareButtons, useAction } from "@/components/forms";
import { MatchCard } from "@/components/MatchCard";
import { FORMATS, ROLE_LABEL } from "@/lib/formations";
import { nextSaturdayInput } from "@/lib/time";
import { startMs } from "@/lib/model";

export default function GroupPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { user, loading } = useAuth();
  const group = useGroup(id, user?.uid);
  const isMember = !!group.data && !!user && group.data.memberIds.includes(user.uid);
  const members = useMembers(id, isMember);
  const matches = useGroupMatches(id, isMember);
  const { stats, ctx } = useGroupStats(group.data, members.data, matches.data);
  const create = useAction();
  const misc = useAction();
  const [showCreate, setShowCreate] = useState(false);
  // Pestañas: pichangas o tabla de estadísticas (#tabla en el link abre la tabla)
  const [tab, setTab] = useState<"matches" | "table">("matches");
  useEffect(() => {
    if (location.hash === "#tabla") setTab("table");
  }, []);
  const goTab = (t: "matches" | "table") => {
    setTab(t);
    history.replaceState(null, "", t === "table" ? "#tabla" : location.pathname + location.search);
  };

  if (loading) return <Loading />;
  if (!user) {
    router.replace(`/login?next=/groups/${id}`);
    return <Loading />;
  }
  if (group.loading) return <Loading />;
  if (!group.data || !isMember) {
    return <div className="card" style={{ marginTop: 24 }}>No eres parte de este grupo. Pide el link de invitación a algún miembro.</div>;
  }
  const g = group.data;
  const isAdmin = g.adminIds?.includes(user.uid);
  const me = stats.find((s) => s.uid === user.uid);
  const now = Date.now();
  const upcoming = matches.data.filter((m) => startMs(m) > now - 2 * 36e5);
  const past = matches.data.filter((m) => startMs(m) <= now - 2 * 36e5).reverse();
  const inviteUrl = `${location.origin}/join/${g.code}`;
  const open = showCreate || (!matches.loading && upcoming.length === 0);

  return (
    <>
      <div className="row" style={{ marginTop: 24, gap: 14, flexWrap: "nowrap" }}>
        <Crest name={g.name} size={56} />
        <div className="grow">
          <h1 style={{ margin: 0 }}>{g.name}</h1>
          <p className="muted" style={{ margin: "4px 0 0" }}>
            {g.memberIds.length} jugadores {me && me.streak > 1 && <>· llevas {me.streak} pichangas seguidas</>}
          </p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={tab === "matches"} className={tab === "matches" ? "on" : ""} onClick={() => goTab("matches")}>
          ⚽ Pichangas
        </button>
        <button role="tab" aria-selected={tab === "table"} className={tab === "table" ? "on" : ""} onClick={() => goTab("table")}>
          📊 Estadísticas
        </button>
      </div>

      {tab === "table" ? (
        <StatsTables members={members.data} matches={matches.data} meId={user.uid} loading={members.loading || matches.loading} />
      ) : (
      <>
      <div className="card" style={{ marginTop: 16 }}>
        <div className="kicker">Código para invitar</div>
        <div className="code">{g.code}</div>
        <div style={{ marginTop: 10 }}>
          <ShareButtons text={`Únete a «${g.name}» para confirmar las pichangas 👇`} url={inviteUrl} />
        </div>
      </div>

      <h2>Próximas</h2>
      {matches.loading ? (
        <Loading />
      ) : upcoming.length ? (
        <div className="stack">{upcoming.map((m) => <MatchCard key={m.id} m={m} uid={user.uid} />)}</div>
      ) : (
        <div className="card muted">Nada programado. ¡Arma la próxima!</div>
      )}

      <div className="card" style={{ marginTop: 12 }}>
        {!open ? (
          <button className="btn btn-primary btn-block" onClick={() => setShowCreate(true)}>
            + Crear pichanga
          </button>
        ) : (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              create.run(async () => {
                const mid = await createMatch(
                  user,
                  g,
                  {
                    format: Number(fd.get("format")),
                    location: String(fd.get("location") ?? ""),
                    startsAt: String(fd.get("starts_at") ?? ""),
                    title: String(fd.get("title") ?? ""),
                    priceTotal: Number(fd.get("price_total")) || null,
                    mapsUrl: String(fd.get("maps_url") ?? ""),
                    teamMode: fd.get("team_mode") === "free" ? "free" : "balanced",
                    iPlay: fd.get("i_play") === "on",
                  },
                  ctx,
                );
                void notify(user, "created", mid);
                router.push(`/matches/${mid}`);
              });
            }}
          >
            <h3>Nueva pichanga</h3>
            <div>
              <div className="muted small" style={{ marginBottom: 6 }}>Formato</div>
              <div className="seg">
                {FORMATS.map((f) => (
                  <label key={f}>
                    <input type="radio" name="format" value={f} defaultChecked={f === 7} />
                    <span>{f}v{f}</span>
                  </label>
                ))}
              </div>
            </div>
            <label>
              Lugar
              <input name="location" placeholder="Cancha La Bombonera de Surco" required />
            </label>
            <div className="grid-2">
              <label>
                Fecha y hora
                <input name="starts_at" type="datetime-local" defaultValue={nextSaturdayInput()} required />
              </label>
              <label>
                Costo total de la cancha (opcional)
                <input name="price_total" type="number" min="0" step="0.01" inputMode="decimal" placeholder="S/ 180" />
              </label>
            </div>
            <label>
              Link de Google Maps (opcional)
              <input name="maps_url" type="url" placeholder="https://maps.app.goo.gl/…" />
            </label>
            <label>
              Nombre (opcional)
              <input name="title" placeholder="Pichanga del sábado" />
            </label>
            <div>
              <div className="muted small" style={{ marginBottom: 6 }}>¿Cómo se arman los equipos?</div>
              <div className="seg seg-2">
                <label>
                  <input type="radio" name="team_mode" value="balanced" defaultChecked />
                  <span>⚖️ La app los equilibra</span>
                </label>
                <label>
                  <input type="radio" name="team_mode" value="free" />
                  <span>🙋 Cada uno elige</span>
                </label>
              </div>
            </div>
            <label className="row" style={{ color: "var(--text)" }}>
              <input type="checkbox" name="i_play" defaultChecked style={{ width: 18, height: 18 }} /> Yo también juego
            </label>
            <button className="btn btn-primary btn-lg" disabled={create.busy}>{create.busy ? "…" : "Crear y compartir"}</button>
            {create.error && <p className="error">{create.error}</p>}
          </form>
        )}
      </div>

      </>
      )}

      {tab === "table" && (
      <>
      <h2>Miembros</h2>
      <div className="card">
        <div className="sheet">
          {stats.map((m, i) => (
            <div key={m.uid} className="sheet-row">
              <span className="num">{i + 1}</span>
              <Avatar name={m.name} src={m.photoURL} size={38} />
              <div className="grow">
                <div className="pname-row">
                  {m.name} {m.isAdmin && <span className="pill pill-admin">admin</span>}
                </div>
                <div className="muted small">
                  {ROLE_LABEL[m.position]} · {m.played} PJ · {m.mvps > 0 ? <span style={{ color: "var(--gold)" }}>★ {m.mvps} MVP</span> : "sin MVP aún"}
                </div>
              </div>
              {isAdmin && (
                <select
                  value={m.rating}
                  onChange={(e) => misc.run(() => setMemberRating(g.id, m.uid, Number(e.target.value)))}
                  style={{ width: 64, padding: "6px 8px" }}
                  aria-label="Nivel"
                >
                  {[1, 2, 3, 4, 5].map((r) => (
                    <option key={r} value={r}>{r}★</option>
                  ))}
                </select>
              )}
              {isAdmin && m.uid !== user.uid && (
                <button className="btn btn-ghost btn-sm" title="Cambiar rol" onClick={() => misc.run(() => toggleAdmin(g.id, m.uid, !m.isAdmin))}>
                  {m.isAdmin ? "−admin" : "+admin"}
                </button>
              )}
            </div>
          ))}
        </div>
        {isAdmin && (
          <p className="muted small" style={{ marginBottom: 0 }}>
            El nivel (★) se usa para armar equipos parejos. Los MVPs también suman.
          </p>
        )}
        {misc.error && <p className="error">{misc.error}</p>}
      </div>
      </>
      )}

      {tab === "matches" && past.length > 0 && (
        <>
          <h2>Jugadas</h2>
          <div className="stack">{past.map((m) => <MatchCard key={m.id} m={m} uid={user.uid} />)}</div>
        </>
      )}

      <div className="row" style={{ marginTop: 32 }}>
        <Link href="/" className="btn btn-ghost btn-sm">← Inicio</Link>
        <button
          className="btn btn-danger btn-sm"
          onClick={() => {
            if (confirm("¿Seguro que quieres salir del grupo?")) misc.run(async () => (await leaveGroup(user, g.id), router.push("/")));
          }}
        >
          Salir del grupo
        </button>
      </div>
    </>
  );
}
