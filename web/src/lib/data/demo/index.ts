/**
 * DemoDataSource: implementa DataSource sobre el dataset sintético.
 * La base (equipos, jugadores) se genera al primer uso; cada temporada de cada liga
 * se genera bajo demanda y se memoiza por día ancla (Europe/Madrid).
 * El estado visible de cada partido (programado / en juego / finalizado, tipo de once)
 * depende del instante `ahora`.
 */
import { calcularPriorPosicion, type PriorPosicionLiga } from "../../engine/modelo";
import { fechaMadrid, sumarDias } from "../../fechas";
import type { DatosResolucion } from "../../storage/resolver";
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
} from "../../types";
import { calcularArbitroTemporada, calcularEquipoTemporada, calcularLigaMedias, calcularMediasArbitrajeLiga } from "../agregados";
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
} from "../fuente";
import {
  generarBase,
  generarTemporada,
  LIGAS_DEMO,
  type Base,
  type PartidoGenerado,
  type TemporadaGenerada,
} from "./generador";

/** Duración estimada de un partido (min) antes de considerarlo finalizado con stats. */
const DURACION_MIN = 115;

interface IndiceTemporada {
  gen: TemporadaGenerada;
  porId: Map<number, PartidoGenerado>;
  porJugador: Map<number, StatsJugadorPartido[]>;
  porEquipo: Map<number, StatsEquipoPartido[]>;
}

class Universo {
  readonly base: Base;
  private temporadas = new Map<string, IndiceTemporada>();
  readonly ligaPorId: Map<number, Liga>;
  readonly equipoPorId: Map<number, Equipo>;
  readonly jugadorPorId: Map<number, Jugador>;
  readonly arbitroPorId: Map<number, Arbitro>;
  readonly busquedaJugadores: { j: Jugador; n: string }[];
  readonly busquedaEquipos: { e: Equipo; n: string }[];

  constructor(hoy: string) {
    this.base = generarBase(hoy);
    this.ligaPorId = new Map(this.base.ligas.map((l) => [l.id, l]));
    this.equipoPorId = new Map(this.base.equipos.map((e) => [e.id, e]));
    this.jugadorPorId = new Map(this.base.jugadores.map((j) => [j.id, j]));
    this.arbitroPorId = new Map(this.base.arbitros.map((a) => [a.id, a]));
    this.busquedaJugadores = this.base.jugadores.map((j) => ({ j, n: normalizarTexto(j.nombre) }));
    this.busquedaEquipos = this.base.equipos.map((e) => ({ e, n: normalizarTexto(`${e.nombre} ${e.nombre_corto ?? ""}`) }));
  }

  temporada(ligaId: number, temporada: string): IndiceTemporada | null {
    const k = `${ligaId}|${temporada}`;
    let t = this.temporadas.get(k);
    if (t) return t;
    if (temporada !== this.base.temporadaActual && temporada !== this.base.temporadaAnterior) return null;
    const gen: TemporadaGenerada = generarTemporada(this.base, ligaId, temporada);
    const porJugador = new Map<number, StatsJugadorPartido[]>();
    const porEquipo = new Map<number, StatsEquipoPartido[]>();
    for (const pg of gen.partidos) {
      for (const s of pg.statsJugador) {
        const l = porJugador.get(s.jugador_id);
        if (l) l.push(s);
        else porJugador.set(s.jugador_id, [s]);
      }
      for (const s of pg.statsEquipo) {
        const l = porEquipo.get(s.equipo_id);
        if (l) l.push(s);
        else porEquipo.set(s.equipo_id, [s]);
      }
    }
    t = { gen, porId: new Map(gen.partidos.map((p) => [p.partido.id, p])), porJugador, porEquipo };
    this.temporadas.set(k, t);
    return t;
  }

  temporadasDisponibles(): string[] {
    return [this.base.temporadaActual, this.base.temporadaAnterior];
  }

  /** Localiza un partido por id (el id codifica liga y temporada). */
  partido(id: number): PartidoGenerado | null {
    const ligaId = Math.floor(id / 100_000);
    if (!this.ligaPorId.has(ligaId)) return null;
    const temporada = id % 100_000 >= 50_000 ? this.base.temporadaAnterior : this.base.temporadaActual;
    return this.temporada(ligaId, temporada)?.porId.get(id) ?? null;
  }
}

