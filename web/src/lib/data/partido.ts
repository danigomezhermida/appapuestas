/**
 * Datos de la ficha de partido (servidor): cabecera, comparativa de la temporada (vistas),
 * filas de equipo para el modelo y la tendencia de xG, onces con su origen, filas compactas
 * de los jugadores para la tabla y perfil del árbitro. Todo serializable para el cliente.
 */
import type { PriorPosicionLiga } from "../engine/modelo";
import { filtrarPorAlcance } from "../engine/ventanas";
import { comprimirFila, construirOnces, type FilaCompacta, type JugadorDelPartido, type OrigenOnce } from "../partido";
import { temporadaAnterior } from "../temporada";
import type { Arbitro, StatsEquipoPartido, VArbitroTemporada, VEquipoTemporada, VLigaMedias } from "../types";
import type { DataSource, MediasArbitrajeLiga, PartidoArbitro, PartidoDetalle } from "./fuente";
import { arbitroTemporadaDesdePartidos, calcularEquipoTemporada, calcularLigaMedias } from "./agregados";
import { tiposCompeticion } from "./competicion";
import type { EquipoMini } from "./ficha";

/** Umbral de minutos por debajo del cual el modelo usa la temporada anterior en el prior. */
const MIN_TEMPORADA_ANTERIOR = 270;

export interface ArbitroPartido {
  arbitro: Arbitro;
  temporada: VArbitroTemporada | null;
  liga: MediasArbitrajeLiga | null;
  ultimos: PartidoArbitro[];
}

export interface DatosPartido {
  partido: PartidoDetalle;
  temporada: string;
  /** true si ya empezó (o terminó) al cargar: las filas se cortan antes del inicio. */
  empezado: boolean;
  finalizado: boolean;
  local: EquipoMini;
  visitante: EquipoMini;
  /**
   * v_equipo_temporada (total/local/visitante) de cada equipo y v_liga_medias. Si el partido
   * ya empezó, recalculadas sólo con partidos ANTERIORES al inicio (sin el propio partido ni
   * los posteriores), igual que el prior y el árbitro: es la foto pre-partido del modelo.
   */
  tempLocal: VEquipoTemporada[];
  tempVisitante: VEquipoTemporada[];
  ligaMedias: VLigaMedias[];
  /** Filas de la temporada actual anteriores al partido (más reciente primero). */
  filasLocal: StatsEquipoPartido[];
  filasVisitante: StatsEquipoPartido[];
  /** Filas del propio partido (sólo con stats completas). */
  statsPartido: StatsEquipoPartido[];
  /** Nombres de equipos (rivales de las tendencias). */
  equipos: Record<number, EquipoMini>;
  jugadores: JugadorDelPartido[];
  origenOnce: Record<number, OrigenOnce>;
  /** jugador_id → filas compactas de liga de la temporada actual anteriores al partido. */
  filasJugador: Record<number, FilaCompacta[]>;
  /** jugador_id → filas de la temporada anterior (sólo si tiene < 270 min esta temporada). */
  filasAnteriorJugador: Record<number, FilaCompacta[]>;
  /** jugador_id → su fila en ESTE partido (partido finalizado). */
  filasReales: Record<number, FilaCompacta>;
  prior: PriorPosicionLiga | null;
  arbitro: ArbitroPartido | null;
}

function mini(e: { id: number; nombre: string; nombre_corto: string | null; escudo_url: string | null }): EquipoMini {
  return { id: e.id, nombre: e.nombre, nombre_corto: e.nombre_corto, escudo_url: e.escudo_url };
}

/** Tope de partidos de un árbitro en una temporada al recalcular sus medias «a fecha». */
const MAX_PARTIDOS_ARBITRO_TEMPORADA = 200;

/**
 * Perfil del árbitro del partido. Con `antes` (inicio de un partido ya empezado) todo se
 * calcula sólo con partidos anteriores: ni el propio partido ni los posteriores.
 */
