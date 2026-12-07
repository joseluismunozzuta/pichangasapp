import type { Metadata } from "next";
import { fetchMatchPreview } from "@/lib/rest";
import { fmtDate } from "@/lib/time";
import { isOver, previewVersion } from "@/lib/util";
import { MatchView } from "./MatchView";

type Params = { params: Promise<{ id: string }> };

// Título y descripción para la vista previa al pegar el link en WhatsApp
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const m = await fetchMatchPreview(id);
  if (!m) return { title: "Pichanga" };
  const cap = m.format * 2;
  const title = `${m.title} · ${fmtDate(m.startsAt)}`;
  const startsMs = Date.parse(m.startsAt);
  // Ya terminada (1 h después del inicio), el link sirve para votar al MVP
  const description = isOver(startsMs)
    ? "Ya terminó. ¿Quién fue el MVP? Entra y vota, toma 5 segundos."
    : `${m.confirmed}/${cap} confirmados · ${m.format}v${m.format} en ${m.location}. ${
        m.confirmed < cap ? `Faltan ${cap - m.confirmed}. ¡Confirma aquí!` : "¡Completo! Entra a la lista de espera."
      }`;
  // La imagen lleva la versión del estado actual: si cambia la lista, cambia la URL y nadie sirve la vieja
  const v = previewVersion({ ...m, startsMs });
  const image = { url: `/matches/${id}/og?v=${v}`, width: 1200, height: 630, type: "image/png" };
  return {
    title,
    description,
    openGraph: { title, description, type: "website", url: `/matches/${id}?v=${v}`, images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
  };
}

export default async function Page({ params }: Params) {
  const { id } = await params;
  return <MatchView id={id} />;
}