let cacheUniverso: { hoy: string; u: Universo } | null = null;

function universoPara(hoy: string): Universo {
  if (cacheUniverso?.hoy === hoy) return cacheUniverso.u;
  const u = new Universo(hoy);
  cacheUniverso = { hoy, u };
  return u;
}

function porFechaDesc<T extends { fecha_utc: string }>(a: T, b: T) {
  return a.fecha_utc < b.fecha_utc ? 1 : a.fecha_utc > b.fecha_utc ? -1 : 0;
}

export interface OpcionesDemo {
  /** Reloj inyectable (tests). */
  ahora?: () => Date;
}

export class DemoDataSource implements DataSource {
  readonly isDemo = true;
  readonly nombre = "Datos de demostración";
  private reloj: () => Date;

  constructor(op: OpcionesDemo = {}) {
    this.reloj = op.ahora ?? (() => new Date());
  }

  ahora(): Date {
    return this.reloj();
  }

  private u(): Universo {
    return universoPara(fechaMadrid(this.ahora()));
  }

  // ---------- estado visible --------------------------------------------------

  private visible(pg: PartidoGenerado): Partido {
    const p = pg.partido;
    const ahora = this.ahora().getTime();
    const t = Date.parse(p.fecha_utc);
    if (ahora >= t + DURACION_MIN * 60_000) return p;
    const u = this.u();
    if (ahora >= t) {
      return {
        ...p,
        estado: "en_juego",
        goles_local: null,
        goles_visitante: null,
        goles_local_1p: null,
        goles_visitante_1p: null,
        penaltis_local: null,
        penaltis_visitante: null,
        tipo_once: "oficial",
        stats_completas: false,
      };
    }
    const diaPartido = fechaMadrid(p.fecha_utc);
    const tipo = t - ahora <= 60 * 60_000 ? "oficial" : diaPartido <= sumarDias(u.base.hoy, 1) ? "previsto" : "ninguno";
    return {
      ...p,
      estado: "programado",
      goles_local: null,
      goles_visitante: null,
      goles_local_1p: null,
      goles_visitante_1p: null,
      penaltis_local: null,
      penaltis_visitante: null,
      tipo_once: tipo,
      stats_completas: false,
    };
  }

  private completo(pg: PartidoGenerado): boolean {
    return this.ahora().getTime() >= Date.parse(pg.partido.fecha_utc) + DURACION_MIN * 60_000;
  }

  private detalle(pg: PartidoGenerado): PartidoDetalle {
    const u = this.u();
    const p = this.visible(pg);
    return {
      ...p,
      liga: u.ligaPorId.get(p.liga_id) as Liga,
      local: u.equipoPorId.get(p.local_id) as Equipo,
      visitante: u.equipoPorId.get(p.visitante_id) as Equipo,
      arbitro: p.arbitro_id !== null ? (u.arbitroPorId.get(p.arbitro_id) ?? null) : null,
    };
  }

  private statsJugadorVisibles(filas: readonly StatsJugadorPartido[] | undefined): StatsJugadorPartido[] {
    if (!filas) return [];
    const u = this.u();
    return filas.filter((f) => {
      const pg = u.partido(f.partido_id);
      return pg ? this.completo(pg) : false;
    });
  }

  private statsEquipoVisibles(filas: readonly StatsEquipoPartido[] | undefined): StatsEquipoPartido[] {
    if (!filas) return [];
    const u = this.u();
    return filas.filter((f) => {
      const pg = u.partido(f.partido_id);
      return pg ? this.completo(pg) : false;
    });
  }

  private todosPartidos(temporadas: string[], ligaIds?: number[]): PartidoGenerado[] {
    const u = this.u();
    const res: PartidoGenerado[] = [];
    for (const liga of u.base.ligas) {
      if (ligaIds && !ligaIds.includes(liga.id)) continue;
      for (const t of temporadas) {
        const idx = u.temporada(liga.id, t);
        if (idx) res.push(...idx.gen.partidos);
      }
    }
    return res;
  }

