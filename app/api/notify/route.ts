import type { EventType } from "@/lib/server/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const errText = (e: unknown) => {
  const err = e as { code?: string; message?: string };
  return `${err?.code ? `[${err.code}] ` : ""}${err?.message ?? String(e)}`.slice(0, 400);
};

export async function POST(req: Request) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token) return Response.json({ error: "sin sesión" }, { status: 401 });
    const body = (await req.json().catch(() => ({}))) as { type?: EventType; matchId?: string };
    // firebase-admin se carga aquí adentro: si falla al cargar, el error se ve en la respuesta
    if (!body.type || !body.matchId || !/^[A-Za-z0-9_-]{1,100}$/.test(body.matchId)) {
      return Response.json({ error: "datos inválidos" }, { status: 400 });
    }
    const { handleEvent } = await import("@/lib/server/events");
    const r = await handleEvent(token, body.type as EventType, body.matchId);
    return Response.json(r, { status: r.status });
  } catch (e) {
    console.error("[notify]", e);
    const detail = `${errText(e)} (Node ${process.version})`;
    return Response.json({ error: detail, steps: [{ ok: false, step: "Servidor", detail }] }, { status: 500 });
  }
}
