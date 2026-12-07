import { ImageResponse } from "next/og";
import { fetchMatchPreview } from "@/lib/rest";
import { fmtDate } from "@/lib/time";
import { isOver } from "@/lib/util";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const size = { width: 1200, height: 630 };

// Imagen de la vista previa en WhatsApp: cuántos van y cuántos faltan.
// Es una ruta propia (no opengraph-image) porque Next sirve ese archivo con caché "immutable" de un año
// y una URL fija, y así WhatsApp y el CDN se quedaban con el conteo viejo. Aquí la URL lleva ?v= con
// el estado actual (ver previewVersion) y la respuesta caduca rápido.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const m = await fetchMatchPreview(id);
  const cap = m ? m.format * 2 : 0;
  const confirmed = m?.confirmed ?? 0;
  const missing = Math.max(0, cap - confirmed);
  const over = !!m && isOver(Date.parse(m.startsAt));
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between",
          background: "linear-gradient(135deg, #0b1410 0%, #1f6b3a 100%)", color: "white", padding: 64, fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", fontSize: 34, opacity: 0.8 }}>{`PICHANGA · ${m ? `${m.format}v${m.format}` : ""}`}</div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 72, fontWeight: 800 }}>{m?.title ?? "Pichanga"}</div>
          <div style={{ fontSize: 38, opacity: 0.85, marginTop: 8 }}>{m ? `${fmtDate(m.startsAt)} · ${m.location}` : ""}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
          {over ? (
            <>
              <div style={{ fontSize: 64, fontWeight: 900, display: "flex", background: "#ffc83d", color: "#0b1410", borderRadius: 20, padding: "8px 24px", marginRight: 24 }}>MVP</div>
              <div style={{ fontSize: 52, fontWeight: 800, display: "flex", color: "#ffc83d" }}>Terminó. ¿Quién fue la figura? ¡Vota!</div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 96, fontWeight: 900, color: "#2fd27a" }}>{m ? `${confirmed}/${cap}` : ""}</div>
              <div style={{ fontSize: 40, display: "flex" }}>{m ? (missing > 0 ? `Faltan ${missing}. ¡Confirma aquí!` : "¡Completo! Anótate en espera") : ""}</div>
            </>
          )}
        </div>
      </div>
    ),
    { ...size, headers: { "Cache-Control": "public, max-age=60, s-maxage=60" } },
  );
}