  private ligaDeEquipo(equipoId: number): number | null {
    return this.u().equipoPorId.get(equipoId)?.liga_id ?? null;
  }

  // ---------- catálogo -------------------------------------------------------

  async getLigas(): Promise<Liga[]> {
    return [...LIGAS_DEMO].sort((a, b) => a.orden - b.orden);
  }

  async getLiga(id: number): Promise<Liga | null> {
    return this.u().ligaPorId.get(id) ?? null;
  }

  async getTemporadaActual(_ligaId?: number): Promise<string> {
    void _ligaId;
    return this.u().base.temporadaActual;
  }

  async getEquipo(id: number): Promise<EquipoDetalle | null> {
    const u = this.u();
    const e = u.equipoPorId.get(id);
    if (!e) return null;
    return { ...e, liga: e.liga_id !== null ? (u.ligaPorId.get(e.liga_id) ?? null) : null };
  }

  async getEquiposLiga(ligaId: number): Promise<Equipo[]> {
    return [...(this.u().base.equiposLiga.get(ligaId) ?? [])].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }

  async getJugador(id: number): Promise<JugadorDetalle | null> {
    const u = this.u();
    const j = u.jugadorPorId.get(id);
    if (!j) return null;
    const equipo = j.equipo_id !== null ? (u.equipoPorId.get(j.equipo_id) ?? null) : null;
    const liga = equipo?.liga_id ? (u.ligaPorId.get(equipo.liga_id) ?? null) : null;
    return { ...j, equipo, liga };
  }

  async getJugadoresEquipos(equipoIds: number[]): Promise<Jugador[]> {
    const u = this.u();
    return equipoIds.flatMap((id) => (u.base.plantillas.get(id) ?? []).map((p) => p.jugador));
  }

  async getArbitro(id: number): Promise<Arbitro | null> {
    return this.u().arbitroPorId.get(id) ?? null;
  }

  // ---------- partidos -------------------------------------------------------

  async getPartidos(f: FiltroPartidos): Promise<PartidoDetalle[]> {
    const u = this.u();
    const temporadas = [u.base.temporadaActual];
    // la temporada anterior sólo si el rango cae antes del 1 de julio del año de inicio actual
    if (f.desde < `${u.base.temporadaActual.slice(0, 4)}-07-01`) temporadas.push(u.base.temporadaAnterior);
    const orden = new Map(u.base.ligas.map((l) => [l.id, l.orden]));
    return this.todosPartidos(temporadas, f.ligaIds)
      .filter((pg) => pg.partido.fecha_utc >= f.desde && pg.partido.fecha_utc < f.hasta)
      .sort(
        (a, b) =>
          (orden.get(a.partido.liga_id) ?? 0) - (orden.get(b.partido.liga_id) ?? 0) ||
          a.partido.fecha_utc.localeCompare(b.partido.fecha_utc) ||
          a.partido.id - b.partido.id,
      )
      .map((pg) => this.detalle(pg));
  }

  async getPartido(id: number): Promise<PartidoDetalle | null> {
    const pg = this.u().partido(id);
    return pg ? this.detalle(pg) : null;
  }

  async getPartidosEquipo(equipoId: number, op: OpcionesPartidosEquipo = {}): Promise<PartidoDetalle[]> {
    const ligaId = this.ligaDeEquipo(equipoId);
    if (ligaId === null) return [];
    const u = this.u();
    const temporadas = op.temporada ? [op.temporada] : u.temporadasDisponibles();
    let lista = this.todosPartidos(temporadas, [ligaId]).filter(
      (pg) =>
        (pg.partido.local_id === equipoId || pg.partido.visitante_id === equipoId) &&
        (!op.desde || pg.partido.fecha_utc >= op.desde) &&
        (!op.hasta || pg.partido.fecha_utc < op.hasta) &&
        (!op.soloCompletos || this.completo(pg)),
    );
    lista = lista.sort((a, b) =>
      op.orden === "asc"
        ? a.partido.fecha_utc.localeCompare(b.partido.fecha_utc)
        : b.partido.fecha_utc.localeCompare(a.partido.fecha_utc),
    );
    if (op.limite) lista = lista.slice(0, op.limite);
    return lista.map((pg) => this.detalle(pg));
  }

