"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { setFieldPayment, unsetFieldPaid } from "@/lib/data";
import type { Match } from "@/lib/model";
import { soles } from "@/lib/util";
import { fmtDate } from "@/lib/time";
import { notify } from "@/lib/push";
import { useAction } from "./forms";

/** Ventana modal simple (se cierra con Escape o tocando afuera). */
export function Modal({ open, onClose, children, label }: { open: boolean; onClose: () => void; children: React.ReactNode; label: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

/** Confirmación antes de que un jugador se marque como pagado a sí mismo. */
export function ConfirmPaidModal({
  open,
  amount,
  yape,
  guestName,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  amount: number | null;
  yape: Match["yape"];
  /** Si se marca la cuota de un invitado (la paga quien lo trajo) */
  guestName?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} label="Confirmar pago">
      <div className="kicker" style={{ color: "var(--yellow-card)" }}>Antes de marcar</div>
      <h3 style={{ fontSize: 28, margin: "6px 0 10px" }}>{guestName ? `¿Ya pagaste la cuota de ${guestName}?` : "¿Ya pagaste de verdad?"}</h3>
      <p style={{ margin: 0 }}>
        Marca «pagado» <b>solo si ya hiciste el Yape o el pago</b>
        {amount ? <> de {soles(amount)}</> : null}
        {yape ? (
          <>
            {" "}a {yape.name || "quien organiza"} ({formatPhone(yape.number)})
          </>
        ) : null}
        . Todo el grupo verá que {guestName ? `${guestName} pagó` : "pagaste"} y el organizador lo usa para cuadrar la cancha.
      </p>
      <div className="row" style={{ marginTop: 18, justifyContent: "flex-end" }}>
        <button className="btn btn-ghost" onClick={onCancel}>
          Todavía no
        </button>
        <button className="btn btn-primary" onClick={onConfirm}>
          Sí, ya pagué
        </button>
      </div>
    </Modal>
  );
}

export function formatPhone(n: string) {
  const d = n.replace(/\D/g, "");
  return d.length === 9 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : d;
}

/** Tarjeta de pago de la cancha: estado, a quién yapear, comprobante y formulario del organizador. */
export function FieldPayment({
  m,
  user,
  canManage,
  perHead,
  canCollect = false,
  roster = [],
  url = "",
}: {
  m: Match;
  user: User | null;
  canManage: boolean;
  perHead: number | null;
  /** Solo quien reservó la cancha ve el botón para cobrar por WhatsApp */
  canCollect?: boolean;
  roster?: { name: string; paid: boolean }[];
  url?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [zoom, setZoom] = useState(false);
  const [copied, setCopied] = useState(false);
  const act = useAction();

  if (!m.fieldPaid && !m.yape && !canManage) return null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(m.yape!.number);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {}
  };

  return (
    <div className={`card pay-card ${m.fieldPaid ? "paid" : ""}`} style={{ marginTop: 12 }}>
      <div className="row between" style={{ alignItems: "flex-start" }}>
        <div>
          <div className="kicker">Cancha</div>
          {m.fieldPaid ? (
            <h3 style={{ fontSize: 24, margin: "2px 0 0", color: "#4ade80" }}>✓ Pagada · ¡pichanga confirmada!</h3>
          ) : (
            <h3 style={{ fontSize: 24, margin: "2px 0 0" }}>Aún no se paga</h3>
          )}
        </div>
        {m.receiptURL && (
          <button className="receipt-thumb" onClick={() => setZoom(true)} aria-label="Ver comprobante de pago">
            <img src={m.receiptURL} alt="Comprobante de pago" />
            <span>Ver</span>
          </button>
        )}
      </div>

      {m.yape && (
        <div className="yape-box">
          <div className="yape-logo" aria-hidden="true">yape</div>
          <div className="grow">
            <div className="small muted">
              Yapea {perHead ? <b style={{ color: "var(--text)" }}>{soles(perHead)}</b> : "tu cuota"} a {m.yape.name || "quien organiza"}
            </div>
            <div className="display" style={{ fontSize: 26, fontWeight: 800, letterSpacing: ".04em" }}>{formatPhone(m.yape.number)}</div>
          </div>
          <button className="btn btn-sm" onClick={copy}>
            {copied ? "¡Copiado!" : "Copiar"}
          </button>
        </div>
      )}

      {canCollect && m.yape && roster.length > 0 && (
        <a
          className="btn btn-wa btn-block"
          style={{ marginTop: 12 }}
          href={`https://wa.me/?text=${encodeURIComponent(collectText(m, roster, perHead, url))}`}
          target="_blank"
          rel="noreferrer"
        >
          Cobrar cuotas por WhatsApp
        </a>
      )}

      {canManage && !editing && (
        <div className="row" style={{ marginTop: 12 }}>
          {!m.fieldPaid ? (
            <button className="btn btn-primary btn-block" onClick={() => setEditing(true)}>
              Marcar cancha como pagada
            </button>
          ) : (
            <>
              <button className="btn btn-sm" onClick={() => setEditing(true)}>
                Editar pago
              </button>
              <button
                className="btn btn-sm btn-ghost"
                disabled={act.busy}
                onClick={() => act.run(() => unsetFieldPaid(m.id))}
              >
                Desmarcar pagada
              </button>
            </>
          )}
        </div>
      )}

      {canManage && editing && user && (
        <PaymentForm
          m={m}
          user={user}
          onDone={() => setEditing(false)}
        />
      )}
      {act.error && <p className="error">{act.error}</p>}

      <Modal open={zoom} onClose={() => setZoom(false)} label="Comprobante de pago">
        <img src={m.receiptURL ?? ""} alt="Comprobante de pago" style={{ width: "100%", borderRadius: 10, display: "block" }} />
        <button className="btn btn-block" style={{ marginTop: 12 }} onClick={() => setZoom(false)}>
          Cerrar
        </button>
      </Modal>
    </div>
  );
}

function PaymentForm({ m, user, onDone }: { m: Match; user: User; onDone: () => void }) {
  const act = useAction();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(m.receiptURL ?? null);
  const fileRef = useRef<HTMLInputElement>(null);
  const defaultName = m.yape?.name ?? "";
  return (
    <form
      className="form"
      style={{ marginTop: 14 }}
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        act.run(async () => {
          await setFieldPayment(user, m.id, {
            number: String(fd.get("number") ?? ""),
            name: String(fd.get("name") ?? ""),
            receipt: file,
            keepReceipt: file ? null : preview,
          });
          onDone();
          // Aviso a todo el grupo: cancha pagada
          if (!m.fieldPaid) void notify(user, "paid", m.id);
        });
      }}
    >
      <div className="grid-2">
        <label>
          Número para yapear
          <input name="number" inputMode="tel" placeholder="987 654 321" defaultValue={m.yape?.number ?? ""} required />
        </label>
        <label>
          A nombre de
          <input name="name" placeholder="Pepe" defaultValue={defaultName} />
        </label>
      </div>
      <div>
        <div className="small muted" style={{ marginBottom: 6 }}>Foto del Yape a la cancha</div>
        <div className="row">
          {preview && <img src={preview} alt="" className="receipt-preview" />}
          <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>
            {preview ? "Cambiar foto" : "Subir foto"}
          </button>
          {preview && (
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => (setFile(null), setPreview(null))}>
              Quitar
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) {
              setFile(f);
              setPreview(URL.createObjectURL(f));
            }
          }}
        />
      </div>
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-ghost" onClick={onDone}>
          Cancelar
        </button>
        <button className="btn btn-primary" disabled={act.busy}>
          {act.busy ? "Guardando…" : m.fieldPaid ? "Guardar" : "Cancha pagada"}
        </button>
      </div>
      {act.error && <p className="error">{act.error}</p>}
    </form>
  );
}

