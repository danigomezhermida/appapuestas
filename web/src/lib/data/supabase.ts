/**
 * SupabaseDataSource: lectura pública con la clave anon (RLS: SELECT público).
 * Usa las tablas y las vistas de 0003_views.sql. Las relaciones (liga, equipos, árbitro)
 * se resuelven con consultas `in(...)` y se unen en memoria, sin depender de nombres de FK.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { calcularMediasArbitrajeLiga } from "./agregados";
import { calcularPriorPosicion, type PriorPosicionLiga } from "../engine/modelo";
import { temporadaActual as temporadaActualDe } from "../temporada";
import type { DatosResolucion } from "../storage/resolver";
import type {
  Arbitro,
  Equipo,
  Jugador,
  Liga,
  Partido,
  PartidoOnce,
  StatsEquipoPartido,
  StatsJugadorPartido,
  VArbitroTemporada,
  VEquipoTemporada,
  VEstadoSync,
  VLigaMedias,
} from "../types";
import {
  LIMITE_BUSQUEDA,
  normalizarTexto,
  type DataSource,
  type EquipoDetalle,
  type FiltroPartidos,
  type JugadorDetalle,
  type MediasArbitrajeLiga,
  type OnceDetalle,
  type OpcionesPartidosEquipo,
  type PartidoArbitro,
  type PartidoDetalle,
  type ProximoPartidoJugador,
  type ResultadoBusqueda,
} from "./fuente";

const PAGINA = 1000;
/** Ids por consulta `in.(…)` (longitud de URL). */
const LOTE_IDS = 200;
/** Páginas pedidas a la vez cuando una consulta pasa de 1000 filas. */
const PAGINAS_PARALELAS = 4;
/** Columnas de stats_jugador_partido que necesita calcularPriorPosicion (posición, minutos y mercados). */
const COLUMNAS_PRIOR =
  "partido_id,jugador_id,posicion,minutos,remates,remates_puerta,faltas_cometidas,faltas_recibidas,entradas,amarillas,rojas,goles,asistencias";
/** Tiempo de vida de las cachés en memoria del servidor (catálogo y agregados). */
const TTL_MS = 10 * 60_000;

/** PostgREST puede devolver `numeric` como texto según la configuración: forzamos número. */
function numerizar<T extends object>(fila: T): T {
  const o = fila as Record<string, unknown>;
  for (const k of Object.keys(o)) {
    const v = o[k];
    if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v) && k !== "temporada" && k !== "fuente_id" && k !== "nombre") {
      o[k] = Number(v);
    }
  }
  return fila;
}

function unicos(xs: readonly (number | null | undefined)[]): number[] {
  return [...new Set(xs.filter((x): x is number => typeof x === "number"))];
}

