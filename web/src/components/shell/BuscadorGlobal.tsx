"use client";

/**
 * Buscador a página completa (/buscar): el mismo contenido que la Command Bar (jugadores,
 * equipos, partidos de hoy y próximos, árbitros y acciones; recientes sin consulta), en línea.
 * Se conserva el nombre y las props por compatibilidad.
 */
import { PanelComandos } from "./comandos/PanelComandos";

export function BuscadorGlobal({ autoFocus = false }: { autoFocus?: boolean; grande?: boolean }) {
  return <PanelComandos modo="pagina" autoFocus={autoFocus} />;
}