export async function cargarArbitroPartido(
  ds: DataSource,
  p: Pick<PartidoDetalle, "arbitro" | "liga_id">,
  temporada: string,
  limite = 8,
  antes?: string,
): Promise<ArbitroPartido | null> {
  if (!p.arbitro) return null;
  const arbitroId = p.arbitro.id;
  const [temp, liga, ultimos] = await Promise.all([
    (antes
      ? ds
          .getUltimosPartidosArbitro(arbitroId, MAX_PARTIDOS_ARBITRO_TEMPORADA, temporada, antes)
          .then((l) => arbitroTemporadaDesdePartidos(l, arbitroId, temporada))
      : ds.getArbitroTemporada(arbitroId, temporada)
    ).catch(() => null),
    ds.getMediasArbitrajeLiga(p.liga_id, temporada, antes).catch(() => null),
    ds.getUltimosPartidosArbitro(arbitroId, limite, undefined, antes).catch(() => []),
  ]);
  return { arbitro: p.arbitro, temporada: temp, liga, ultimos };
}

/**
 * Vistas de temporada «a fecha»: v_equipo_temporada de ambos equipos y v_liga_medias con sólo
 * las filas de la liga anteriores a `antes`. Sin corte, las vistas de la BD.
 */
async function vistasPartido(
  ds: DataSource,
  p: Pick<PartidoDetalle, "id" | "liga_id" | "local_id" | "visitante_id">,
  temporada: string,
  antes: string | undefined,
): Promise<{ tempLocal: VEquipoTemporada[]; tempVisitante: VEquipoTemporada[]; ligaMedias: VLigaMedias[] }> {
  if (!antes) {
    const [tempLocal, tempVisitante, ligaMedias] = await Promise.all([
      ds.getEquipoTemporada(p.local_id, temporada),
      ds.getEquipoTemporada(p.visitante_id, temporada),
      ds.getLigaMedias(p.liga_id, temporada),
    ]);
    return { tempLocal, tempVisitante, ligaMedias };
  }
  const filas = (await ds.getStatsEquiposLiga(p.liga_id, temporada, antes)).filter(
    (f) => f.fecha_utc < antes && f.partido_id !== p.id && f.liga_id === p.liga_id && f.temporada === temporada,
  );
  const equipos = calcularEquipoTemporada(filas);
  return {
    tempLocal: equipos.filter((v) => v.equipo_id === p.local_id),
    tempVisitante: equipos.filter((v) => v.equipo_id === p.visitante_id),
    ligaMedias: calcularLigaMedias(filas, p.liga_id, temporada),
  };
}