/** Mensaje para cobrar: quiénes ya pagaron, quiénes faltan y a qué número yapear. */
export function collectText(m: Match, roster: { name: string; paid: boolean }[], perHead: number | null, url: string) {
  const paid = roster.filter((p) => p.paid);
  const owe = roster.filter((p) => !p.paid);
  const yape = m.yape!;
  const lines = [
    `💸 *Cuotas de la pichanga* — ${m.title}`,
    `📅 ${fmtDate(m.startsAt.toMillis(), { weekday: "long" })}`,
    perHead ? `💰 Cuota: *${soles(perHead)}* por cabeza` : "",
    "",
    `✅ *Ya pagaron (${paid.length}):*`,
    ...(paid.length ? paid.map((p, i) => `${i + 1}. ${p.name}`) : ["Nadie todavía 👀"]),
    "",
  ];
  if (owe.length) {
    lines.push(
      `⏳ *Faltan pagar (${owe.length}):*`,
      ...owe.map((p, i) => `${i + 1}. ${p.name}`),
      "",
      `Yapeen${perHead ? ` sus ${soles(perHead)}` : " su cuota"} al *${formatPhone(yape.number)}*${yape.name ? ` (${yape.name})` : ""} 📲`,
      "Y márquense como pagado en la app, no sean así 😅👇",
    );
  } else {
    lines.push("🙌 ¡Todos pagaron! Gracias, cracks.");
  }
  if (url) lines.push(url);
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
}
