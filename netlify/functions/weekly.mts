import { runWeekly } from "../../lib/server/weekly";

// Resumen semanal: lunes 14:00 UTC = 9:00 a. m. en Lima
export default async () => {
  const r = await runWeekly();
  console.log("[weekly]", JSON.stringify(r));
  return new Response(JSON.stringify(r), { headers: { "Content-Type": "application/json" } });
};

export const config = { schedule: "0 14 * * 1" };
