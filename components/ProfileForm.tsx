"use client";

import { useRef, useState } from "react";
import { saveProfile, uploadAvatar } from "@/lib/data";
import { useAuth } from "@/lib/hooks";
import type { Position, Profile } from "@/lib/model";
import { useAction } from "./forms";
import { Avatar } from "./ui";

const POSITIONS: { key: Exclude<Position, "ANY">; abbr: string; full: string }[] = [
  { key: "GK", abbr: "ARQ", full: "Arquero" },
  { key: "DEF", abbr: "DEF", full: "Defensa" },
  { key: "MID", abbr: "MED", full: "Medio" },
  { key: "FWD", abbr: "DEL", full: "Delantero" },
];

/** Apodo, posiciones (en orden de preferencia) y foto. Se usa en la bienvenida y en el perfil. */
export function ProfileForm({ submitLabel, onSaved }: { submitLabel: string; onSaved?: () => void }) {
  const { user, profile } = useAuth();
  const suggested = (user?.displayName ?? "").split(" ")[0] ?? "";
  const [nickname, setNickname] = useState(profile?.nickname || suggested);
  const [positions, setPositions] = useState<Position[]>(profile?.positions ?? []);
  const [photoURL, setPhotoURL] = useState<string | null>(profile?.photoURL ?? profile?.googlePhotoURL ?? null);
  const [saved, setSaved] = useState(false);
  const save = useAction();
  const upload = useAction();
  const fileRef = useRef<HTMLInputElement>(null);
  if (!user || !profile) return null;
  const google = profile.googlePhotoURL;

  const toggle = (p: Position) => setPositions((cur) => (cur.includes(p) ? cur.filter((x) => x !== p) : [...cur, p]));

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        save.run(async () => {
          const next: Profile = { nickname, positions, photoURL, googlePhotoURL: google };
          await saveProfile(user, next);
          setSaved(true);
          onSaved?.();
        });
      }}
    >
      <div className="card row" style={{ gap: 16, flexWrap: "nowrap" }}>
        <Avatar name={nickname || "?"} src={photoURL} size={84} />
        <div className="stack grow" style={{ gap: 6 }}>
          <div className="kicker">Tu foto en la cancha</div>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={upload.busy} onClick={() => fileRef.current?.click()}>
              {upload.busy ? "Subiendo…" : "Subir foto"}
            </button>
            {google && photoURL !== google && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPhotoURL(google)}>
                Usar la de Google
              </button>
            )}
            {photoURL && (
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => setPhotoURL(null)}>
                Sin foto
              </button>
            )}
          </div>
          {upload.error && <p className="error" style={{ margin: 0 }}>{upload.error}</p>}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) upload.run(async () => setPhotoURL(await uploadAvatar(user, f)));
            }}
          />
        </div>
      </div>

      <label>
        <span className="kicker">Apodo · así te llamarán en las pichangas</span>
        <input
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
          maxLength={20}
          placeholder="El Chino, Pato, Toño…"
          required
          style={{ fontSize: 22, fontFamily: "var(--font-display)", fontWeight: 700, textTransform: "uppercase" }}
        />
      </label>

      <div>
        <div className="kicker" style={{ marginBottom: 8 }}>¿Dónde juegas? · toca en orden de preferencia</div>
        <div className="pos-grid">
          {POSITIONS.map((p) => {
            const idx = positions.indexOf(p.key);
            return (
              <button type="button" key={p.key} className={`pos-btn ${idx >= 0 ? "on" : ""}`} onClick={() => toggle(p.key)} aria-pressed={idx >= 0}>
                {idx >= 0 && <span className="order">{idx + 1}</span>}
                <span className="abbr">{p.abbr}</span>
                <span className="full">{p.full}</span>
              </button>
            );
          })}
        </div>
        <p className="muted small">Si no eliges ninguna, juegas «donde sea». La primera se usa para ubicarte en la cancha.</p>
      </div>

      <button className="btn btn-primary btn-lg btn-block" disabled={save.busy || upload.busy}>
        {save.busy ? "Guardando…" : submitLabel}
      </button>
      {save.error && <p className="error">{save.error}</p>}
      {saved && !onSaved && <p className="muted small center">Listo, guardado.</p>}
    </form>
  );
}
