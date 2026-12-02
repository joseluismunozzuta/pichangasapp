"use client";

import { useEffect, useState } from "react";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from "firebase/auth";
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
    "auth/invalid-credential": "Email o contraseña incorrectos.",
    "auth/wrong-password": "Email o contraseña incorrectos.",
    "auth/user-not-found": "No hay cuenta con ese email.",
    "auth/email-already-in-use": "Ese email ya tiene cuenta. Entra con «Ya tengo cuenta».",
    "auth/weak-password": "La contraseña debe tener al menos 6 caracteres.",
    "auth/invalid-email": "Email inválido.",
    "auth/popup-closed-by-user": "Cerraste la ventana de Google antes de terminar.",
    "auth/popup-blocked": "El navegador bloqueó la ventana de Google. Permite ventanas emergentes e intenta de nuevo.",
    "auth/unauthorized-domain": "Este dominio no está autorizado en Firebase (Authentication > Settings > Authorized domains).",
    "auth/operation-not-allowed": "Este método de inicio de sesión no está activado en Firebase.",
    "permission-denied": "No tienes permiso para hacer eso.",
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

export function AuthForms({ onDone }: { onDone: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("register");
  const { busy, error, run, setError } = useAction();
  const inApp = useInAppBrowser();
  const [notice, setNotice] = useState<string | null>(null);

  const google = () =>
    run(async () => {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      await ensureUserDoc(cred.user);
      onDone();
    });

  const submit = (fd: FormData) =>
    run(async () => {
      const email = String(fd.get("email") ?? "").trim();
      const password = String(fd.get("password") ?? "");
      if (mode === "register") {
        const name = String(fd.get("name") ?? "").trim();
        if (name.length < 2) throw new Error("Pon tu nombre (como te conocen en la pichanga).");
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
        await ensureUserDoc(cred.user, name);
      } else {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        await ensureUserDoc(cred.user);
      }
      onDone();
    });

  const reset = (email: string) =>
    run(async () => {
      if (!email) throw new Error("Escribe tu email arriba y vuelve a tocar «Olvidé mi contraseña».");
      await sendPasswordResetEmail(auth, email);
      setNotice("Te enviamos un correo para cambiar tu contraseña.");
    });

  return (
    <div className="card">
      {inApp ? (
        <div className="notice">
          Estás en el navegador de WhatsApp, donde Google no deja iniciar sesión. Toca <b>⋯</b> y elige <b>Abrir en Safari</b> o{" "}
          <b>Abrir en Chrome</b>, o entra con tu email aquí abajo.
        </div>
      ) : (
        <>
          <button type="button" className="btn btn-google btn-lg btn-block" onClick={google} disabled={busy}>
            <GoogleIcon /> Continuar con Google
          </button>
          <div className="divider">o con tu email</div>
        </>
      )}

      <div className="seg seg-2" style={{ marginBottom: 16 }}>
        <label>
          <input type="radio" checked={mode === "register"} onChange={() => (setMode("register"), setError(null))} />
          <span>Crear cuenta</span>
        </label>
        <label>
          <input type="radio" checked={mode === "login"} onChange={() => (setMode("login"), setError(null))} />
          <span>Ya tengo cuenta</span>
        </label>
      </div>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          submit(new FormData(e.currentTarget));
        }}
      >
        {mode === "register" && (
          <label>
            Tu nombre o apodo
            <input name="name" placeholder="El Chino" autoComplete="nickname" required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Contraseña
          <input name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} minLength={6} required />
        </label>
        <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
          {busy ? "…" : mode === "register" ? "Crear cuenta" : "Entrar"}
        </button>
        {mode === "login" && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={(e) => reset(String(new FormData(e.currentTarget.form!).get("email") ?? "").trim())}
          >
            Olvidé mi contraseña
          </button>
        )}
        {error && <p className="error">{error}</p>}
        {notice && <p className="muted small">{notice}</p>}
      </form>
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
  return <p className="muted" style={{ marginTop: 32 }}>Cargando…</p>;
}
