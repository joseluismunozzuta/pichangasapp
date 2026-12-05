// Función programada de Netlify: envía los recordatorios cada 10 minutos.
import { runReminders } from "../../lib/server/reminders";

export default async () => {
  const r = await runReminders();
  console.log("[reminders]", JSON.stringify(r));
  return new Response("ok");
};

export const config = { schedule: "*/10 * * * *" };
