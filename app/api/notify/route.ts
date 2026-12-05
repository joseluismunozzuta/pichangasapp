import { handleEvent, type EventType } from "@/lib/server/events";
import { handleTest } from "@/lib/server/test";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return Response.json({ error: "sin sesión" }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { type?: EventType | "test"; matchId?: string };
  if (body.type === "test") {
    try {
      const r = await handleTest(token);
      return Response.json(r, { status: r.status });
    } catch (e) {
      return Response.json({ steps: [{ ok: false, step: "Servidor", detail: (e as Error).message }] }, { status: 500 });
    }
  }
  if (!body.type || !body.matchId || !/^[A-Za-z0-9_-]{1,100}$/.test(body.matchId)) {
    return Response.json({ error: "datos inválidos" }, { status: 400 });
  }
  try {
    const r = await handleEvent(token, body.type as EventType, body.matchId);
    return Response.json(r, { status: r.status });
  } catch (e) {
    console.error("[notify]", e);
    return Response.json({ error: "error" }, { status: 500 });
  }
}
