/**
 * Utilidades puras de la Jornada: métricas de vista previa (local en casa / visitante fuera),
 * minuto aproximado en juego y etiquetas cortas.
 */
import type { PartidoDetalle } from "@/lib/data";
import { formatFechaCorta } from "@/lib/format";
import type { VEquipoTemporada } from "@/lib/types";

/** Columnas de vista previa (DISENO §3.1): medias por partido del propio equipo. */
export const COLUMNAS_PREVIA = [
  { clave: "goles", corta: "Goles", larga: "Goles a favor por partido" },
  { clave: "corners", corta: "Córners", larga: "Córners a favor por partido" },
  { clave: "tarjetas", corta: "Tarjetas", larga: "Tarjetas por partido" },
] as const satisfies readonly { clave: keyof VEquipoTemporada; corta: string; larga: string }[];

export type ClavePrevia = (typeof COLUMNAS_PREVIA)[number]["clave"];

export interface LadoPrevia {
  partidos: number;
  valores: Record<ClavePrevia, number | null>;
}

/** Fila de v_equipo_temporada del equipo en la condición pedida (local = en casa, visitante = fuera). */
export function ladoPrevia(filas: readonly VEquipoTemporada[] | undefined, equipoId: number, condicion: "local" | "visitante"): LadoPrevia | null {
  const v = filas?.find((x) => x.equipo_id === equipoId && x.condicion === condicion);
  if (!v || v.partidos <= 0) return null;
  return { partidos: v.partidos, valores: { goles: v.goles, corners: v.corners, tarjetas: v.tarjetas } };
}

/**
 * Minuto aproximado de un partido en juego a partir de la hora de inicio (no hay minuto en
 * la fuente): 45 + descanso de ~15 + añadido. Devuelve null si no es razonable.
 */
export function minutoEnJuego(inicioIso: string, ahora: number): string | null {
  const m = Math.floor((ahora - Date.parse(inicioIso)) / 60_000) + 1;
  if (!Number.isFinite(m) || m < 1) return null;
  if (m <= 45) return `${m}'`;
  if (m <= 48) return "45+'";
  if (m <= 63) return "Descanso";
  const s = m - 18;
  return s <= 90 ? `${s}'` : "90+'";
}

/** «Samuel Lundie» → «S. Lundie»; nombres de una palabra se quedan igual. */
export function nombreCortoPersona(nombre: string): string {
  const partes = nombre.trim().split(/\s+/);
  if (partes.length < 2) return nombre.trim();
  // 2 palabras: «S. Lundie»; 3: «J. Van Dijk»; 4+: «M. Á. Urrutia Gil» (dos apellidos).
  const apellidos = partes.length >= 3 ? partes.slice(-2) : partes.slice(-1);
  const nombres = partes.slice(0, partes.length - apellidos.length);
  return `${nombres.map((n) => `${n[0]}.`).join(" ")} ${apellidos.join(" ")}`;
}

/** Etiqueta de un día del carril: «Lun 21» (fecha civil Madrid). */
export function etiquetaDiaCorta(fechaCivil: string): { semana: string; dia: string; mes: string } {
  // 'sáb, 20 dic' → «Sáb» + «20»
  const txt = formatFechaCorta(`${fechaCivil}T12:00:00Z`);
  const [semana = "", resto = ""] = txt.split(",").map((s) => s.trim());
  const [dia = "", mes = ""] = resto.split(" ");
  return { mes: mes.replace(/\.$/, ""), semana: semana.charAt(0).toLocaleUpperCase("es-ES") + semana.slice(1).replace(/\.$/, ""), dia };
}

/** Iniciales de liga para su marca (no hay logos de liga): «Premier League» → «PL». */
export function inicialesLiga(nombre: string): string {
  const p = nombre
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  if (p.length === 0) return "?";
  if (p.length === 1) return p[0].slice(0, 2).toLocaleUpperCase("es-ES");
  // «Serie A» → «SA», «LaLiga EA Sports» → «LE» (dos primeras palabras).
  return (p[0][0] + p[1][0]).toLocaleUpperCase("es-ES");
}

export type EstadoVisible = "programado" | "en_juego" | "finalizado" | "aplazado" | "cancelado";

export function ganador(p: Pick<PartidoDetalle, "estado" | "goles_local" | "goles_visitante">): "local" | "visitante" | "empate" | null {
  if (p.estado !== "finalizado" || p.goles_local === null || p.goles_visitante === null) return null;
  return p.goles_local > p.goles_visitante ? "local" : p.goles_local < p.goles_visitante ? "visitante" : "empate";
}
