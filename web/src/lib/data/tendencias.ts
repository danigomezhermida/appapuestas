/**
 * Carga de Tendencias en el servidor: partidos próximos del rango, filas de la temporada
 * actual de los equipos implicados, onces, ranking por hit rate y estimación del modelo
 * SOLO para las tarjetas visibles (paginación por `n`).
 */
import { estimarEquipo, estimarJugador, estimarPartido, type EstadoOnce } from "../engine/modelo";
import { probabilidadPush } from "../engine/valor";
import { fechaMadrid, rangoDiasMadrid, sumarDias } from "../fechas";
import type { MercadoEquipo, MercadoJugador } from "../mercados";
import {
  calcularTendenciasEquipos,
  calcularTendenciasJugadores,
  compararTendencias,
  diasDelRango,
  type FiltrosTendencias,
  type ProximoEquipo,
  type Tendencia,
} from "../tendencias";
import { filtrarPorAlcance } from "../engine/ventanas";
import { temporadaAnterior } from "../temporada";
import { tiposCompeticion } from "./competicion";
import type { Equipo, Liga, PartidoOnce, StatsEquipoPartido, StatsJugadorPartido, VEquipoTemporada, VLigaMedias } from "../types";
import type { DataSource, PartidoDetalle } from "./fuente";
import { muestraAnterior, type MuestraAnterior } from "../partido";

export interface EquipoResumen {
  id: number;
  nombre: string;
  nombre_corto: string | null;
  escudo_url: string | null;
}

export interface PartidoOpcion {
  id: number;
  liga_id: number;
  fecha_utc: string;
  local_id: number;
  visitante_id: number;
  tipo_once: PartidoDetalle["tipo_once"];
}

export type TendenciaConModelo = Tendencia & {
  /** Probabilidad del modelo para «más de la línea» (null si no se pudo estimar). */
  p: number | null;
  /** Probabilidad de push (línea entera); 0 con líneas x,5. */
  p_push: number;
  muestra_modelo: number | null;
  /** Muestra de la temporada anterior si entró en el prior del modelo (null si no). */
  muestra_anterior: MuestraAnterior | null;
};

export interface ResultadoTendencias {
  ligas: Liga[];
  /** Partidos próximos del rango (y liga) para el selector. */
  partidos: PartidoOpcion[];
  /** Nº de partidos analizados (tras filtro de liga/partido). */
  partidosAnalizados: number;
  total: number;
  items: TendenciaConModelo[];
  equipos: Record<number, EquipoResumen>;
}

function resumenEquipo(e: Equipo): EquipoResumen {
  return { id: e.id, nombre: e.nombre, nombre_corto: e.nombre_corto, escudo_url: e.escudo_url };
}

function agrupar<T, K>(xs: readonly T[], k: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) {
    const key = k(x);
    const l = m.get(key);
    if (l) l.push(x);
    else m.set(key, [x]);
  }
  return m;
}

function estadoOnce(once: PartidoOnce | undefined): { estado: EstadoOnce; prob_titular?: number | null } {
  if (!once) return { estado: "desconocido" };
  if (once.tipo === "oficial") return { estado: once.es_titular ? "titular" : "suplente" };
  // Once previsto: puede cambiar ⇒ mezcla de escenarios con su probabilidad de titularidad.
  return { estado: "desconocido", prob_titular: once.prob_titular ?? (once.es_titular ? 0.85 : 0.15) };
}

/**
 * Quita de un resultado (posiblemente cacheado) los partidos que ya han empezado según la
 * hora actual: la caché se calculó antes y no debe listarlos como «próximos».
 */
export function sinPartidosEmpezados(r: ResultadoTendencias, ahora: Date): ResultadoTendencias {
  const t = ahora.getTime();
  const futuro = (fecha: string) => Date.parse(fecha) > t;
  const items = r.items.filter((x) => futuro(x.proximo.fecha_utc));
  const partidos = r.partidos.filter((p) => futuro(p.fecha_utc));
  if (items.length === r.items.length && partidos.length === r.partidos.length) return r;
  return {
    ...r,
    partidos,
    items,
    total: Math.max(items.length, r.total - (r.items.length - items.length)),
    partidosAnalizados: Math.max(0, r.partidosAnalizados - (r.partidos.length - partidos.length)),
  };
}

