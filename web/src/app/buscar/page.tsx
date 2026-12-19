import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import { BuscadorGlobal } from "@/components/shell/BuscadorGlobal";
import { CabeceraPagina } from "@/components/ui/basicos";

export const metadata: Metadata = metaPagina({
  titulo: "Buscar",
  descripcion:
    "Busca jugadores, equipos, partidos de hoy y próximos y árbitros de las 7 ligas: Premier League, LaLiga, Serie A, Bundesliga, Ligue 1, Championship y LaLiga Hypermotion.",
  ruta: "/buscar",
});

export default function BuscarPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <CabeceraPagina titulo="Buscar" subtitulo="Jugadores, equipos, partidos y árbitros de las 7 ligas. Sin acentos ni mayúsculas." />
      <BuscadorGlobal autoFocus />
    </div>
  );
}
