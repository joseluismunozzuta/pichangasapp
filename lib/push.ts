"use client";

import type { User } from "firebase/auth";
import { arrayUnion, doc, setDoc } from "firebase/firestore";
import { db, app } from "./firebase";
import { VAPID_KEY } from "./firebase-config";

export type NotifyType = "created" | "paid" | "roster" | "balanced" | "changed" | "cancel";

/**
 * Pide al servidor que avise al grupo (pichanga creada, cancha pagada, cambios en la lista,
 * equipos armados, cambio de hora o cancha, cancelación). Devuelve la respuesta, o null si falló.
 */
export async function notify(user: User, type: NotifyType, matchId: string): Promise<{ deleted?: boolean } | null> {
  try {
    const token = await user.getIdToken();
    const res = await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type, matchId }),
      keepalive: true,
    });
    return res.ok ? await res.json() : null;
  } catch {
    // Las notificaciones son un extra: si fallan, la app sigue funcionando
    return null;
  }
}

export const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));

export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

/** "ok" si este navegador puede recibir notificaciones; "install" si es iPhone fuera de la app instalada. */
export function pushSupport(): "ok" | "install" | "no" {
  if (typeof window === "undefined") return "no";
  if (isIOS() && !isStandalone()) return "install"; // iOS solo permite push en la app instalada (iOS 16.4+)
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) return "no";
  return "ok";
}

export function registerSW() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
}

/** Pide permiso, obtiene el token de este dispositivo y lo guarda en users/{uid}/private/push. */
export async function enablePush(user: User): Promise<void> {
  if (!VAPID_KEY) throw new Error("Las notificaciones aún no están configuradas (falta la clave VAPID).");
  if (pushSupport() !== "ok") throw new Error("Este navegador no permite notificaciones.");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("No diste permiso. Puedes activarlo en los ajustes del navegador.");
  await saveToken(user);
}

/** Si ya hay permiso, refresca el token de este dispositivo (cambia de vez en cuando). */
export async function refreshPushToken(user: User) {
  if (!VAPID_KEY || pushSupport() !== "ok" || Notification.permission !== "granted") return;
  try {
    await saveToken(user);
  } catch {}
}

async function saveToken(user: User) {
  const reg = (await registerSW()) ?? undefined;
  const { getMessaging, getToken, isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) throw new Error("Este navegador no permite notificaciones.");
  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error("No se pudo activar las notificaciones.");
  await setDoc(doc(db, "users", user.uid, "private", "push"), { tokens: arrayUnion(token) }, { merge: true });
  try {
    localStorage.setItem("push-token", token);
  } catch {}
}

export type TestStep = { ok: boolean; step: string; detail?: string };

/** Envía una notificación de prueba a todos MIS dispositivos y devuelve el diagnóstico del servidor. */
export async function testPush(user: User): Promise<TestStep[]> {
  const token = await user.getIdToken();
  let res: Response;
  try {
    res = await fetch("/api/notify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ type: "test" }),
    });
  } catch (e) {
    return [{ ok: false, step: "Conexión", detail: (e as Error).message }];
  }
  const text = await res.text().catch(() => "");
  let j: { steps?: TestStep[]; error?: string } | null = null;
  try {
    j = JSON.parse(text);
  } catch {}
  if (j?.steps) return j.steps;
  // Respuesta que no armó nuestro código (función caída, timeout, página de error de Netlify…)
  const snippet = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 300);
  return [
    {
      ok: false,
      step: `Servidor (HTTP ${res.status})`,
      detail: j?.error ?? (snippet || "Respuesta vacía: la función se cayó antes de responder. Revisa Netlify → Logs → Functions."),
    },
  ];
}