  async getProximoPartidoEquipo(equipoId: number): Promise<PartidoDetalle | null> {
    const ahora = this.ahora().toISOString();
    const [p] = await this.getPartidosEquipo(equipoId, {
      temporada: this.u().base.temporadaActual,
      desde: ahora,
      orden: "asc",
      limite: 1,
    });
    return p ?? null;
  }

  async getProximoPartidoJugador(jugadorId: number): Promise<ProximoPartidoJugador | null> {
    const j = this.u().jugadorPorId.get(jugadorId);
    if (!j?.equipo_id) return null;
    const partido = await this.getProximoPartidoEquipo(j.equipo_id);
    if (!partido) return null;
    const [once] = await this.getOncesJugador(jugadorId, [partido.id]);
    return { partido, once: once ?? null };
  }

  async getOnces(partidoId: number): Promise<OnceDetalle[]> {
    const u = this.u();
    const pg = u.partido(partidoId);
    if (!pg) return [];
    const p = this.visible(pg);
    if (p.tipo_once === "ninguno") return [];
    const tipo = p.tipo_once;
    const t = Date.parse(p.fecha_utc);
    const actualizado = new Date(tipo === "oficial" ? t - 60 * 60_000 : Math.min(t - 20 * 3600_000, Date.parse(u.base.actualizadoEn))).toISOString();
    return (tipo === "oficial" ? pg.convocatoria : pg.previsto).map((c) => ({
      ...c,
      tipo,
      actualizado_en: actualizado,
      jugador: u.jugadorPorId.get(c.jugador_id) as Jugador,
    }));
  }

  async getOncesPartidos(partidoIds: number[]): Promise<OnceDetalle[]> {
    return (await Promise.all([...new Set(partidoIds)].map((id) => this.getOnces(id)))).flat();
  }

  async getOncesJugador(jugadorId: number, partidoIds: number[]): Promise<PartidoOnce[]> {
    const res: PartidoOnce[] = [];
    for (const id of partidoIds) {
      const onces = await this.getOnces(id);
      const o = onces.find((x) => x.jugador_id === jugadorId);
      if (o) {
        const { jugador: _j, ...fila } = o;
        void _j;
        res.push(fila);
      }
    }
    return res;
  }

  // ---------- stats ----------------------------------------------------------

  async getStatsJugador(jugadorId: number, temporadas: string[]): Promise<StatsJugadorPartido[]> {
    const u = this.u();
    const j = u.jugadorPorId.get(jugadorId);
    const ligaId = j?.equipo_id ? this.ligaDeEquipo(j.equipo_id) : null;
    if (ligaId === null) return [];
    const res: StatsJugadorPartido[] = [];
    for (const t of temporadas) {
      res.push(...this.statsJugadorVisibles(u.temporada(ligaId, t)?.porJugador.get(jugadorId)));
    }
    return res.sort(porFechaDesc);
  }

  async getStatsJugadoresEquipos(equipoIds: number[], temporada: string): Promise<StatsJugadorPartido[]> {
    const u = this.u();
    const ids = new Set(equipoIds);
    const ligas = new Set(equipoIds.map((id) => this.ligaDeEquipo(id)).filter((x): x is number => x !== null));
    const res: StatsJugadorPartido[] = [];
    for (const ligaId of ligas) {
      const idx = u.temporada(ligaId, temporada);
      if (!idx) continue;
      for (const pg of idx.gen.partidos) {
        if (!(ids.has(pg.partido.local_id) || ids.has(pg.partido.visitante_id)) || !this.completo(pg)) continue;
        for (const s of pg.statsJugador) if (ids.has(s.equipo_id)) res.push(s);
      }
    }
    return res.sort(porFechaDesc);
  }

  async getStatsJugadoresLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsJugadorPartido[]> {
    const idx = this.u().temporada(ligaId, temporada);
    if (!idx) return [];
    return idx.gen.partidos
      .filter((pg) => this.completo(pg) && (!antes || pg.partido.fecha_utc < antes))
      .flatMap((pg) => pg.statsJugador);
  }

