// Zona horaria de la app (Perú por defecto, sin horario de verano).
export const APP_TZ = "America/Lima";
export const APP_TZ_OFFSET = "-05:00";

/** 'YYYY-MM-DDTHH:mm' (input datetime-local, hora de la app) -> ISO UTC */
export function localInputToIso(v: string): string {
  const d = new Date(`${v}:00${APP_TZ_OFFSET}`);
  if (Number.isNaN(d.getTime())) throw new Error("Fecha inválida");
  return d.toISOString();
}

/** Fecha -> 'YYYY-MM-DDTHH:mm' en hora de la app (para un input datetime-local) */
export function toLocalInput(d: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: APP_TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

export function fmtDate(iso: string | number | Date, opts: Intl.DateTimeFormatOptions = {}) {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: APP_TZ,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    ...opts,
  }).format(new Date(iso));
}

export function relative(iso: string | number | Date) {
  const diff = new Date(iso).getTime() - Date.now();
  const h = Math.round(diff / 36e5);
  if (Math.abs(h) < 1) return diff > 0 ? "en menos de una hora" : "hace un rato";
  if (Math.abs(h) < 48) return diff > 0 ? `en ${h} h` : `hace ${-h} h`;
  const d = Math.round(h / 24);
  return diff > 0 ? `en ${d} días` : `hace ${-d} días`;
}

/** Valor por defecto para el input: próximo sábado 8 pm hora de la app */
export function nextSaturdayInput() {
  const nowLocal = new Date(new Date().toLocaleString("en-US", { timeZone: APP_TZ }));
  const sat = new Date(nowLocal);
  sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${sat.getFullYear()}-${pad(sat.getMonth() + 1)}-${pad(sat.getDate())}T20:00`;
}
