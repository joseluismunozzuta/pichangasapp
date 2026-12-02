"use client";

import { useEffect, useState } from "react";
import { GoogleAuthProvider, signInWithCredential, signInWithPopup } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { ensureUserDoc } from "@/lib/data";

/** Ejecuta una acción async mostrando "…" y el error si falla. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(friendlyError(e));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run, setError };
}

export function friendlyError(e: unknown): string {
  const code = (e as { code?: string })?.code ?? "";
  const map: Record<string, string> = {
    "auth/popup-closed-by-user": "Cerraste la ventana de Google antes de terminar.",
    "auth/popup-blocked": "El navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.",
    "auth/unauthorized-domain": "Este dominio no está autorizado en Firebase (Authentication > Settings > Authorized domains).",
    "auth/operation-not-allowed": "Este método de inicio de sesión no está activado en Firebase.",
    "auth/cancelled-popup-request": "Ya hay una ventana de Google abierta.",
    "auth/network-request-failed": "Sin conexión. Revisa tu internet e intenta de nuevo.",
    "permission-denied": "No tienes permiso para hacer eso.",
    "storage/unauthorized": "No se pudo subir la foto (revisa las reglas de Storage).",
  };
  if (map[code]) return map[code];
  return (e as Error)?.message || "Algo salió mal. Intenta de nuevo.";
}

/** WhatsApp, Instagram, Facebook, etc. abren links en un navegador interno donde Google bloquea el login. */
export function useInAppBrowser() {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    const ua = navigator.userAgent || "";
    setInApp(/WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|Snapchat|Twitter/i.test(ua));
  }, []);
  return inApp;
}

export function GoogleLogin({ onDone }: { onDone: () => void }) {
  const { busy, error, run } = useAction();
  const inApp = useInAppBrowser();
  const [copied, setCopied] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  useEffect(() => setIsAndroid(/Android/i.test(navigator.userAgent)), []);

  // Solo con emuladores (pruebas automáticas): login de Google simulado sin ventana emergente
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_USE_EMULATORS !== "1") return;
    (window as unknown as Record<string, unknown>).__testGoogleLogin = (name: string, email: string) =>
      run(async () => {
        const token = JSON.stringify({ sub: email, email, name, email_verified: true });
        const cred = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
        await ensureUserDoc(cred.user);
        onDone();
      });
  }, [run, onDone]);

  const google = () =>
    run(async () => {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      const cred = await signInWithPopup(auth, provider);
      await ensureUserDoc(cred.user);
      onDone();
    });

  if (inApp) {
    const href = typeof window !== "undefined" ? location.href : "";
    const intent = href.replace(/^https?:\/\//, "intent://") + "#Intent;scheme=https;package=com.android.chrome;end";
    return (
      <div className="notice stack">
        <div>
          <b>Abre este link en tu navegador.</b> WhatsApp abre las páginas en su propio navegador y ahí Google no deja iniciar sesión.
        </div>
        {isAndroid ? (
          <a className="btn btn-primary btn-block" href={intent}>Abrir en Chrome</a>
        ) : (
          <div className="small">
            En iPhone toca el ícono de compartir o <b>⋯</b> y elige <b>Abrir en Safari</b>.
          </div>
        )}
        <button
          type="button"
          className="btn btn-block"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(href);
              setCopied(true);
            } catch {}
          }}
        >
          {copied ? "¡Link copiado! Pégalo en Safari o Chrome" : "Copiar link"}
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <button type="button" className="btn btn-google btn-lg btn-block" onClick={google} disabled={busy}>
        <GoogleIcon /> {busy ? "Conectando…" : "Entrar con Google"}
      </button>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function ShareButtons({ text, url }: { text: string; url: string }) {
  const [copied, setCopied] = useState(false);
  const full = `${text}\n${url}`;
  return (
    <div className="row">
      <a className="btn btn-wa" href={`https://wa.me/?text=${encodeURIComponent(full)}`} target="_blank" rel="noreferrer">
        Compartir por WhatsApp
      </a>
      <button
        type="button"
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(full);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
          } catch {}
        }}
      >
        {copied ? "¡Copiado!" : "Copiar link"}
      </button>
    </div>
  );
}

export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Cargando">
      <span className="ball" />
    </div>
  );
}
