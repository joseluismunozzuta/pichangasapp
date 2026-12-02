"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth, useMyGroups, useUpcoming } from "@/lib/hooks";
import { createGroup, joinGroup } from "@/lib/data";
import { Crest, Logo } from "@/components/ui";
import { Loading, useAction } from "@/components/forms";
import { MatchCard } from "@/components/MatchCard";
import { startMs, type PlayerRow } from "@/lib/model";
import { Pitch } from "@/components/Pitch";

export default function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Landing />;
  return <Dashboard />;
}

function Dashboard() {
  const { user, profile } = useAuth();
  const router = useRouter();
  const groups = useMyGroups(user!.uid);
  const matches = useUpcoming(groups.data.map((g) => g.id));
  const create = useAction();
  const join = useAction();
  const [name, setName] = useState("");
  const [code, setCode] = useState("");

  const pending = matches.data.filter((m) => !m.players?.[user!.uid] && startMs(m) > Date.now());

  return (
    <>
      <div className="kicker" style={{ marginTop: 26 }}>Bienvenido de vuelta</div>
      <h1 style={{ marginTop: 4 }}>Hola, {profile?.nickname}</h1>
      {pending.length > 0 ? (
        <p className="muted">
          Tienes <b style={{ color: "var(--warn)" }}>{pending.length}</b> pichanga{pending.length > 1 ? "s" : ""} esperando tu respuesta.
        </p>
      ) : (
        <p className="muted">Estás al día con tus pichangas.</p>
      )}

      <h2>Próximas pichangas</h2>
      {groups.loading || matches.loading ? (
        <Loading />
      ) : matches.data.length ? (
        <div className="stack">
          {matches.data.map((m) => (
            <MatchCard key={m.id} m={m} uid={user!.uid} showGroup />
          ))}
        </div>
      ) : (
        <div className="card muted">No hay pichangas programadas. Entra a un grupo y crea una.</div>
      )}

      <h2>Mis grupos</h2>
      {groups.error && <p className="error">{groups.error}</p>}
      {groups.data.length ? (
        <div className="stack">
          {groups.data.map((g) => (
            <Link key={g.id} href={`/groups/${g.id}`} className="card group-link">
              <Crest name={g.name} size={40} />
              <div className="grow">
                <h3>{g.name}</h3>
                <div className="muted small">
                  {g.memberIds.length} miembro{g.memberIds.length === 1 ? "" : "s"} {g.adminIds?.includes(user!.uid) ? "· eres admin" : ""}
                </div>
              </div>
              <span className="muted">›</span>
            </Link>
          ))}
        </div>
      ) : (
        !groups.loading && <div className="card muted">Aún no estás en ningún grupo.</div>
      )}

      <div className="grid-2" style={{ marginTop: 16 }}>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            create.run(async () => router.push(`/groups/${await createGroup(user!, profile!, name)}`));
          }}
        >
          <h3>Crear un grupo</h3>
          <p className="muted small" style={{ margin: 0 }}>Tu equipo de siempre, la promo, los del trabajo.</p>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Los de la promo, Fulbito martes…" required />
          <button className="btn btn-primary" disabled={create.busy}>{create.busy ? "…" : "Crear grupo"}</button>
          {create.error && <p className="error">{create.error}</p>}
        </form>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            join.run(async () => router.push(`/groups/${await joinGroup(user!, profile!, code)}`));
          }}
        >
          <h3>Unirme con código</h3>
          <p className="muted small" style={{ margin: 0 }}>Pídeselo a quien armó el grupo.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="K7P2QX" required style={{ fontFamily: "var(--font-display)", fontSize: 22, letterSpacing: ".2em", fontWeight: 800 }} />
          <button className="btn btn-blue" disabled={join.busy}>{join.busy ? "…" : "Unirme"}</button>
          {join.error && <p className="error">{join.error}</p>}
        </form>
      </div>
    </>
  );
}

function Landing() {
  return (
    <>
      <section className="hero">
        <div className="row" style={{ gap: 12 }}>
          <Logo size={56} variant="escudo" />
          <span className="kicker">Pichangas PUCP</span>
        </div>
        <h1 style={{ marginTop: 18 }}>
          La pichanga se arma <em>aquí</em>, no en el chat.
        </h1>
        <p className="muted" style={{ fontSize: 18, maxWidth: 560 }}>
          Crea el partido, pasa el link al grupo de WhatsApp y cada uno confirma con un toque. Mira en vivo cómo van quedando los
          equipos en la cancha.
        </p>
        <div className="row" style={{ marginTop: 22 }}>
          <Link href="/login" className="btn btn-primary btn-lg">Entrar con Google</Link>
        </div>
      </section>
      <h2>Así se ve tu próxima pichanga</h2>
      <Pitch format={6} players={DEMO} meId={null} canPick={false} mvpId={null} />
      <div className="features">
        {[
          ["Confirma en 1 toque", "Voy o no voy. Si está lleno entras a la lista de espera y subes solo si alguien se baja."],
          ["Equipos parejos", "Elige tu puesto en la cancha o deja que la app arme equipos balanceados por nivel."],
          ["MVP del partido", "Al final todos votan a la figura. Los MVPs quedan en la tabla del grupo."],
        ].map(([t, d]) => (
          <div key={t} className="card">
            <h3>{t}</h3>
            <p className="muted small" style={{ margin: 0 }}>{d}</p>
          </div>
        ))}
      </div>
    </>
  );
}

// Alineación de ejemplo para la portada
const DEMO: PlayerRow[] = (
  [
    ["Toño", "A", 0], ["Beto", "A", 1], ["Lucho", "A", 2], ["Pepe", "A", 3], ["Flaco", "A", 4],
    ["Chino", "B", 0], ["Pato", "B", 1], ["Gringo", "B", 3], ["Mono", "B", 4], ["Cholo", "B", 5],
  ] as const
).map(([name, team, slot], i) => ({ uid: `d${i}`, name, team, slot, status: "in", paid: false, at: i }));
