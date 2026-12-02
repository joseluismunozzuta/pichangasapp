"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth, useMyGroups, useUpcoming } from "@/lib/hooks";
import { createGroup, displayName, joinGroup } from "@/lib/data";
import { Loading, useAction } from "@/components/forms";
import { MatchCard } from "@/components/MatchCard";
import { startMs } from "@/lib/model";

export default function Home() {
  const { user, loading } = useAuth();
  if (loading) return <Loading />;
  if (!user) return <Landing />;
  return <Dashboard />;
}

function Dashboard() {
  const { user } = useAuth();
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
      <h1>Hola, {displayName(user!).split(" ")[0]} 👋</h1>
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
            <Link key={g.id} href={`/groups/${g.id}`} className="card match-link row between">
              <div>
                <h3 style={{ fontSize: 16 }}>{g.name}</h3>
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
            create.run(async () => router.push(`/groups/${await createGroup(user!, name)}`));
          }}
        >
          <h3>Crear un grupo</h3>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Los de la promo, Fulbito martes…" required />
          <button className="btn btn-primary" disabled={create.busy}>{create.busy ? "…" : "Crear grupo"}</button>
          {create.error && <p className="error">{create.error}</p>}
        </form>
        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            join.run(async () => router.push(`/groups/${await joinGroup(user!, code)}`));
          }}
        >
          <h3>Unirme con código</h3>
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Ej. K7P2QX" required />
          <button className="btn" disabled={join.busy}>{join.busy ? "…" : "Unirme"}</button>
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
        <h1>La pichanga se arma aquí, no en un chat de 300 mensajes.</h1>
        <p className="muted" style={{ fontSize: 18 }}>
          Crea el partido, comparte el link en el grupo de WhatsApp y cada uno confirma con un toque. Mira en vivo cómo van quedando
          los equipos en la cancha.
        </p>
        <div className="row" style={{ marginTop: 18 }}>
          <Link href="/login" className="btn btn-primary btn-lg">
            Empezar gratis
          </Link>
        </div>
      </section>
      <div className="features">
        {[
          ["⚡", "Confirma en 1 toque", "Voy / No voy. Si está lleno, entras a la lista de espera y subes solo si alguien se baja."],
          ["🟩", "Alineaciones en vivo", "Los confirmados aparecen en la cancha con su formación, como en la previa de un partido."],
          ["⚖️", "Equipos parejos", "Elige tu puesto o deja que la app arme equipos balanceados por nivel."],
          ["🏆", "MVP del partido", "Al terminar, todos votan al mejor. Los MVPs suman en tu perfil."],
        ].map(([icon, t, d]) => (
          <div key={t} className="card">
            <div style={{ fontSize: 24 }}>{icon}</div>
            <h3 style={{ marginTop: 6 }}>{t}</h3>
            <p className="muted small" style={{ margin: 0 }}>{d}</p>
          </div>
        ))}
      </div>
    </>
  );
}
