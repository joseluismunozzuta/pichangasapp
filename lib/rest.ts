// Lectura de un partido desde el servidor (vista previa de WhatsApp), usando la API REST pública de Firestore.
import { firebaseConfig } from "./firebase-config";

type FsValue = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  timestampValue?: string;
  nullValue?: null;
  mapValue?: { fields?: Record<string, FsValue> };
};

export type MatchPreview = {
  title: string;
  format: number;
  location: string;
  startsAt: string;
  confirmed: number;
};

export async function fetchMatchPreview(id: string): Promise<MatchPreview | null> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  const base =
    process.env.FIRESTORE_EMULATOR_HOST
      ? `http://${process.env.FIRESTORE_EMULATOR_HOST}/v1`
      : "https://firestore.googleapis.com/v1";
  const url = `${base}/projects/${firebaseConfig.projectId}/databases/(default)/documents/matches/${id}?key=${firebaseConfig.apiKey}`;
  try {
    const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!res.ok) return null;
    const f = ((await res.json()) as { fields?: Record<string, FsValue> }).fields ?? {};
    const players = f.players?.mapValue?.fields ?? {};
    const confirmed = Object.values(players).filter((p) => p.mapValue?.fields?.status?.stringValue === "in").length;
    return {
      title: f.title?.stringValue ?? "Pichanga",
      format: Number(f.format?.integerValue ?? f.format?.doubleValue ?? 7),
      location: f.location?.stringValue ?? "",
      startsAt: f.startsAt?.timestampValue ?? new Date().toISOString(),
      confirmed,
    };
  } catch {
    return null;
  }
}