  private cachePrior = new Map<string, PriorPosicionLiga>();
  async getPriorPosicion(ligaId: number, temporada: string, antes?: string): Promise<PriorPosicionLiga> {
    const k = `${this.u().base.hoy}|${ligaId}|${temporada}|${antes ?? ""}`;
    let p = this.cachePrior.get(k);
    if (!p) {
      p = calcularPriorPosicion(await this.getStatsJugadoresLiga(ligaId, temporada, antes));
      this.cachePrior.set(k, p);
    }
    return p;
  }

  async getStatsEquipo(equipoId: number, temporadas: string[]): Promise<StatsEquipoPartido[]> {
    const ligaId = this.ligaDeEquipo(equipoId);
    if (ligaId === null) return [];
    const u = this.u();
    const res: StatsEquipoPartido[] = [];
    for (const t of temporadas) res.push(...this.statsEquipoVisibles(u.temporada(ligaId, t)?.porEquipo.get(equipoId)));
    return res.sort(porFechaDesc);
  }

  async getStatsEquipos(equipoIds: number[], temporada: string): Promise<StatsEquipoPartido[]> {
    const u = this.u();
    const res: StatsEquipoPartido[] = [];
    for (const id of new Set(equipoIds)) {
      const ligaId = this.ligaDeEquipo(id);
      if (ligaId === null) continue;
      res.push(...this.statsEquipoVisibles(u.temporada(ligaId, temporada)?.porEquipo.get(id)));
    }
    return res.sort(porFechaDesc);
  }

  async getStatsEquiposLiga(ligaId: number, temporada: string, antes?: string): Promise<StatsEquipoPartido[]> {
    return this.filasLiga(ligaId, temporada).filter((f) => !antes || f.fecha_utc < antes);
  }

  async getStatsPartido(partidoId: number) {
    const pg = this.u().partido(partidoId);
    if (!pg || !this.completo(pg)) return { equipos: [], jugadores: [] };
    return { equipos: [...pg.statsEquipo], jugadores: [...pg.statsJugador] };
  }

  // ---------- vistas ---------------------------------------------------------

  private filasLiga(ligaId: number, temporada: string): StatsEquipoPartido[] {
    const idx = this.u().temporada(ligaId, temporada);
    if (!idx) return [];
    return idx.gen.partidos.filter((pg) => this.completo(pg)).flatMap((pg) => pg.statsEquipo);
  }

  private cacheVistas = new Map<string, { equipos: VEquipoTemporada[]; liga: VLigaMedias[] }>();
  private vistasLiga(ligaId: number, temporada: string) {
    const filas = this.filasLiga(ligaId, temporada);
    const k = `${this.u().base.hoy}|${ligaId}|${temporada}|${filas.length}`;
    let v = this.cacheVistas.get(k);
    if (!v) {
      v = { equipos: calcularEquipoTemporada(filas), liga: calcularLigaMedias(filas, ligaId, temporada) };
      this.cacheVistas.set(k, v);
    }
    return v;
  }

  async getEquipoTemporada(equipoId: number, temporada: string): Promise<VEquipoTemporada[]> {
    const ligaId = this.ligaDeEquipo(equipoId);
    if (ligaId === null) return [];
    return this.vistasLiga(ligaId, temporada).equipos.filter((v) => v.equipo_id === equipoId);
  }

  async getEquiposTemporadaLiga(ligaId: number, temporada: string): Promise<VEquipoTemporada[]> {
    return this.vistasLiga(ligaId, temporada).equipos;
  }

  async getLigaMedias(ligaId: number, temporada: string): Promise<VLigaMedias[]> {
    return this.vistasLiga(ligaId, temporada).liga;
  }

  private partidosArbitro(arbitroId: number, temporadas: string[]): PartidoGenerado[] {
    const ligaId = Math.floor(arbitroId / 100);
    return this.todosPartidos(temporadas, [ligaId]).filter((pg) => pg.partido.arbitro_id === arbitroId);
  }

