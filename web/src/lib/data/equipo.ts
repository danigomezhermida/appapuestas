/**
 * Datos de la ficha de equipo (servidor): medias de la temporada (total/casa/fuera), filas por
 * partido (temporada actual y anterior, para el gráfico), últimos resultados, próximo partido
 * con el rival (para la calculadora) y plantilla.
 */
import { temporadaAnterior, temporadaPorFecha } from "../temporada";
import type { Jugador, StatsEquipoPartido, VEquipoTemporada, VLigaMedias } from "../types";
import type { TiposCompeticion } from "../engine/ventanas";
import { tiposCompeticion } from "./competicion";
import type { DataSource, PartidoDetalle } from "./fuente";
import type { EquipoMini } from "./ficha";

export interface ProximoEquipoFicha {
  partido_id: number;
  fecha_utc: string;
  liga_id: number;
  jornada: number | null;
  es_local: boolean;
  local: EquipoMini;
  visitante: EquipoMini;
  rival: EquipoMini;
  empezado: boolean;
  /** Fila 'total' de v_equipo_temporada del rival. */
  rivalTotal: VEquipoTemporada | null;
  /** Filas de la temporada actual del rival (totales de partido). */
  filasRival: StatsEquipoPartido[];
}

export interface DatosEquipo {
  equipo: EquipoMini;
  liga: { id: number; nombre: string } | null;
  temporadaActual: string;
  temporadaAnterior: string;
  temporadaVistas: VEquipoTemporada[];
  ligaMedias: VLigaMedias[];
  /** Filas de la temporada actual y la anterior (más reciente primero). */
  filas: StatsEquipoPartido[];
  ultimos: PartidoDetalle[];
  proximo: ProximoEquipoFicha | null;
  plantilla: Jugador[];
  equipos: Record<number, EquipoMini>;
  /** liga_id → tipo de competición (filtro Solo liga / Todas de club / Todo). */
  tiposCompeticion: TiposCompeticion;
}

function mini(e: { id: number; nombre: string; nombre_corto: string | null; escudo_url: string | null }): EquipoMini {
  return { id: e.id, nombre: e.nombre, nombre_corto: e.nombre_corto, escudo_url: e.escudo_url };
}

export async function cargarFichaEquipo(ds: DataSource, id: number): Promise<DatosEquipo | null> {
  const e = await ds.getEquipo(id);
  if (!e) return null;
  const ligaId = e.liga?.id ?? e.liga_id;
  const tActual = ligaId !== null ? await ds.getTemporadaActual(ligaId) : temporadaPorFecha(ds.ahora());
  const tAnterior = temporadaAnterior(tActual);
  const [vistas, ligaMedias, filas, ultimos, prox, plantilla, equiposLiga] = await Promise.all([
    ds.getEquipoTemporada(id, tActual),
    ligaId !== null ? ds.getLigaMedias(ligaId, tActual) : Promise.resolve([]),
    ds.getStatsEquipo(id, [tActual, tAnterior]),
    ds.getPartidosEquipo(id, { temporada: tActual, soloCompletos: true, orden: "desc", limite: 10 }),
    ds.getProximoPartidoEquipo(id),
    ds.getJugadoresEquipos([id]),
    ligaId !== null ? ds.getEquiposLiga(ligaId) : Promise.resolve([]),
  ]);
  const equipos: Record<number, EquipoMini> = {};
  for (const x of equiposLiga) equipos[x.id] = mini(x);
  equipos[e.id] = mini(e);
  const faltan = [...new Set(filas.map((f) => f.rival_id))].filter((r) => !equipos[r]);
  const extra = await Promise.all(faltan.slice(0, 40).map((r) => ds.getEquipo(r)));
  for (const x of extra) if (x) equipos[x.id] = mini(x);

  const tipos = await tiposCompeticion(ds, filas.map((f) => f.liga_id));

  let proximo: ProximoEquipoFicha | null = null;
  if (prox) {
    const esLocal = prox.local_id === id;
    const rival = esLocal ? prox.visitante : prox.local;
    const [rivalTemp, filasRival] = await Promise.all([
      ds.getEquipoTemporada(rival.id, prox.temporada).catch(() => []),
      ds.getStatsEquipo(rival.id, [prox.temporada]).catch(() => []),
    ]);
    equipos[rival.id] ??= mini(rival);
    proximo = {
      partido_id: prox.id,
      fecha_utc: prox.fecha_utc,
      liga_id: prox.liga_id,
      jornada: prox.jornada,
      es_local: esLocal,
      local: mini(prox.local),
      visitante: mini(prox.visitante),
      rival: mini(rival),
      empezado: prox.estado !== "programado" || Date.parse(prox.fecha_utc) <= ds.ahora().getTime(),
      rivalTotal: rivalTemp.find((v) => v.condicion === "total") ?? null,
      filasRival,
    };
  }

  return {
    equipo: mini(e),
    liga: e.liga ? { id: e.liga.id, nombre: e.liga.nombre } : null,
    temporadaActual: tActual,
    temporadaAnterior: tAnterior,
    temporadaVistas: vistas,
    ligaMedias,
    filas,
    ultimos,
    proximo,
    plantilla: plantilla.filter((j) => j.activo),
    equipos,
    tiposCompeticion: tipos,
  };
}
