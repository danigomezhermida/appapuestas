import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import { BuscadorGlobal } from "@/components/shell/BuscadorGlobal";
import { CabeceraPagina } from "@/components/ui/basicos";

export const metadata: Metadata = metaPagina({
  titulo: "Buscar",
  descripcion: "Busca jugadores y equipos de las 7 ligas: Premier League, LaLiga, Serie A, Bundesliga, Ligue 1, Championship y LaLiga Hypermotion.",
  ruta: "/buscar",
});

export default function BuscarPage() {
  return (
    <>
      <CabeceraPagina titulo="Buscar" subtitulo="Jugadores y equipos de las 7 ligas." />
      <BuscadorGlobal grande autoFocus />
      <p className="mt-3 text-sm text-texto-3">Escribe al menos 2 letras. No hace falta poner acentos.</p>
    </>
  );
}
