"use client";

import { useRef, useState } from "react";
import type { User } from "firebase/auth";
import { deleteMatchPhoto, uploadMatchPhoto } from "@/lib/data";
import { useMatchPhotos } from "@/lib/hooks";
import type { Match, MatchPhoto } from "@/lib/model";
import { firstName } from "@/lib/util";
import { useAction } from "./forms";
import { Modal } from "./Payment";

/** Fotos de la pichanga: las suben los que jugaron (varias a la vez) y las ve todo el que abre la pichanga. */
export function MatchPhotos({ m, user, myName, canManage }: { m: Match; user: User | null; myName: string; canManage: boolean }) {
  const photos = useMatchPhotos(m.id);
  const act = useAction();
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [open, setOpen] = useState<MatchPhoto | null>(null);
  const iPlayed = !!user && m.players?.[user.uid]?.status === "in";
  const list = photos.data;
  if (!iPlayed && list.length === 0) return null;

  const upload = (files: FileList | null) => {
    if (!files?.length || !user) return;
    const all = Array.from(files).slice(0, 20);
    act.run(async () => {
      setProgress({ done: 0, total: all.length });
      try {
        for (const [i, f] of all.entries()) {
          await uploadMatchPhoto(user, m, f, myName);
          setProgress({ done: i + 1, total: all.length });
        }
      } finally {
        setProgress(null);
        if (input.current) input.current.value = "";
      }
    });
  };
  const canDelete = (p: MatchPhoto) => !!user && (p.by === user.uid || canManage);

  return (
    <section id="fotos" className="anchor">
      <h2>📸 Fotos {list.length > 0 && `(${list.length})`}</h2>
      <div className="card">
        {list.length > 0 && (
          <div className="photo-grid">
            {list.map((p) => (
              <button key={p.id} className="photo-thumb" onClick={() => setOpen(p)} aria-label={`Foto de ${p.byName}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
        {iPlayed && (
          <>
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
            <button
              className={`btn btn-block ${list.length ? "btn-ghost" : "btn-primary"}`}
              style={{ marginTop: list.length ? 12 : 0 }}
              disabled={act.busy}
              onClick={() => input.current?.click()}
            >
              {progress ? `Subiendo ${progress.done + 1} de ${progress.total}…` : list.length ? "＋ Subir más fotos" : "📷 Sube las fotos de la pichanga"}
            </button>
            {!list.length && (
              <p className="muted small" style={{ marginBottom: 0 }}>
                La foto del equipo, el golazo, la previa… Puedes elegir varias a la vez. Solo los que jugaron pueden subir.
              </p>
            )}
          </>
        )}
        {act.error && <p className="error small">{act.error}</p>}
      </div>

      <Modal open={!!open} onClose={() => setOpen(null)} label="Foto de la pichanga">
        {open && (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={open.url} alt="" className="photo-full" />
            <div className="row between" style={{ marginTop: 10 }}>
              <span className="muted small">Subida por {firstName(open.byName)}</span>
              <span className="row" style={{ gap: 6 }}>
                <a className="btn btn-sm btn-ghost" href={open.url} target="_blank" rel="noreferrer">Abrir</a>
                {canDelete(open) && (
                  <button
                    className="btn btn-sm btn-danger"
                    disabled={act.busy}
                    onClick={() => {
                      if (!confirm("¿Borrar esta foto?")) return;
                      const p = open;
                      act.run(async () => {
                        await deleteMatchPhoto(user!, m.id, p);
                        setOpen(null);
                      });
                    }}
                  >
                    Borrar
                  </button>
                )}
              </span>
            </div>
            <button className="btn btn-block" style={{ marginTop: 10 }} onClick={() => setOpen(null)}>Cerrar</button>
          </>
        )}
      </Modal>
    </section>
  );
}
