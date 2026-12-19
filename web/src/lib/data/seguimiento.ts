/**
 * Contexto en vivo de las líneas seguidas (servidor), para /seguimiento:
 *  · partido de la línea (modo partido) o próximo partido del objetivo (radar);
 *  · estado del jugador en el once (oficial/previsto/suplente/no convocado/sin once);
 *  · hit rate de la línea en la temporada (solo liga) y tira de los últimos 5.
 * Las líneas viven en el navegador: el cliente manda sólo los campos necesarios.
 */
import {
  contextoFiltro,
  filtrarFilasEquipo,
  filtrarFilasJugador,
  hitRate,
  tiraEquipo,
  tiraJugador,
  valorFilaEquipo,
  type HitRate,
  type ItemTira,
} from "../engine/ventanas";
import { esMercadoValido, valorMercadoJugador } from "../mercados";
import { estadoOnceJugador, type EstadoOnceLinea, type FilaOnceMin } from "../seguimiento";
import type { Lado, ModoSeguimiento, StatsEquipoPartido, TipoObjetivo } from "../types";
import { mapConLimite } from "../servidor/limites";
import { tiposCompeticion } from "./competicion";
import type { DataSource, JugadorDetalle, PartidoDetalle } from "./fuente";

export const MAX_LINEAS_CONTEXTO = 200;
/** Líneas que se resuelven a la vez contra la BD. */
export const CONCURRENCIA_CONTEXTO = 6;

export interface ObjetivoLinea {
  client_id: string;
  modo: ModoSeguimiento;
  tipo_objetivo: TipoObjetivo;
  partido_id: number | null;
  jugador_id: number | null;
  equipo_id: number | null;
  mercado: string;
  linea: number;
  lado: Lado;
}

export interface EquipoNombreMin {
  id: number;
  nombre: string;
  nombre_corto: string | null;
}

export interface PartidoContexto {
  id: number;
  fecha_utc: string;
  estado: PartidoDetalle["estado"];
  liga: string;
  jornada: number | null;
  local: EquipoNombreMin;
  visitante: EquipoNombreMin;
  goles_local: number | null;
  goles_visitante: number | null;
  stats_completas: boolean;
  empezado: boolean;
}

export interface ContextoLineaVivo {
  /** Nombre del objetivo (jugador, equipo o "Local – Visitante"); reconstruye el contexto de líneas sincronizadas desde otro dispositivo. */
  sujeto: string | null;
  partido: PartidoContexto | null;
  once: EstadoOnceLinea | null;
  temporada: string | null;
  hit: HitRate | null;
  ultimos5: ItemTira[];
}

export interface RespuestaContexto {
  ahora: string;
  lineas: Record<string, ContextoLineaVivo>;
  equipos: Record<number, EquipoNombreMin>;
}

/** Valida el cuerpo de la petición; descarta entradas mal formadas. */
export function parsearObjetivos(raw: unknown): ObjetivoLinea[] {
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { lineas?: unknown }).lineas)) return [];
  const id = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null);
  const res: ObjetivoLinea[] = [];
  for (const x of (raw as { lineas: unknown[] }).lineas.slice(0, MAX_LINEAS_CONTEXTO)) {
    if (!x || typeof x !== "object") continue;
    const o = x as Record<string, unknown>;
    const tipo = o.tipo_objetivo;
    if (tipo !== "jugador" && tipo !== "equipo" && tipo !== "partido") continue;
    if (typeof o.client_id !== "string" || o.client_id.length > 64) continue;
    if (typeof o.mercado !== "string" || !esMercadoValido(tipo, o.mercado)) continue;
    if (typeof o.linea !== "number" || !Number.isFinite(o.linea)) continue;
    res.push({
      client_id: o.client_id,
      modo: o.modo === "radar" ? "radar" : "partido",
      tipo_objetivo: tipo,
      partido_id: id(o.partido_id),
      jugador_id: id(o.jugador_id),
      equipo_id: id(o.equipo_id),
      mercado: o.mercado,
      linea: o.linea,
      lado: o.lado === "menos" ? "menos" : "mas",
    });
  }
  return res;
}

