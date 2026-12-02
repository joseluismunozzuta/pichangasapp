export type Role = "GK" | "DEF" | "MID" | "FWD";
export type Slot = { index: number; role: Role; x: number; y: number }; // x: 0..100 ancho; y: 0..100 desde el arco propio hasta la mitad

export const FORMATS = [6, 7, 8, 11] as const;

// Formación por defecto para cada formato (incluye arquero)
export const FORMATION_ROWS: Record<number, { name: string; rows: number[] }> = {
  6: { name: "2-2-1", rows: [1, 2, 2, 1] },
  7: { name: "2-3-1", rows: [1, 2, 3, 1] },
  8: { name: "3-3-1", rows: [1, 3, 3, 1] },
  11: { name: "4-3-3", rows: [1, 4, 3, 3] },
};

const ROLE_BY_ROW: Role[] = ["GK", "DEF", "MID", "FWD"];
const ROW_Y = [13, 37, 62, 86];

export function formationSlots(format: number): Slot[] {
  const f = FORMATION_ROWS[format] ?? FORMATION_ROWS[7];
  const slots: Slot[] = [];
  f.rows.forEach((count, r) => {
    for (let i = 0; i < count; i++) {
      const x = count === 1 ? 50 : 12 + (76 * i) / (count - 1);
      slots.push({ index: slots.length, role: ROLE_BY_ROW[r], x, y: ROW_Y[r] });
    }
  });
  return slots;
}

export const ROLE_LABEL: Record<string, string> = {
  GK: "Arquero",
  DEF: "Defensa",
  MID: "Medio",
  FWD: "Delantero",
  ANY: "Donde sea",
};