export async function cargarFichaPartido(ds: DataSource, id: number): Promise<DatosPartido | null> {
  const p = await ds.getPartido(id);
  if (!p) return null;
  const temporada = p.temporada;
  const ahora = ds.ahora().getTime();
  const empezado = p.estado !== "programado" || Date.parse(p.fecha_utc) <= ahora;
  const finalizado = p.estado === "finalizado";
  const antes = (f: { fecha_utc: string; partido_id: number }) => f.fecha_utc < p.fecha_utc && f.partido_id !== p.id;
  // Partido empezado/jugado: todo lo agregado (vistas, prior, árbitro) se corta en el inicio.
  // Sin corte, la retrospectiva «modelo vs real» usaría el propio resultado y los posteriores.
  const corte = empezado ? p.fecha_utc : undefined;

  const [{ tempLocal, tempVisitante, ligaMedias }, filasEq, equiposLiga, onces, plantillas, filasJug, prior, statsPartido, arbitro] =
    await Promise.all([
      vistasPartido(ds, p, temporada, corte),
      ds.getStatsEquipos([p.local_id, p.visitante_id], temporada),
      ds.getEquiposLiga(p.liga_id),
      p.tipo_once !== "ninguno" ? ds.getOnces(p.id) : Promise.resolve([]),
      ds.getJugadoresEquipos([p.local_id, p.visitante_id]),
      ds.getStatsJugadoresEquipos([p.local_id, p.visitante_id], temporada),
      ds.getPriorPosicion(p.liga_id, temporada, corte).catch(() => null),
      p.stats_completas ? ds.getStatsPartido(p.id) : Promise.resolve({ equipos: [], jugadores: [] }),
      cargarArbitroPartido(ds, p, temporada, 8, corte),
    ]);

  // Solo partidos de la misma competición (liga) anteriores a éste: nunca mezclar competiciones (PLAN §1.1).
  const filasPrevias = filasEq
    .filter((f) => antes(f) && f.liga_id === p.liga_id)
    .sort((a, b) => b.fecha_utc.localeCompare(a.fecha_utc));
  const filasLocal = filasPrevias.filter((f) => f.equipo_id === p.local_id);
  const filasVisitante = filasPrevias.filter((f) => f.equipo_id === p.visitante_id);

  // Último once usado: filas del partido más reciente (anterior a éste) de cada equipo.
  const ultimoPartido: Record<number, typeof filasJug> = {};
  for (const [eq, filas] of [
    [p.local_id, filasLocal],
    [p.visitante_id, filasVisitante],
  ] as const) {
    const ult = filas[0];
    ultimoPartido[eq] = ult ? filasJug.filter((f) => f.partido_id === ult.partido_id && f.equipo_id === eq) : [];
  }
  // Partido ya jugado sin filas de once: el once real sale de sus stats.
  const oncesEfectivos =
    onces.length || !statsPartido.jugadores.length
      ? onces
      : statsPartido.jugadores
          .filter((s) => s.es_titular || s.minutos > 0)
          .map((s) => {
            const j = plantillas.find((x) => x.id === s.jugador_id);
            return j
              ? {
                  equipo_id: s.equipo_id,
                  jugador_id: s.jugador_id,
                  es_titular: s.es_titular,
                  tipo: "oficial" as const,
                  prob_titular: null,
                  jugador: j,
                }
              : null;
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

  const { jugadores, origen } = construirOnces({
    localId: p.local_id,
    visitanteId: p.visitante_id,
    onces: oncesEfectivos,
    ultimoPartido,
    plantillas,
  });

  const ids = new Set(jugadores.map((j) => j.jugador.id));
  const filasJugador: Record<number, ReturnType<typeof comprimirFila>[]> = {};
  const minutos = new Map<number, number>();
  for (const f of filasJug) {
    if (!ids.has(f.jugador_id) || f.liga_id !== p.liga_id || !antes(f)) continue;
    (filasJugador[f.jugador_id] ??= []).push(comprimirFila(f));
    minutos.set(f.jugador_id, (minutos.get(f.jugador_id) ?? 0) + f.minutos);
  }
  const cortos = [...ids].filter((jid) => (minutos.get(jid) ?? 0) < MIN_TEMPORADA_ANTERIOR);
  const tAnterior = temporadaAnterior(temporada);
  const anteriores = await Promise.all(cortos.map((jid) => ds.getStatsJugador(jid, [tAnterior]).catch(() => [])));
  // Temporada anterior con el mismo alcance que la actual ('Solo liga', PLAN §1.1): sin copas,
  // Europa ni selección en el prior ni en φ, igual que la ficha del jugador y Tendencias.
  const tipos = await tiposCompeticion(ds, anteriores.flat().map((f) => f.liga_id)).catch(() => null);
  const filasAnteriorJugador: Record<number, FilaCompacta[]> = {};
  cortos.forEach((jid, i) => {
    const filas = filtrarPorAlcance(
      anteriores[i].filter((f) => f.temporada === tAnterior && f.minutos > 0),
      "liga",
      tipos,
    );
    if (filas.length) filasAnteriorJugador[jid] = filas.map(comprimirFila);
  });
  const filasReales: Record<number, FilaCompacta> = {};
  for (const s of statsPartido.jugadores) if (ids.has(s.jugador_id)) filasReales[s.jugador_id] = comprimirFila(s);

  const equipos: Record<number, EquipoMini> = {};
  for (const e of equiposLiga) equipos[e.id] = mini(e);
  equipos[p.local.id] = mini(p.local);
  equipos[p.visitante.id] = mini(p.visitante);

  return {
    partido: p,
    temporada,
    empezado,
    finalizado,
    local: mini(p.local),
    visitante: mini(p.visitante),
    tempLocal,
    tempVisitante,
    ligaMedias,
    filasLocal,
    filasVisitante,
    statsPartido: statsPartido.equipos,
    equipos,
    jugadores,
    origenOnce: origen,
    filasJugador,
    filasAnteriorJugador,
    filasReales,
    prior,
    arbitro,
  };
}
