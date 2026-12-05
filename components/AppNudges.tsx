"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth, useMyGroups } from "@/lib/hooks";
import { enablePush, isIOS, isStandalone, pushSupport, refreshPushToken, registerSW, testPush, type TestStep } from "@/lib/push";
import { useAction } from "./forms";
import { Modal } from "./Payment";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// ───────── Instalar como app ─────────
let deferred: BIPEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // guardamos el aviso de Chrome para mostrarlo con nuestro botón
    deferred = e as BIPEvent;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

/** Estado de instalación: "installed", "prompt" (Android/Chrome), "ios" (instrucciones) o "manual". */
export function useInstall() {
  const [, force] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  const [showIOS, setShowIOS] = useState(false);
  const state: "installed" | "prompt" | "ios" | "manual" | null = !mounted
    ? null
    : isStandalone()
      ? "installed"
      : deferred
        ? "prompt"
        : isIOS()
          ? "ios"
          : "manual";
  const install = useCallback(async () => {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice.catch(() => null);
      deferred = null;
      force((n) => n + 1);
    } else setShowIOS(true);
  }, []);
  const modal = <InstallHelp open={showIOS} onClose={() => setShowIOS(false)} ios={state === "ios"} />;
  return { state, install, modal };
}

function InstallHelp({ open, onClose, ios }: { open: boolean; onClose: () => void; ios: boolean }) {
  return (
    <Modal open={open} onClose={onClose} label="Instalar la app">
      <div className="kicker">Instalar la app</div>
      <h3 style={{ fontSize: 26, margin: "6px 0 4px" }}>Pichangas en tu pantalla de inicio</h3>
      {ios ? (
        <ol className="steps">
          <li>Abre esta página en <b>Safari</b> (no desde WhatsApp).</li>
          <li>
            Toca el botón <b>Compartir</b> <ShareIcon /> abajo en la pantalla.
          </li>
          <li>
            Elige <b>«Agregar a inicio»</b> y luego <b>Agregar</b>.
          </li>
          <li>Abre Pichangas desde el ícono nuevo y activa las notificaciones.</li>
        </ol>
      ) : (
        <ol className="steps">
          <li>
            Abre el menú del navegador <b>⋮</b> (arriba a la derecha).
          </li>
          <li>
            Elige <b>«Instalar app»</b> o <b>«Agregar a la pantalla principal»</b>.
          </li>
        </ol>
      )}
      <button className="btn btn-primary btn-block" style={{ marginTop: 18 }} onClick={onClose}>
        Entendido
      </button>
    </Modal>
  );
}

function ShareIcon() {
  return (
    <svg width="16" height="18" viewBox="0 0 16 20" aria-label="Compartir" style={{ verticalAlign: "-3px" }}>
      <path d="M8 1v12M4 5l4-4 4 4M3 9H1v10h14V9h-2" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

// ───────── Avisos en la parte superior ─────────
const DISMISS_DAYS = 3;
function dismissed(key: string) {
  try {
    const t = Number(localStorage.getItem(key) || 0);
    return Date.now() - t < DISMISS_DAYS * 864e5;
  } catch {
    return false;
  }
}
function dismiss(key: string) {
  try {
    localStorage.setItem(key, String(Date.now()));
  } catch {}
}

export function usePushState() {
  const [perm, setPerm] = useState<NotificationPermission | "unsupported" | "install" | null>(null);
  useEffect(() => {
    const s = pushSupport();
    setPerm(s === "install" ? "install" : s === "no" ? "unsupported" : Notification.permission);
  }, []);
  return [perm, setPerm] as const;
}

/** Pide activar notificaciones a cada persona que entra, e invita a instalar la app. */
export function AppNudges() {
  const { user, profile } = useAuth();
  const path = usePathname();
  const [perm, setPerm] = usePushState();
  const { state: installState, install, modal } = useInstall();
  const act = useAction();
  const [hidden, setHidden] = useState<Record<string, boolean>>({});

  useEffect(() => {
    void registerSW();
  }, []);
  useEffect(() => {
    if (user) void refreshPushToken(user);
  }, [user]);

  if (!user || !profile?.nickname || path === "/bienvenida" || path === "/login") return modal;

  const showPush = (perm === "default" || perm === "install") && !hidden.push && !dismissed("nudge-push");
  const showInstall =
    !showPush && (installState === "prompt" || installState === "ios") && !hidden.install && !dismissed("nudge-install");

  return (
    <>
      {showPush && (
        <div className="nudge" role="region" aria-label="Activar notificaciones">
          <span className="icon" aria-hidden="true">
            <BellIcon />
          </span>
          <div className="grow">
            <b>Activa las notificaciones</b>
            <div className="small muted">
              {perm === "install"
                ? "En iPhone primero instala la app en tu inicio; ahí te avisamos de nuevas pichangas y recordatorios."
                : "Te avisamos cuando se arme una pichanga, cuando se pague la cancha y antes de jugar."}
            </div>
            {act.error && <div className="error small">{act.error}</div>}
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <button
              className="btn btn-primary btn-sm"
              disabled={act.busy}
              onClick={() =>
                perm === "install"
                  ? install()
                  : act.run(async () => {
                      await enablePush(user);
                      setPerm("granted");
                    })
              }
            >
              {perm === "install" ? "Instalar" : act.busy ? "…" : "Activar"}
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => (dismiss("nudge-push"), setHidden((h) => ({ ...h, push: true })))}>
              Luego
            </button>
          </div>
        </div>
      )}
      {showInstall && (
        <div className="nudge" role="region" aria-label="Instalar la app">
          <span className="icon" aria-hidden="true">
            <img src="/icons/icon-192.png" alt="" width={38} height={38} style={{ borderRadius: 10 }} />
          </span>
          <div className="grow">
            <b>Instala Pichangas en tu celular</b>
            <div className="small muted">Ábrela como una app, desde tu pantalla de inicio.</div>
          </div>
          <div className="stack" style={{ gap: 4 }}>
            <button className="btn btn-primary btn-sm" onClick={install}>
              Instalar
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => (dismiss("nudge-install"), setHidden((h) => ({ ...h, install: true })))}>
              Luego
            </button>
          </div>
        </div>
      )}
      {modal}
    </>
  );
}

