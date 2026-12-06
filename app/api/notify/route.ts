import { handleEvent, type EventType } from "@/lib/server/events";
import { handleTest } from "@/lib/server/test";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token) return Response.json({ error: "sin sesión" }, { status: 401 });
    const body = (await req.json().catch(() => ({}))) as { type?: EventType | "test"; matchId?: string };
    if (body.type === "test") {
      const r = await handleTest(token);
      return Response.json(r, { status: r.status });
    }
    if (!body.type || !body.matchId || !/^[A-Za-z0-9_-]{1,100}$/.test(body.matchId)) {
      return Response.json({ error: "datos inválidos" }, { status: 400 });
    }
    const r = await handleEvent(token, body.type as EventType, body.matchId);
    return Response.json(r, { status: r.status });
  } catch (e) {
    console.error("[notify]", e);
    const err = e as { code?: string; message?: string };
    const detail = `${err?.code ? `[${err.code}] ` : ""}${err?.message ?? String(e)}`.slice(0, 400);
    return Response.json({ error: detail, steps: [{ ok: false, step: "Servidor", detail }] }, { status: 500 });
  }
}