function mini(e: { id: number; nombre: string; nombre_corto: string | null }): EquipoNombreMin {
  return { id: e.id, nombre: e.nombre, nombre_corto: e.nombre_corto };
}

/** Memoiza promesas por clave (una consulta por partido/jugador/equipo aunque haya muchas líneas). */
function memo<K, V>(f: (k: K) => Promise<V>): (k: K) => Promise<V> {
  const m = new Map<K, Promise<V>>();
  return (k) => {
    let p = m.get(k);
    if (!p) {
      p = f(k);
      m.set(k, p);
    }
    return p;
  };
}

export async function cargarContextoLineas(ds: DataSource, objetivos: readonly ObjetivoLinea[]): Promise<RespuestaContexto> {
  const ahora = ds.ahora();
  const equipos: Record<number, EquipoNombreMin> = {};

  const partido = memo((id: number) => ds.getPartido(id));
  const jugador = memo((id: number) => ds.getJugador(id));
  const proxJugador = memo((id: number) => ds.getProximoPartidoJugador(id));
  const proxEquipo = memo((id: number) => ds.getProximoPartidoEquipo(id));
  const onces = memo(async (pid: number): Promise<FilaOnceMin[]> => {
    const o = await ds.getOnces(pid);
    if (o.length) return o.map((x) => ({ equipo_id: x.equipo_id, jugador_id: x.jugador_id, es_titular: x.es_titular, tipo: x.tipo }));
    // Partido ya jugado sin onces guardados: la convocatoria real sale de las filas de stats.
    const p = await partido(pid);
    if (!p?.stats_completas) return [];
    const st = await ds.getStatsPartido(pid);
    return st.jugadores.map((j) => ({
      equipo_id: j.equipo_id,
      jugador_id: j.jugador_id,
      es_titular: j.es_titular,
      tipo: "oficial" as const,
    }));
  });
  const temporadaLiga = memo((ligaId: number) => ds.getTemporadaActual(ligaId));
  const statsJugador = memo((k: string) => {
    const [id, t] = k.split("|");
    return ds.getStatsJugador(Number(id), [t]);
  });
  const statsEquipo = memo((k: string) => {
    const [id, t] = k.split("|");
    return ds.getStatsEquipo(Number(id), [t]);
  });
  const equiposLiga = memo((ligaId: number) => ds.getEquiposLiga(ligaId));
  const equipo = memo((id: number) => ds.getEquipo(id));
  // Tipos de competición del catálogo: el hit rate «Solo liga» excluye copas/Europa/selecciones.
  let tiposPromesa: ReturnType<typeof tiposCompeticion> | null = null;
  const tipos = () => (tiposPromesa ??= tiposCompeticion(ds, []));

  function contextoPartido(p: PartidoDetalle): PartidoContexto {
    equipos[p.local.id] = mini(p.local);
    equipos[p.visitante.id] = mini(p.visitante);
    return {
      id: p.id,
      fecha_utc: p.fecha_utc,
      estado: p.estado,
      liga: p.liga.nombre,
      jornada: p.jornada,
      local: mini(p.local),
      visitante: mini(p.visitante),
      goles_local: p.goles_local,
      goles_visitante: p.goles_visitante,
      stats_completas: p.stats_completas,
      empezado: p.estado !== "programado" || Date.parse(p.fecha_utc) <= ahora.getTime(),
    };
  }

  const ligasVistas = new Set<number>();

  async function uno(o: ObjetivoLinea): Promise<ContextoLineaVivo> {
    let p: PartidoDetalle | null = null;
    let j: JugadorDetalle | null = null;
    if (o.tipo_objetivo === "jugador" && o.jugador_id) j = await jugador(o.jugador_id);

    if (o.modo === "partido" && o.partido_id) p = await partido(o.partido_id);
    else if (o.tipo_objetivo === "jugador" && o.jugador_id) p = (await proxJugador(o.jugador_id))?.partido ?? null;
    else if (o.tipo_objetivo === "equipo" && o.equipo_id) p = await proxEquipo(o.equipo_id);
    else if (o.partido_id) p = await partido(o.partido_id);

    const ligaId = p?.liga_id ?? j?.liga?.id ?? null;
    if (ligaId !== null) ligasVistas.add(ligaId);
    // En modo partido la temporada es la del partido; en radar, la actual de la liga.
    const temporada = o.modo === "partido" && p ? p.temporada : ligaId !== null ? await temporadaLiga(ligaId) : (p?.temporada ?? null);

    let once: EstadoOnceLinea | null = null;
    if (o.tipo_objetivo === "jugador" && o.jugador_id && p) {
      once = estadoOnceJugador(await onces(p.id), o.jugador_id, j?.equipo_id ?? null);
    }

    let hit: HitRate | null = null;
    let ultimos5: ItemTira[] = [];
    if (temporada) {
      const ctx = contextoFiltro(temporada, await tipos());
      if (o.tipo_objetivo === "jugador" && o.jugador_id) {
        const filas = filtrarFilasJugador(
          await statsJugador(`${o.jugador_id}|${temporada}`),
          { ventana: "temporada", condicion: "todos", titular: "todos", alcance: "liga" },
          ctx,
        );
        hit = hitRate(
          filas.map((f) => valorMercadoJugador(f, o.mercado)),
          o.linea,
          o.lado,
        );
        ultimos5 = tiraJugador(filas, o.mercado, o.linea, o.lado, 5);
      } else {
        const ids = o.tipo_objetivo === "equipo" ? [o.equipo_id] : p ? [p.local_id, p.visitante_id] : [];
        const todas: StatsEquipoPartido[] = [];
        const vistos = new Set<number>();
        for (const id of ids) {
          if (!id) continue;
          const filas = filtrarFilasEquipo(
            await statsEquipo(`${id}|${temporada}`),
            { ventana: "temporada", condicion: "todos", alcance: "liga" },
            ctx,
          );
          // Totales de partido: cada partido una vez aunque lo jueguen los dos equipos.
          for (const f of filas) {
            if (vistos.has(f.partido_id)) continue;
            vistos.add(f.partido_id);
            todas.push(f);
          }
        }
        hit = hitRate(
          todas.map((f) => valorFilaEquipo(f, o.mercado)),
          o.linea,
          o.lado,
        );
        ultimos5 = tiraEquipo(todas, o.mercado, o.linea, o.lado, 5);
      }
    }
    let sujeto: string | null = null;
    if (o.tipo_objetivo === "jugador") sujeto = j?.nombre ?? null;
    else if (o.tipo_objetivo === "equipo" && o.equipo_id) sujeto = (await equipo(o.equipo_id).catch(() => null))?.nombre ?? null;
    else if (p) sujeto = `${p.local.nombre} – ${p.visitante.nombre}`;
    return { sujeto, partido: p ? contextoPartido(p) : null, once, temporada, hit, ultimos5 };
  }

  const lineas: Record<string, ContextoLineaVivo> = {};
  // Concurrencia limitada: cada línea dispara varias consultas (jugador, partido, onces, stats)
  // y la ruta es pública; sin límite, 200 líneas distintas abrirían ~1000 peticiones a la vez.
  const res = await mapConLimite(objetivos, CONCURRENCIA_CONTEXTO, (o) => uno(o).catch(() => null));
  objetivos.forEach((o, i) => {
    const r = res[i];
    if (r) lineas[o.client_id] = r;
  });

  // Nombres de los rivales de las tiras.
  const ligas = await Promise.all([...ligasVistas].map((l) => equiposLiga(l).catch(() => [])));
  for (const lista of ligas) for (const e of lista) equipos[e.id] ??= mini(e);

  return { ahora: ahora.toISOString(), lineas, equipos };
}
