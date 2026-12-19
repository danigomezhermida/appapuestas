/**
 * Datos de la Jornada (servidor): partidos de un día civil de Madrid de las 7 ligas y las
 * vistas `v_equipo_temporada` de cada liga/temporada implicada (métricas rápidas del cruce).
 */
import { esFechaCivil, fechaMadrid, rangoDiaMadrid } from "../fechas";
import type { VEquipoTemporada } from "../types";
import { calcularEquipoTemporada } from "./agregados";
import type { DataSource, PartidoDetalle } from "./fuente";

export interface DatosJornada {
  /** Instante de la fuente al cargar (ISO). */
  ahora: string;
  /** Día civil de hoy en Madrid. */
  hoy: string;
  /** Día pedido (o hoy si no es válido). */
  fecha: string;
  partidos: PartidoDetalle[];
  /**
   * `${liga_id}|${temporada}` → filas de v_equipo_temporada. Para hoy o un día pasado, sólo con
   * partidos anteriores al inicio de ese día (sin sus resultados ni los posteriores).
   */
  vistas: Record<string, VEquipoTemporada[]>;
  /** true si las vistas están cortadas al inicio del día pedido. */
  vistasAFecha: boolean;
}

export function claveVista(ligaId: number, temporada: string): string {
  return `${ligaId}|${temporada}`;
}

/**
 * @param hoyCivil día civil de Madrid de «hoy» resuelto FUERA de la caché (forma parte de la
 *   clave): así la entrada cambia a medianoche y nunca se sirve el día anterior como «Hoy».
 */
export async function cargarJornada(ds: DataSource, fecha: string | null, hoyCivil?: string): Promise<DatosJornada> {
  const ahora = ds.ahora();
  const hoy = esFechaCivil(hoyCivil) ? hoyCivil : fechaMadrid(ahora);
  const pedida = esFechaCivil(fecha) ? fecha : hoy;
  const rango = rangoDiaMadrid(pedida);
  const partidos = await ds.getPartidos(rango);
  // Hoy o un día pasado: las métricas del cruce, sólo con lo jugado ANTES de ese día.
  const aFecha = pedida <= hoy;
  const vistas: Record<string, VEquipoTemporada[]> = {};
  await Promise.all(
    [...new Set(partidos.map((p) => claveVista(p.liga_id, p.temporada)))].map(async (k) => {
      const [ligaTxt, temporada] = k.split("|");
      const ligaId = Number(ligaTxt);
      vistas[k] = await (aFecha
        ? ds
            .getStatsEquiposLiga(ligaId, temporada, rango.desde)
            .then((filas) =>
              calcularEquipoTemporada(filas.filter((f) => f.fecha_utc < rango.desde && f.liga_id === ligaId && f.temporada === temporada)),
            )
        : ds.getEquiposTemporadaLiga(ligaId, temporada)
      ).catch(() => []);
    }),
  );
  return { ahora: ahora.toISOString(), hoy, fecha: pedida, partidos, vistas, vistasAFecha: aFecha };
}

/**
 * ¿Es "día de partido" a efectos de caché? Hoy con algún partido sin terminar
 * (programado o en juego): marcadores, onces y estados cambian en minutos.
 */
export function esDiaDePartido(d: Pick<DatosJornada, "hoy" | "fecha" | "partidos">): boolean {
  return d.fecha === d.hoy && d.partidos.some((p) => p.estado === "programado" || p.estado === "en_juego");
}

/**
 * ¿Un partido está "vivo" para la caché? Empieza en menos de 24 h, está en juego o terminó
 * hace menos de 6 h sin stats completas (el ETL las completa más tarde).
 */
export function partidoEnVentanaViva(p: Pick<PartidoDetalle, "estado" | "fecha_utc" | "stats_completas">, ahora: Date): boolean {
  const t = Date.parse(p.fecha_utc);
  const ms = t - ahora.getTime();
  if (p.estado === "en_juego") return true;
  if (p.estado === "programado") return ms <= 24 * 3600_000 && ms > -6 * 3600_000;
  if (p.estado === "finalizado") return !p.stats_completas && -ms <= 6 * 3600_000;
  return false;
}