/** Sección fija en el perfil: estado de notificaciones e instalación. */
export function DeviceSettings() {
  const { user } = useAuth();
  const [perm, setPerm] = usePushState();
  const { state, install, modal } = useInstall();
  const act = useAction();
  if (!user) return null;
  return (
    <div className="card stack" style={{ marginTop: 20 }}>
      <div className="kicker">En este dispositivo</div>
      <div className="row between">
        <span>Notificaciones</span>
        {perm === "granted" ? (
          <span className="pill pill-in">Activadas</span>
        ) : perm === "denied" ? (
          <span className="pill pill-out">Bloqueadas en el navegador</span>
        ) : perm === "unsupported" ? (
          <span className="pill">No disponibles</span>
        ) : perm === "install" ? (
          <button className="btn btn-sm" onClick={install}>Instala la app primero</button>
        ) : (
          <button
            className="btn btn-primary btn-sm"
            disabled={act.busy}
            onClick={() => act.run(async () => (await enablePush(user), setPerm("granted")))}
          >
            Activar
          </button>
        )}
      </div>
      <div className="row between">
        <span>App instalada</span>
        {state === "installed" ? (
          <span className="pill pill-in">Sí</span>
        ) : (
          <button className="btn btn-sm" onClick={install}>
            Instalar app
          </button>
        )}
      </div>
      {act.error && <p className="error">{act.error}</p>}
      <PushTest />
      {modal}
    </div>
  );
}

/** TEMPORAL (desarrollo): solo admins. Manda una notificación de prueba a todos tus dispositivos. */
function PushTest() {
  const { user } = useAuth();
  const groups = useMyGroups(user?.uid);
  const [steps, setSteps] = useState<TestStep[] | null>(null);
  const [busy, setBusy] = useState(false);
  if (!user || !groups.data.some((g) => g.adminIds?.includes(user.uid))) return null;
  return (
    <div className="stack" style={{ borderTop: "1px solid var(--line)", paddingTop: 12 }}>
      <div className="row between">
        <span>
          Prueba de notificaciones <span className="muted small">(solo admin)</span>
        </span>
        <button
          className="btn btn-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setSteps(null);
            try {
              setSteps(await testPush(user));
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Enviando…" : "Enviar prueba"}
        </button>
      </div>
      <p className="muted small" style={{ margin: 0 }}>Llega a todos los dispositivos donde activaste las notificaciones (por ejemplo, tu celular).</p>
      {steps && (
        <ul className="small" style={{ margin: 0, paddingLeft: 0, listStyle: "none" }}>
          {steps.map((s, i) => (
            <li key={i} style={{ margin: "4px 0", color: s.ok ? "#4ade80" : "#f87171" }}>
              {s.ok ? "✓" : "✗"} {s.step}
              {s.detail && <div className="muted" style={{ marginLeft: 16 }}>{s.detail}</div>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BellIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  );
}
