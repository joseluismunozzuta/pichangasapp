export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

export function firstName(name: string) {
  return name.split(/\s+/)[0] ?? name;
}

/** Monto en soles, siempre con dos decimales: 11.25 → "S/ 11.25" */
export function soles(n: number) {
  return `S/ ${(Math.round(n * 100) / 100).toFixed(2)}`;
}

/**
 * Versión corta de lo que muestra la vista previa de WhatsApp (conteo, formato, título, lugar, hora).
 * WhatsApp guarda la vista previa por URL: si el link lleva ?v=<versión>, cada cambio en la lista
 * produce un link nuevo y WhatsApp vuelve a pedir la imagen y el texto actualizados.
 */
export function previewVersion(p: { confirmed: number; format: number; title: string; location: string; startsMs: number }) {
  const s = [p.confirmed, p.format, p.title, p.location, p.startsMs].join("|");
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