export async function cargarTendencias(ds: DataSource, f: FiltrosTendencias, hoyCivil?: string): Promise<ResultadoTendencias> {
  const ahora = ds.ahora();
  const hoy = hoyCivil && /^\d{4}-\d{2}-\d{2}$/.test(hoyCivil) ? hoyCivil : fechaMadrid(ahora);
  const [d1, d2] = diasDelRango(f.dias, hoy, sumarDias);
  const [ligas, enRango] = await Promise.all([ds.getLigas(), ds.getPartidos(rangoDiasMadrid(d1, d2))]);
  const ordenLiga = new Map(ligas.map((l) => [l.id, l.orden]));

  const proximosTodos = enRango
    .filter((p) => p.estado === "programado" && Date.parse(p.fecha_utc) > ahora.getTime())
    .sort((a, b) => a.fecha_utc.localeCompare(b.fecha_utc) || a.id - b.id);
  const delaLiga = f.liga === null ? proximosTodos : proximosTodos.filter((p) => p.liga_id === f.liga);
  const elegidos = f.partido !== null && delaLiga.some((p) => p.id === f.partido) ? delaLiga.filter((p) => p.id === f.partido) : delaLiga;

  const equipos: Record<number, EquipoResumen> = {};
  const proximos = new Map<number, ProximoEquipo>();
  for (const p of elegidos) {
    equipos[p.local.id] = resumenEquipo(p.local);
    equipos[p.visitante.id] = resumenEquipo(p.visitante);
    for (const [eq, rival, esLocal] of [
      [p.local_id, p.visitante_id, true],
      [p.visitante_id, p.local_id, false],
    ] as const) {
      if (!proximos.has(eq)) {
        proximos.set(eq, { partido_id: p.id, fecha_utc: p.fecha_utc, liga_id: p.liga_id, equipo_id: eq, rival_id: rival, es_local: esLocal, tipo_once: p.tipo_once });
      }
    }
  }
  for (const p of delaLiga) {
    equipos[p.local.id] ??= resumenEquipo(p.local);
    equipos[p.visitante.id] ??= resumenEquipo(p.visitante);
  }

  const partidos: PartidoOpcion[] = delaLiga
    .map((p) => ({ id: p.id, liga_id: p.liga_id, fecha_utc: p.fecha_utc, local_id: p.local_id, visitante_id: p.visitante_id, tipo_once: p.tipo_once }))
    .sort((a, b) => (ordenLiga.get(a.liga_id) ?? 0) - (ordenLiga.get(b.liga_id) ?? 0) || a.fecha_utc.localeCompare(b.fecha_utc));

  const base: ResultadoTendencias = { ligas, partidos, partidosAnalizados: elegidos.length, total: 0, items: [], equipos };
  if (!elegidos.length) return base;

  // Agrupar por liga (cada liga tiene su temporada actual y sus medias).
  const porLiga = agrupar([...proximos.values()], (x) => x.liga_id);
  const ligaIds = [...porLiga.keys()];
  const temporadas = new Map(await Promise.all(ligaIds.map(async (id) => [id, await ds.getTemporadaActual(id)] as const)));

  // Nombres de todos los equipos de las ligas (rivales de la tira).
  const equiposLigas = await Promise.all(ligaIds.map((id) => ds.getEquiposLiga(id)));
  for (const lista of equiposLigas) for (const e of lista) equipos[e.id] ??= resumenEquipo(e);

  const filasEquipoPorLiga = new Map<number, StatsEquipoPartido[]>();
  const filasJugadorPorLiga = new Map<number, StatsJugadorPartido[]>();
  let todos: Tendencia[] = [];
  const oncesPorJugador = new Map<number, PartidoOnce>();

  if (f.vista === "jugadores") {
    // Una sola consulta para los onces de todos los partidos (antes, 2 consultas por partido).
    const conOnce = elegidos.filter((p) => p.tipo_once !== "ninguno");
    const onces = conOnce.length ? await ds.getOncesPartidos(conOnce.map((p) => p.id)) : [];
    for (const o of onces) {
      const prox = proximos.get(o.equipo_id);
      if (prox?.partido_id === o.partido_id) oncesPorJugador.set(o.jugador_id, o);
    }
    const resultados = await Promise.all(
      ligaIds.map(async (ligaId) => {
        const ids = porLiga.get(ligaId)!.map((x) => x.equipo_id);
        const temporada = temporadas.get(ligaId)!;
        const [filasTodas, jugadores] = await Promise.all([ds.getStatsJugadoresEquipos(ids, temporada), ds.getJugadoresEquipos(ids)]);
        const tipos = await tiposCompeticion(ds, filasTodas.map((x) => x.liga_id));
        const filas = filtrarPorAlcance(filasTodas, f.alcance, tipos);
        filasJugadorPorLiga.set(ligaId, filas);
        return calcularTendenciasJugadores({
          filas,
          jugadores: jugadores.filter((j) => j.activo),
          proximos,
          onces: oncesPorJugador,
          temporada,
          tipos,
          filtros: {
            mercado: f.mercado,
            linea: f.linea,
            ventana: f.ventana,
            titulares: f.titulares,
            cond: f.cond,
            hrMin: f.hrMin,
            alcance: f.alcance,
          },
        });
      }),
    );
    todos = resultados.flat();
  } else {
    const resultados = await Promise.all(
      ligaIds.map(async (ligaId) => {
        const ids = porLiga.get(ligaId)!.map((x) => x.equipo_id);
        const temporada = temporadas.get(ligaId)!;
        const filasTodas = await ds.getStatsEquipos(ids, temporada);
        const tipos = await tiposCompeticion(ds, filasTodas.map((x) => x.liga_id));
        const filas = filtrarPorAlcance(filasTodas, f.alcance, tipos);
        filasEquipoPorLiga.set(ligaId, filas);
        return calcularTendenciasEquipos({
          filas,
          proximos,
          temporada,
          tipos,
          filtros: { mercado: f.mercado, linea: f.linea, ventana: f.ventana, cond: f.cond, hrMin: f.hrMin, alcance: f.alcance },
        });
      }),
    );
    todos = resultados.flat();
  }

  todos.sort(compararTendencias);
  const visibles = todos.slice(0, f.n);

  // ---------- Modelo sólo para las tarjetas visibles ----------
  const ligasVisibles = [...new Set(visibles.map((t) => t.proximo.liga_id))];
  const ctxLiga = new Map<
    number,
    { medias: VLigaMedias[]; equiposTemp: VEquipoTemporada[]; prior: Awaited<ReturnType<DataSource["getPriorPosicion"]>> | null }
  >();
  await Promise.all(
    ligasVisibles.map(async (ligaId) => {
      const t = temporadas.get(ligaId)!;
      const [medias, equiposTemp, prior] = await Promise.all([
        ds.getLigaMedias(ligaId, t),
        ds.getEquiposTemporadaLiga(ligaId, t),
        f.vista === "jugadores" ? ds.getPriorPosicion(ligaId, t) : Promise.resolve(null),
      ]);
      ctxLiga.set(ligaId, { medias, equiposTemp, prior });
    }),
  );
  const totalDe = (rows: VEquipoTemporada[], id: number) => rows.find((v) => v.equipo_id === id && v.condicion === "total") ?? null;

  const items: TendenciaConModelo[] = await Promise.all(
    visibles.map(async (t): Promise<TendenciaConModelo> => {
      const ligaId = t.proximo.liga_id;
      const temporada = temporadas.get(ligaId)!;
      const ctx = ctxLiga.get(ligaId)!;
      const ligaTotal = ctx.medias.find((m) => m.condicion === "total") ?? null;
      try {
        if (t.tipo === "jugador") {
          const mercado = f.mercado as MercadoJugador;
          const filas = (filasJugadorPorLiga.get(ligaId) ?? []).filter((x) => x.jugador_id === t.jugador.id);
          const minutos = filas.reduce((a, x) => a + (x.temporada === temporada ? x.minutos : 0), 0);
          const filasAnterior =
            minutos < 270
              ? await ds.getStatsJugador(t.jugador.id, [temporadaAnterior(temporada)]).then(async (fs) =>
                  filtrarPorAlcance(fs, f.alcance, await tiposCompeticion(ds, fs.map((x) => x.liga_id))),
                )
              : [];
          const pos = t.jugador.posicion;
          const est = estimarJugador({
            mercado,
            linea: f.linea,
            lado: "mas",
            posicion: pos,
            temporada,
            filas,
            filasAnterior,
            priorPosicion90: pos && ctx.prior ? ctx.prior[pos][mercado] : null,
            esLocal: t.proximo.es_local,
            rivalTemporada: totalDe(ctx.equiposTemp, t.proximo.rival_id),
            ligaMedias: ligaTotal,
            once: estadoOnce(oncesPorJugador.get(t.jugador.id)),
          });
          return {
            ...t,
            p: est.p,
            p_push: probabilidadPush(f.linea, est.p_mas, est.p_menos),
            muestra_modelo: est.muestra.partidos,
            muestra_anterior: muestraAnterior(est.muestra),
          };
        }
        const filasLiga = filasEquipoPorLiga.get(ligaId) ?? [];
        if (f.mercado === "btts") {
          const localId = t.proximo.es_local ? t.equipo_id : t.proximo.rival_id;
          const visitId = t.proximo.es_local ? t.proximo.rival_id : t.equipo_id;
          const est = estimarPartido({
            mercado: "btts",
            linea: 0.5,
            lado: "mas",
            local: { temporada, filas: filasLiga.filter((x) => x.equipo_id === localId), ligaMedias: ctx.medias, rivalTemporada: totalDe(ctx.equiposTemp, visitId) },
            visitante: { temporada, filas: filasLiga.filter((x) => x.equipo_id === visitId), ligaMedias: ctx.medias, rivalTemporada: totalDe(ctx.equiposTemp, localId) },
          });
          return { ...t, p: est.p, p_push: probabilidadPush(f.linea, est.p_mas, est.p_menos), muestra_modelo: est.muestra.partidos, muestra_anterior: null };
        }
        const est = estimarEquipo({
          mercado: f.mercado as MercadoEquipo,
          linea: f.linea,
          lado: "mas",
          temporada,
          filas: filasLiga.filter((x) => x.equipo_id === t.equipo_id),
          esLocal: t.proximo.es_local,
          ligaMedias: ctx.medias,
          rivalTemporada: totalDe(ctx.equiposTemp, t.proximo.rival_id),
        });
        return { ...t, p: est.p, p_push: probabilidadPush(f.linea, est.p_mas, est.p_menos), muestra_modelo: est.muestra.partidos, muestra_anterior: null };
      } catch {
        return { ...t, p: null, p_push: 0, muestra_modelo: null, muestra_anterior: null };
      }
    }),
  );

  return { ...base, total: todos.length, items };
}
