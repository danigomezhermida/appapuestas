/**
 * Datos de la ficha de jugador (servidor). Todo lo que necesita la parte interactiva
 * (cliente) en un objeto serializable y compacto: filas de temporada actual y anterior,
 * nombres de rivales, próximo partido + once, prior de posición, vistas de la liga y árbitro.
 */
import type { PriorPosicionLiga } from "../engine/modelo";
import type { TiposCompeticion } from "../engine/ventanas";
import { temporadaAnterior, temporadaPorFecha } from "../temporada";
import type {
  Posicion,
  StatsJugadorPartido,
  TipoOnce,
  VArbitroTemporada,
  VEquipoTemporada,
  VLigaMedias,
} from "../types";
import { tiposCompeticion } from "./competicion";
import type { DataSource } from "./fuente";

export interface EquipoMini {
  id: number;
  nombre: string;
  nombre_corto: string | null;
  escudo_url: string | null;
}

export interface ProximoFicha {
  partido_id: number;
  fecha_utc: string;
  liga_id: number;
  jornada: number | null;
  es_local: boolean;
  local: EquipoMini;
  visitante: EquipoMini;
  rival: EquipoMini;
  tipo_once: TipoOnce;
  /** true si ya había empezado al cargar la ficha. */
  empezado: boolean;
  /** Fila del once del jugador (null = no aparece o aún no hay once). */
  once: { es_titular: boolean; tipo: "previsto" | "oficial"; prob_titular: number | null } | null;
  arbitro: { id: number; nombre: string; temporada: VArbitroTemporada | null } | null;
}

export interface DatosFicha {
  jugador: {
    id: number;
    nombre: string;
    posicion: Posicion | null;
    dorsal: number | null;
    foto_url: string | null;
  };
  equipo: EquipoMini | null;
  liga: { id: number; nombre: string } | null;
  temporadaActual: string;
  temporadaAnterior: string;
  filasActual: StatsJugadorPartido[];
  filasAnterior: StatsJugadorPartido[];
  equipos: Record<number, EquipoMini>;
  proximo: ProximoFicha | null;
  /** Tasas por 90 de su posición en su liga (prior del modelo). */
  prior: PriorPosicionLiga | null;
  /** v_equipo_temporada de la liga (temporada actual). */
  equiposLiga: VEquipoTemporada[];
  ligaMedias: VLigaMedias[];
  /** liga_id → tipo de competición (filtro Solo liga / Todas de club / Todo). */
  tiposCompeticion: TiposCompeticion;
}

function mini(e: { id: number; nombre: string; nombre_corto: string | null; escudo_url: string | null }): EquipoMini {
  return { id: e.id, nombre: e.nombre, nombre_corto: e.nombre_corto, escudo_url: e.escudo_url };
}

export async function cargarFichaJugador(ds: DataSource, id: number): Promise<DatosFicha | null> {
  const j = await ds.getJugador(id);
  if (!j) return null;
  const ligaId = j.liga?.id ?? j.equipo?.liga_id ?? null;
  const temporada = ligaId !== null ? await ds.getTemporadaActual(ligaId) : null;
  const tActual = temporada ?? temporadaPorFecha(ds.ahora());
  const tAnterior = temporadaAnterior(tActual);

  const [filas, prox, prior, equiposLiga, ligaMedias, equiposDeLiga] = await Promise.all([
    ds.getStatsJugador(id, [tActual, tAnterior]),
    ds.getProximoPartidoJugador(id),
    ligaId !== null ? ds.getPriorPosicion(ligaId, tActual).catch(() => null) : Promise.resolve(null),
    ligaId !== null ? ds.getEquiposTemporadaLiga(ligaId, tActual).catch(() => []) : Promise.resolve([]),
    ligaId !== null ? ds.getLigaMedias(ligaId, tActual).catch(() => []) : Promise.resolve([]),
    ligaId !== null ? ds.getEquiposLiga(ligaId) : Promise.resolve([]),
  ]);

  const equipos: Record<number, EquipoMini> = {};
  for (const e of equiposDeLiga) equipos[e.id] = mini(e);
  if (j.equipo) equipos[j.equipo.id] = mini(j.equipo);
  // Rivales de otras ligas (p. ej. temporada anterior con ascensos/descensos).
  const faltan = [...new Set(filas.map((f) => f.rival_id))].filter((rid) => !equipos[rid]);
  const extra = await Promise.all(faltan.slice(0, 60).map((rid) => ds.getEquipo(rid)));
  for (const e of extra) if (e) equipos[e.id] = mini(e);

  const tipos = await tiposCompeticion(ds, filas.map((f) => f.liga_id));

  let proximo: ProximoFicha | null = null;
  if (prox) {
    const p = prox.partido;
    const esLocal = j.equipo_id === p.local_id;
    const arbTemp = p.arbitro ? await ds.getArbitroTemporada(p.arbitro.id, p.temporada).catch(() => null) : null;
    equipos[p.local.id] ??= mini(p.local);
    equipos[p.visitante.id] ??= mini(p.visitante);
    proximo = {
      partido_id: p.id,
      fecha_utc: p.fecha_utc,
      liga_id: p.liga_id,
      jornada: p.jornada,
      es_local: esLocal,
      local: mini(p.local),
      visitante: mini(p.visitante),
      rival: mini(esLocal ? p.visitante : p.local),
      tipo_once: p.tipo_once,
      empezado: p.estado !== "programado" || Date.parse(p.fecha_utc) <= ds.ahora().getTime(),
      once: prox.once ? { es_titular: prox.once.es_titular, tipo: prox.once.tipo, prob_titular: prox.once.prob_titular } : null,
      arbitro: p.arbitro ? { id: p.arbitro.id, nombre: p.arbitro.nombre, temporada: arbTemp } : null,
    };
  }

  return {
    jugador: { id: j.id, nombre: j.nombre, posicion: j.posicion, dorsal: j.dorsal, foto_url: j.foto_url },
    equipo: j.equipo ? mini(j.equipo) : null,
    liga: j.liga ? { id: j.liga.id, nombre: j.liga.nombre } : null,
    temporadaActual: tActual,
    temporadaAnterior: tAnterior,
    filasActual: filas.filter((f) => f.temporada === tActual),
    filasAnterior: filas.filter((f) => f.temporada === tAnterior),
    equipos,
    proximo,
    prior,
    equiposLiga: equiposLiga.filter((v) => v.condicion === "total"),
    ligaMedias,
    tiposCompeticion: tipos,
  };
}
