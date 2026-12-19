"use client";

import { usePathname } from "next/navigation";
import { useHidratado } from "@/lib/storage/hooks";
import { NoEncontradoRuta } from "./EstadosRuta";

const TEXTOS: Record<string, { titulo: string; texto: string }> = {
  jugador: { titulo: "Jugador no encontrado", texto: "No hay ningún jugador con ese identificador en las 7 ligas. Búscalo por su nombre." },
  equipo: { titulo: "Equipo no encontrado", texto: "No hay ningún equipo con ese identificador en las 7 ligas. Búscalo por su nombre." },
  partido: { titulo: "Partido no encontrado", texto: "No hay ningún partido con ese identificador. Consulta la jornada para ver los partidos del día." },
  arbitro: { titulo: "Árbitro no encontrado", texto: "No hay ningún árbitro con ese identificador. Entra desde la ficha de un partido." },
};

/** Tipo de ficha según la ruta: /jugador/… o la reescritura del proxy /_no-encontrado/jugador. */
export function tipoDeRuta(pathname: string | null): string | null {
  const m = /^\/(?:_no-encontrado\/)?(jugador|equipo|partido|arbitro)(?:\/|$)/.exec(pathname ?? "");
  return m ? m[1] : null;
}

/**
 * La página 404 es estática (se prerenderiza una vez), así que el texto específico se elige
 * tras hidratar con la URL real; antes se muestra el genérico (sin desajuste de hidratación).
 */
export function NoEncontradoSegunRuta() {
  const pathname = usePathname();
  const hidratado = useHidratado();
  const tipo = hidratado ? tipoDeRuta(pathname) : null;
  const t = tipo ? TEXTOS[tipo] : null;
  return t ? <NoEncontradoRuta titulo={t.titulo} texto={t.texto} /> : <NoEncontradoRuta />;
}
