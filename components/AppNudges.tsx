"use client";

import { useCallback, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/hooks";
import { enablePush, isIOS, isStandalone, pushSupport, refreshPushToken, registerSW } from "@/lib/push";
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

  // Pendientes en este dispositivo: notificaciones y/o instalar (en compu no insistimos con instalar)
  const pushPending = perm === "default" || perm === "install";
  const installPending =
    installState === "prompt" || installState === "ios" || (installState === "manual" && /Android/i.test(navigator.userAgent));
  const ready = perm !== null && installState !== null;
  if (ready && !welcomeSeen() && (pushPending || installPending) && !hidden.welcome) {
    return (
      <>
        <WelcomeSetup
          name={profile.nickname}
          perm={perm}
          installPending={installPending}
          busy={act.busy}
          error={act.error}
          onPush={() =>
            act.run(async () => {
              await enablePush(user);
              setPerm("granted");
            })
          }
          onInstall={install}
          onClose={() => (markWelcomeSeen(), setHidden((h) => ({ ...h, welcome: true })))}
        />
        {modal}
      </>
    );
  }

  const showPush = pushPending && !hidden.push && !dismissed("nudge-push");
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

// ───────── Bienvenida a pantalla completa (una sola vez por dispositivo) ─────────
// En iPhone la app instalada tiene su propio almacenamiento: al abrirla desde el ícono la bienvenida
// vuelve a salir, y justo ahí ya se pueden activar las notificaciones.
const WELCOME_KEY = "welcome-setup-v1";
function welcomeSeen() {
  try {
    return !!localStorage.getItem(WELCOME_KEY);
  } catch {
    return true;
  }
}
function markWelcomeSeen() {
  try {
    localStorage.setItem(WELCOME_KEY, String(Date.now()));
  } catch {}
}

function WelcomeSetup({
  name,
  perm,
  installPending,
  busy,
  error,
  onPush,
  onInstall,
  onClose,
}: {
  name: string;
  perm: ReturnType<typeof usePushState>[0];
  installPending: boolean;
  busy: boolean;
  error: string | null;
  onPush: () => void;
  onInstall: () => void;
  onClose: () => void;
}) {
  const pushDone = perm === "granted";
  // En iPhone las notificaciones solo funcionan con la app instalada: primero instalar
  const iosFirst = perm === "install";
  const allDone = (pushDone || perm === "denied" || perm === "unsupported") && !installPending;
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => void (document.body.style.overflow = "");
  }, []);
  return (
    <div className="welcome" role="dialog" aria-modal="true" aria-label="Configura Pichangas en tu celular">
      <div className="welcome-inner">
        <img src="/icons/icon-192.png" alt="" width={72} height={72} style={{ borderRadius: 18 }} />
        <div className="welcome-title display">¡Hola, {name}! 👋</div>
        <p className="welcome-lead">
          Para que no te pierdas ninguna pichanga, te recomendamos{" "}
          {installPending && (perm === "default" || perm === "install") ? "estas dos cosas" : "esto"}. Toma un minuto y lo haces una sola vez.
        </p>

        {installPending && (
          <div className="welcome-step">
            <div className="welcome-num">1</div>
            <div className="grow">
              <b>Instala la app en tu celular</b>
              <p>Queda con su ícono en tu pantalla de inicio, como WhatsApp. La abres con un toque, sin buscar el link.</p>
              <button className="btn btn-primary btn-block" onClick={onInstall}>
                📲 Instalar la app
              </button>
            </div>
          </div>
        )}

        {perm !== "unsupported" && perm !== "denied" && (
          <div className={`welcome-step ${pushDone ? "done" : ""}`}>
            <div className="welcome-num">{pushDone ? "✓" : installPending ? "2" : "1"}</div>
            <div className="grow">
              <b>Activa las notificaciones</b>
              <ul>
                <li>Cuando se arma una nueva pichanga</li>
                <li>Cuando falta uno y se abre un cupo</li>
                <li>Recordatorio antes de jugar y para pagar la cuota</li>
                <li>Para votar por el MVP al terminar</li>
              </ul>
              {pushDone ? (
                <span className="pill pill-in">Activadas 🎉</span>
              ) : iosFirst ? (
                <p className="muted small">
                  En iPhone primero instala la app (paso 1). Luego ábrela desde el ícono nuevo y aquí mismo te pediremos activarlas.
                </p>
              ) : (
                <button className="btn btn-primary btn-block" disabled={busy} onClick={onPush}>
                  {busy ? "…" : "🔔 Activar notificaciones"}
                </button>
              )}
              {error && <div className="error small">{error}</div>}
            </div>
          </div>
        )}

        <button className={`btn btn-block ${allDone ? "btn-primary" : "btn-ghost"}`} style={{ marginTop: 8 }} onClick={onClose}>
          {allDone ? "¡Listo, vamos a la cancha!" : "Ahora no"}
        </button>
        {!allDone && <p className="muted small center" style={{ marginTop: 6 }}>Puedes hacerlo luego desde tu perfil.</p>}
      </div>
    </div>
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
      {modal}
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