/** Escapa comodines de LIKE. */
function patronLike(q: string): string {
  return `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

class CacheTTL<V> {
  private m = new Map<string, { t: number; v: Promise<V> }>();
  get(k: string, f: () => Promise<V>): Promise<V> {
    const e = this.m.get(k);
    const ahora = Date.now();
    if (e && ahora - e.t < TTL_MS) return e.v;
    const v = f().catch((err) => {
      this.m.delete(k);
      throw err;
    });
    this.m.set(k, { t: ahora, v });
    return v;
  }
}

export class SupabaseDataSource implements DataSource {
  readonly isDemo = false;
  readonly nombre = "Supabase";
  private sb: SupabaseClient;
  private cacheLigas = new CacheTTL<Liga[]>();
  private cacheTemporada = new CacheTTL<string>();
  private cachePrior = new CacheTTL<PriorPosicionLiga>();
  private cacheEquiposTemp = new CacheTTL<VEquipoTemporada[]>();
  private cacheLigaMedias = new CacheTTL<VLigaMedias[]>();
  private cacheArbitrajeLiga = new CacheTTL<MediasArbitrajeLiga | null>();

  constructor(url: string, anonKey: string, cliente?: SupabaseClient) {
    this.sb =
      cliente ??
      createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      });
  }

  ahora(): Date {
    return new Date();
  }

  private async q<T>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
    const { data, error } = await p;
    if (error) throw new Error(`Supabase: ${error.message}`);
    return ((data as T[] | null) ?? []).map((f) => numerizar(f as object) as T);
  }

  /**
   * Recorre todas las páginas de una consulta (PostgREST limita a 1000 filas). La primera
   * página va sola (casi todas las consultas caben en ella); si viene llena, las siguientes
   * se piden de PAGINAS_PARALELAS en PAGINAS_PARALELAS. `construir` debe fijar un orden estable.
   */
  private async todas<T>(
    construir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  ): Promise<T[]> {
    const res: T[] = await this.q<T>(construir(0, PAGINA - 1));
    if (res.length < PAGINA) return res;
    for (let desde = PAGINA; ; desde += PAGINA * PAGINAS_PARALELAS) {
      const paginas = await Promise.all(
        Array.from({ length: PAGINAS_PARALELAS }, (_, i) => {
          const a = desde + i * PAGINA;
          return this.q<T>(construir(a, a + PAGINA - 1));
        }),
      );
      for (const pg of paginas) res.push(...pg);
      if (paginas.some((pg) => pg.length < PAGINA)) break;
    }
    return res;
  }

  // ---------- catálogo -------------------------------------------------------

  getLigas(): Promise<Liga[]> {
    return this.cacheLigas.get("ligas", () =>
      this.q<Liga>(this.sb.from("ligas").select("*").eq("activa", true).order("orden")),
    );
  }

  async getLiga(id: number): Promise<Liga | null> {
    const ligas = await this.getLigas();
    return ligas.find((l) => l.id === id) ?? (await this.q<Liga>(this.sb.from("ligas").select("*").eq("id", id)))[0] ?? null;
  }

  getTemporadaActual(ligaId: number): Promise<string> {
    return this.cacheTemporada.get(String(ligaId), async () => {
      const filas = await this.q<{ temporada: string }>(
        this.sb.from("partidos").select("temporada").eq("liga_id", ligaId).order("temporada", { ascending: false }).limit(1),
      );
      return temporadaActualDe(filas.map((f) => f.temporada), this.ahora());
    });
  }

  private async equiposPorId(ids: number[]): Promise<Map<number, Equipo>> {
    if (!ids.length) return new Map();
    const filas = await this.q<Equipo>(this.sb.from("equipos").select("*").in("id", ids));
    return new Map(filas.map((e) => [e.id, e]));
  }

  private async arbitrosPorId(ids: number[]): Promise<Map<number, Arbitro>> {
    if (!ids.length) return new Map();
    const filas = await this.q<Arbitro>(this.sb.from("arbitros").select("*").in("id", ids));
    return new Map(filas.map((a) => [a.id, a]));
  }

  async getEquipo(id: number): Promise<EquipoDetalle | null> {
    const [e] = await this.q<Equipo>(this.sb.from("equipos").select("*").eq("id", id));
    if (!e) return null;
    return { ...e, liga: e.liga_id !== null ? await this.getLiga(e.liga_id) : null };
  }

  getEquiposLiga(ligaId: number): Promise<Equipo[]> {
    return this.q<Equipo>(this.sb.from("equipos").select("*").eq("liga_id", ligaId).order("nombre"));
  }

  async getJugador(id: number): Promise<JugadorDetalle | null> {
    const [j] = await this.q<Jugador>(this.sb.from("jugadores").select("*").eq("id", id));
    if (!j) return null;
    const equipo = j.equipo_id !== null ? ((await this.equiposPorId([j.equipo_id])).get(j.equipo_id) ?? null) : null;
    const liga = equipo?.liga_id ? await this.getLiga(equipo.liga_id) : null;
    return { ...j, equipo, liga };
  }

  async getJugadoresEquipos(equipoIds: number[]): Promise<Jugador[]> {
    if (!equipoIds.length) return [];
    return this.todas<Jugador>((a, b) =>
      this.sb.from("jugadores").select("*").in("equipo_id", equipoIds).eq("activo", true).order("id").range(a, b),
    );
  }

  async getArbitro(id: number): Promise<Arbitro | null> {
    return (await this.arbitrosPorId([id])).get(id) ?? null;
  }

  // ---------- partidos -------------------------------------------------------

  private async enriquecer(partidos: Partido[]): Promise<PartidoDetalle[]> {
    const [ligas, equipos, arbitros] = await Promise.all([
      this.getLigas(),
      this.equiposPorId(unicos(partidos.flatMap((p) => [p.local_id, p.visitante_id]))),
      this.arbitrosPorId(unicos(partidos.map((p) => p.arbitro_id))),
    ]);
    const ligaPorId = new Map(ligas.map((l) => [l.id, l]));
    const res: PartidoDetalle[] = [];
    for (const p of partidos) {
      const liga = ligaPorId.get(p.liga_id) ?? (await this.getLiga(p.liga_id));
      const local = equipos.get(p.local_id);
      const visitante = equipos.get(p.visitante_id);
      if (!liga || !local || !visitante) continue;
      res.push({ ...p, liga, local, visitante, arbitro: p.arbitro_id !== null ? (arbitros.get(p.arbitro_id) ?? null) : null });
    }
    return res;
  }

  async getPartidos(f: FiltroPartidos): Promise<PartidoDetalle[]> {
    const partidos = await this.todas<Partido>((a, b) => {
      let q = this.sb.from("partidos").select("*").gte("fecha_utc", f.desde).lt("fecha_utc", f.hasta);
      if (f.ligaIds?.length) q = q.in("liga_id", f.ligaIds);
      return q.order("fecha_utc").order("id").range(a, b);
    });
    const det = await this.enriquecer(partidos);
    return det.sort((a, b) => a.liga.orden - b.liga.orden || a.fecha_utc.localeCompare(b.fecha_utc) || a.id - b.id);
  }

  async getPartido(id: number): Promise<PartidoDetalle | null> {
    const filas = await this.q<Partido>(this.sb.from("partidos").select("*").eq("id", id));
    const [d] = await this.enriquecer(filas);
    return d ?? null;
  }

  async getPartidosEquipo(equipoId: number, op: OpcionesPartidosEquipo = {}): Promise<PartidoDetalle[]> {
    let q = this.sb.from("partidos").select("*").or(`local_id.eq.${equipoId},visitante_id.eq.${equipoId}`);
    if (op.temporada) q = q.eq("temporada", op.temporada);
    if (op.desde) q = q.gte("fecha_utc", op.desde);
    if (op.hasta) q = q.lt("fecha_utc", op.hasta);
    if (op.soloCompletos) q = q.eq("stats_completas", true);
    q = q.order("fecha_utc", { ascending: op.orden === "asc" });
    if (op.limite) q = q.limit(op.limite);
    return this.enriquecer(await this.q<Partido>(q));
  }

  async getProximoPartidoEquipo(equipoId: number): Promise<PartidoDetalle | null> {
    const filas = await this.q<Partido>(
      this.sb
        .from("partidos")
        .select("*")
        .or(`local_id.eq.${equipoId},visitante_id.eq.${equipoId}`)
        .in("estado", ["programado", "en_juego"])
        .gte("fecha_utc", new Date(this.ahora().getTime() - 3 * 3600_000).toISOString())
        .order("fecha_utc")
        .limit(1),
    );
    const [d] = await this.enriquecer(filas);
    return d ?? null;
  }

  async getProximoPartidoJugador(jugadorId: number): Promise<ProximoPartidoJugador | null> {
    const [j] = await this.q<Jugador>(this.sb.from("jugadores").select("*").eq("id", jugadorId));
    if (!j?.equipo_id) return null;
    const partido = await this.getProximoPartidoEquipo(j.equipo_id);
    if (!partido) return null;
    const [once] = await this.getOncesJugador(jugadorId, [partido.id]);
    return { partido, once: once ?? null };
  }

  async getOnces(partidoId: number): Promise<OnceDetalle[]> {
    const onces = await this.q<PartidoOnce>(this.sb.from("partido_onces").select("*").eq("partido_id", partidoId));
    if (!onces.length) return [];
    const jugadores = await this.q<Jugador>(this.sb.from("jugadores").select("*").in("id", unicos(onces.map((o) => o.jugador_id))));
    const porId = new Map(jugadores.map((j) => [j.id, j]));
    return onces.filter((o) => porId.has(o.jugador_id)).map((o) => ({ ...o, jugador: porId.get(o.jugador_id) as Jugador }));
  }

  async getOncesPartidos(partidoIds: number[]): Promise<OnceDetalle[]> {
    const ids = unicos(partidoIds);
    if (!ids.length) return [];
    const onces = await this.todas<PartidoOnce>((a, b) =>
      this.sb.from("partido_onces").select("*").in("partido_id", ids).order("partido_id").order("jugador_id").range(a, b),
    );
    if (!onces.length) return [];
    // Por lotes: cientos de ids en un `in.(…)` alargan demasiado la URL de PostgREST.
    const jugIds = unicos(onces.map((o) => o.jugador_id));
    const lotes: number[][] = [];
    for (let i = 0; i < jugIds.length; i += LOTE_IDS) lotes.push(jugIds.slice(i, i + LOTE_IDS));
    const jugadores = (
      await Promise.all(lotes.map((l) => this.q<Jugador>(this.sb.from("jugadores").select("*").in("id", l))))
    ).flat();
    const porId = new Map(jugadores.map((j) => [j.id, j]));
    return onces.filter((o) => porId.has(o.jugador_id)).map((o) => ({ ...o, jugador: porId.get(o.jugador_id) as Jugador }));
  }

  async getOncesJugador(jugadorId: number, partidoIds: number[]): Promise<PartidoOnce[]> {
    if (!partidoIds.length) return [];
    return this.q<PartidoOnce>(this.sb.from("partido_onces").select("*").eq("jugador_id", jugadorId).in("partido_id", partidoIds));
  }

  // ---------- stats ----------------------------------------------------------

  async getStatsJugador(jugadorId: number, temporadas: string[]): Promise<StatsJugadorPartido[]> {
    if (!temporadas.length) return [];
    return this.todas<StatsJugadorPartido>((a, b) =>
      this.sb
        .from("stats_jugador_partido")
        .select("*")
        .eq("jugador_id", jugadorId)
        .in("temporada", temporadas)
        .order("fecha_utc", { ascending: false })
        .range(a, b),
    );
  }

  async getStatsJugadoresEquipos(equipoIds: number[], temporada: string): Promise<StatsJugadorPartido[]> {
    if (!equipoIds.length) return [];
    return this.todas<StatsJugadorPartido>((a, b) =>
      this.sb
        .from("stats_jugador_partido")
        .select("*")
        .in("equipo_id", equipoIds)
        .eq("temporada", temporada)
        .order("fecha_utc", { ascending: false })
        .order("jugador_id")
        .range(a, b),
    );
  }

  async getStatsJugadoresLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsJugadorPartido[]> {
    return this.todas<StatsJugadorPartido>((a, b) => {
      let c = this.sb.from("stats_jugador_partido").select("*").eq("liga_id", ligaId).eq("temporada", temporada);
      if (antes) c = c.lt("fecha_utc", antes);
      return c.order("partido_id").order("jugador_id").range(a, b);
    });
  }

  getPriorPosicion(ligaId: number, temporada: string, antes?: string): Promise<PriorPosicionLiga> {
    // Sólo las columnas que usa el prior (no `select *`): ~10 000 filas por liga y temporada.
    return this.cachePrior.get(`${ligaId}|${temporada}|${antes ?? ""}`, async () =>
      calcularPriorPosicion(
        await this.todas<StatsJugadorPartido>((a, b) => {
          let c = this.sb.from("stats_jugador_partido").select(COLUMNAS_PRIOR).eq("liga_id", ligaId).eq("temporada", temporada);
          if (antes) c = c.lt("fecha_utc", antes);
          return c.order("partido_id").order("jugador_id").range(a, b);
        }),
      ),
    );
  }

  async getStatsEquipo(equipoId: number, temporadas: string[]): Promise<StatsEquipoPartido[]> {
    if (!temporadas.length) return [];
    return this.todas<StatsEquipoPartido>((a, b) =>
      this.sb
        .from("stats_equipo_partido")
        .select("*")
        .eq("equipo_id", equipoId)
        .in("temporada", temporadas)
        .order("fecha_utc", { ascending: false })
        .range(a, b),
    );
  }

  async getStatsEquipos(equipoIds: number[], temporada: string): Promise<StatsEquipoPartido[]> {
    if (!equipoIds.length) return [];
    return this.todas<StatsEquipoPartido>((a, b) =>
      this.sb
        .from("stats_equipo_partido")
        .select("*")
        .in("equipo_id", equipoIds)
        .eq("temporada", temporada)
        .order("fecha_utc", { ascending: false })
        .order("equipo_id")
        .range(a, b),
    );
  }

  async getStatsEquiposLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsEquipoPartido[]> {
    return this.todas<StatsEquipoPartido>((a, b) => {
      let c = this.sb.from("stats_equipo_partido").select("*").eq("liga_id", ligaId).eq("temporada", temporada);
      if (antes) c = c.lt("fecha_utc", antes);
      return c.order("partido_id").order("equipo_id").range(a, b);
    });
  }

  async getStatsPartido(partidoId: number) {
    const [equipos, jugadores] = await Promise.all([
      this.q<StatsEquipoPartido>(this.sb.from("stats_equipo_partido").select("*").eq("partido_id", partidoId)),
      this.q<StatsJugadorPartido>(this.sb.from("stats_jugador_partido").select("*").eq("partido_id", partidoId)),
    ]);
    return { equipos, jugadores };
  }

  // ---------- vistas ---------------------------------------------------------

  getEquipoTemporada(equipoId: number, temporada: string): Promise<VEquipoTemporada[]> {
    return this.q<VEquipoTemporada>(
      this.sb.from("v_equipo_temporada").select("*").eq("equipo_id", equipoId).eq("temporada", temporada),
    );
  }

  getEquiposTemporadaLiga(ligaId: number, temporada: string): Promise<VEquipoTemporada[]> {
    return this.cacheEquiposTemp.get(`${ligaId}|${temporada}`, () =>
      this.todas<VEquipoTemporada>((a, b) =>
        this.sb.from("v_equipo_temporada").select("*").eq("liga_id", ligaId).eq("temporada", temporada).order("equipo_id").range(a, b),
      ),
    );
  }

  getLigaMedias(ligaId: number, temporada: string): Promise<VLigaMedias[]> {
    return this.cacheLigaMedias.get(`${ligaId}|${temporada}`, () =>
      this.q<VLigaMedias>(this.sb.from("v_liga_medias").select("*").eq("liga_id", ligaId).eq("temporada", temporada)),
    );
  }

  async getArbitroTemporada(arbitroId: number, temporada: string): Promise<VArbitroTemporada | null> {
    const [v] = await this.q<VArbitroTemporada>(
      this.sb.from("v_arbitro_temporada").select("*").eq("arbitro_id", arbitroId).eq("temporada", temporada),
    );
    return v ?? null;
  }

  async getUltimosPartidosArbitro(arbitroId: number, limite = 10, temporada?: string, antes?: string): Promise<PartidoArbitro[]> {
    let consulta = this.sb.from("partidos").select("*").eq("arbitro_id", arbitroId).eq("stats_completas", true);
    if (temporada) consulta = consulta.eq("temporada", temporada);
    if (antes) consulta = consulta.lt("fecha_utc", antes);
    const partidos = await this.q<Partido>(consulta.order("fecha_utc", { ascending: false }).limit(limite));
    if (!partidos.length) return [];
    const [det, stats] = await Promise.all([
      this.enriquecer(partidos),
      this.q<StatsEquipoPartido>(
        this.sb
          .from("stats_equipo_partido")
          .select("partido_id,faltas_cometidas,amarillas,rojas")
          .in("partido_id", partidos.map((p) => p.id)),
      ),
    ]);
    return det.map((partido) => {
      const s = stats.filter((x) => x.partido_id === partido.id);
      const faltas = s.map((x) => x.faltas_cometidas).filter((x): x is number => x !== null);
      return {
        partido,
        faltas: faltas.length ? faltas.reduce((a, b) => a + b, 0) : null,
        amarillas: s.reduce((a, x) => a + (x.amarillas ?? 0), 0),
        rojas: s.reduce((a, x) => a + (x.rojas ?? 0), 0),
        penaltis: (partido.penaltis_local ?? 0) + (partido.penaltis_visitante ?? 0),
      };
    });
  }

  getMediasArbitrajeLiga(ligaId: number, temporada: string, antes?: string): Promise<MediasArbitrajeLiga | null> {
    return this.cacheArbitrajeLiga.get(`${ligaId}|${temporada}|${antes ?? ""}`, async () => {
      const [partidos, stats] = await Promise.all([
        this.todas<Partido>((a, b) => {
          let c = this.sb
            .from("partidos")
            .select("id,temporada,stats_completas,penaltis_local,penaltis_visitante")
            .eq("liga_id", ligaId)
            .eq("temporada", temporada)
            .eq("stats_completas", true);
          if (antes) c = c.lt("fecha_utc", antes);
          return c.order("id").range(a, b);
        }),
        this.todas<StatsEquipoPartido>((a, b) => {
          let c = this.sb
            .from("stats_equipo_partido")
            .select("partido_id,faltas_cometidas,amarillas,rojas")
            .eq("liga_id", ligaId)
            .eq("temporada", temporada);
          if (antes) c = c.lt("fecha_utc", antes);
          return c.order("partido_id").order("equipo_id").range(a, b);
        }),
      ]);
      const porPartido = new Map<number, StatsEquipoPartido[]>();
      for (const s of stats) {
        const l = porPartido.get(s.partido_id);
        if (l) l.push(s);
        else porPartido.set(s.partido_id, [s]);
      }
      return calcularMediasArbitrajeLiga(partidos, porPartido, ligaId, temporada);
    });
  }

  getEstadoSync(): Promise<VEstadoSync[]> {
    return this.q<VEstadoSync>(this.sb.from("v_estado_sync").select("*").order("liga_id"));
  }

  // ---------- búsqueda y resolución -----------------------------------------

  async buscar(q: string, limite = LIMITE_BUSQUEDA): Promise<ResultadoBusqueda> {
    const limpio = q.trim();
    if (normalizarTexto(limpio).length < 2) return { jugadores: [], equipos: [] };
    const patron = patronLike(limpio);
    const [jugadores, equipos] = await Promise.all([
      this.q<Jugador>(this.sb.from("jugadores").select("*").ilike("nombre", patron).eq("activo", true).order("nombre").limit(limite)),
      this.q<Equipo>(this.sb.from("equipos").select("*").ilike("nombre", patron).order("nombre").limit(limite)),
    ]);
    const [ligas, eqJug] = await Promise.all([this.getLigas(), this.equiposPorId(unicos(jugadores.map((j) => j.equipo_id)))]);
    const ligaPorId = new Map(ligas.map((l) => [l.id, l]));
    return {
      jugadores: jugadores.map((j) => {
        const equipo = j.equipo_id !== null ? (eqJug.get(j.equipo_id) ?? null) : null;
        return { ...j, equipo, liga: equipo?.liga_id ? (ligaPorId.get(equipo.liga_id) ?? null) : null };
      }),
      equipos: equipos.map((e) => ({ ...e, liga: e.liga_id !== null ? (ligaPorId.get(e.liga_id) ?? null) : null })),
    };
  }

  async getDatosResolucion(partidoIds: number[], jugadorIds: number[]): Promise<DatosResolucion> {
    if (!partidoIds.length) return { partidos: [], statsJugador: [], statsEquipo: [] };
    const partidos = await this.q<Pick<Partido, "id" | "estado" | "stats_completas" | "local_id" | "visitante_id">>(
      this.sb.from("partidos").select("id,estado,stats_completas,local_id,visitante_id").in("id", partidoIds),
    );
    const completos = partidos.filter((p) => p.stats_completas).map((p) => p.id);
    if (!completos.length) return { partidos, statsJugador: [], statsEquipo: [] };
    // Paginado y con orden estable: PostgREST corta en 1000 filas y una fila de jugador perdida
    // anularía su línea (jugador «sin minutos»). Los ids van por lotes (longitud de URL).
    const lotes = (ids: number[]) => {
      const res: number[][] = [];
      for (let i = 0; i < ids.length; i += LOTE_IDS) res.push(ids.slice(i, i + LOTE_IDS));
      return res;
    };
    const jugIds = unicos(jugadorIds);
    const [statsEquipo, statsJugador] = await Promise.all([
      Promise.all(
        lotes(completos).map((ps) =>
          this.todas<StatsEquipoPartido>((a, b) =>
            this.sb.from("stats_equipo_partido").select("*").in("partido_id", ps).order("partido_id").order("equipo_id").range(a, b),
          ),
        ),
      ).then((x) => x.flat()),
      Promise.all(
        lotes(completos).flatMap((ps) =>
          lotes(jugIds).map((js) =>
            this.todas<StatsJugadorPartido>((a, b) =>
              this.sb
                .from("stats_jugador_partido")
                .select("*")
                .in("partido_id", ps)
                .in("jugador_id", js)
                .order("partido_id")
                .order("jugador_id")
                .range(a, b),
            ),
          ),
        ),
      ).then((x) => x.flat()),
    ]);
    return { partidos, statsJugador, statsEquipo };
  }
}
