import type { Metadata } from "next";
import { fetchMatchPreview } from "@/lib/rest";
import { fmtDate } from "@/lib/time";
import { MatchView } from "./MatchView";

type Params = { params: Promise<{ id: string }> };

// Título y descripción para la vista previa al pegar el link en WhatsApp
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const m = await fetchMatchPreview(id);
  if (!m) return { title: "Pichanga" };
  const cap = m.format * 2;
  return {
    title: `${m.title} · ${fmtDate(m.startsAt)}`,
    description: `${m.confirmed}/${cap} confirmados · ${m.format}v${m.format} en ${m.location}. ${
      m.confirmed < cap ? `Faltan ${cap - m.confirmed}. ¡Confirma aquí!` : "¡Completo! Entra a la lista de espera."
    }`,
  };
}

export default async function Page({ params }: Params) {
  const { id } = await params;
  return <MatchView id={id} />;
}