  async getArbitroTemporada(arbitroId: number, temporada: string): Promise<VArbitroTemporada | null> {
    const pgs = this.partidosArbitro(arbitroId, [temporada]).filter((pg) => this.completo(pg));
    const [v] = calcularArbitroTemporada(
      pgs.map((pg) => pg.partido),
      new Map(pgs.map((pg) => [pg.partido.id, pg.statsEquipo])),
    );
    return v ?? null;
  }

  async getUltimosPartidosArbitro(arbitroId: number, limite = 10, temporada?: string, antes?: string): Promise<PartidoArbitro[]> {
    const u = this.u();
    return this.partidosArbitro(arbitroId, temporada ? [temporada] : u.temporadasDisponibles())
      .filter((pg) => this.completo(pg) && (!antes || pg.partido.fecha_utc < antes))
      .sort((a, b) => b.partido.fecha_utc.localeCompare(a.partido.fecha_utc))
      .slice(0, limite)
      .map((pg) => ({
        partido: this.detalle(pg),
        faltas: pg.statsEquipo.reduce((a, s) => a + (s.faltas_cometidas ?? 0), 0),
        amarillas: pg.statsEquipo.reduce((a, s) => a + (s.amarillas ?? 0), 0),
        rojas: pg.statsEquipo.reduce((a, s) => a + (s.rojas ?? 0), 0),
        penaltis: (pg.partido.penaltis_local ?? 0) + (pg.partido.penaltis_visitante ?? 0),
      }));
  }

  async getMediasArbitrajeLiga(ligaId: number, temporada: string, antes?: string): Promise<MediasArbitrajeLiga | null> {
    const idx = this.u().temporada(ligaId, temporada);
    if (!idx) return null;
    const pgs = idx.gen.partidos.filter((pg) => this.completo(pg) && (!antes || pg.partido.fecha_utc < antes));
    return calcularMediasArbitrajeLiga(
      pgs.map((pg) => pg.partido),
      new Map(pgs.map((pg) => [pg.partido.id, pg.statsEquipo])),
      ligaId,
      temporada,
    );
  }

  async getEstadoSync(): Promise<VEstadoSync[]> {
    const u = this.u();
    return u.base.ligas.map((l) => ({
      liga_id: l.id,
      nombre: l.nombre,
      ejecutado_en: u.base.actualizadoEn,
      estado: "ok",
      tarea: "diaria",
    }));
  }

  // ---------- búsqueda y resolución -----------------------------------------

  async buscar(q: string, limite = LIMITE_BUSQUEDA): Promise<ResultadoBusqueda> {
    const n = normalizarTexto(q);
    if (n.length < 2) return { jugadores: [], equipos: [] };
    const u = this.u();
    const puntua = (texto: string) => (texto.startsWith(n) ? 0 : texto.includes(` ${n}`) ? 1 : 2);
    const jugadores = u.busquedaJugadores
      .filter((x) => x.n.includes(n))
      .sort((a, b) => puntua(a.n) - puntua(b.n) || a.n.localeCompare(b.n))
      .slice(0, limite);
    const equipos = u.busquedaEquipos
      .filter((x) => x.n.includes(n))
      .sort((a, b) => puntua(a.n) - puntua(b.n) || a.n.localeCompare(b.n))
      .slice(0, limite);
    return {
      jugadores: await Promise.all(jugadores.map(async (x) => (await this.getJugador(x.j.id)) as JugadorDetalle)),
      equipos: await Promise.all(equipos.map(async (x) => (await this.getEquipo(x.e.id)) as EquipoDetalle)),
    };
  }

  async getDatosResolucion(partidoIds: number[], jugadorIds: number[]): Promise<DatosResolucion> {
    const u = this.u();
    const jug = new Set(jugadorIds);
    const res: DatosResolucion = { partidos: [], statsJugador: [], statsEquipo: [] };
    for (const id of partidoIds) {
      const pg = u.partido(id);
      if (!pg) continue;
      const p = this.visible(pg);
      res.partidos.push({ id: p.id, estado: p.estado, stats_completas: p.stats_completas, local_id: p.local_id, visitante_id: p.visitante_id });
      if (!p.stats_completas) continue;
      res.statsEquipo.push(...pg.statsEquipo);
      res.statsJugador.push(...pg.statsJugador.filter((s) => jug.has(s.jugador_id)));
    }
    return res;
  }
}
