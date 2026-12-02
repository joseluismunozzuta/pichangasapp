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
