/**
 * Lógica pura de la ficha de partido (PLAN §6.4):
 *  - Comparativa «Local en casa» vs «Visitante fuera» (filas de v_equipo_temporada) con la
 *    media de la liga para esa misma condición como referencia.
 *  - Tendencia de xG/xGA de los últimos 10 partidos de cada equipo.
 *  - Onces del partido: oficial › previsto › último once usado › plantilla.
 *  - Filas compactas de jugador (para enviar al cliente sin inflar la carga) y la fila de la
 *    tabla «Jugadores del partido» (hit rate U10, P90, media y probabilidad del modelo).
 */
import { estimarJugador, type EstadoOnce, type PriorPosicionLiga } from "./engine/modelo";
import { probabilidadPush } from "./engine/valor";
import { hitRate, p90, promedio, type HitRate } from "./engine/ventanas";
import { valorMercadoJugador, type MercadoJugador } from "./mercados";
import type {
  Jugador,
  Lado,
  MetricaEquipoTemporada,
  MetricaLigaMedias,
  PartidoOnce,
  Posicion,
  StatsEquipoPartido,
  StatsJugadorPartido,
  VEquipoTemporada,
  VLigaMedias,
} from "./types";

// ---------- Comparativa local en casa vs visitante fuera ---------------------------

export interface MetricaComparativa {
  clave: string;
  etiqueta: string;
  local: number | null;
  visitante: number | null;
  /** Media de la liga para equipos locales (referencia del lado local). */
  ligaLocal: number | null;
  /** Media de la liga para equipos visitantes (referencia del lado visitante). */
  ligaVisitante: number | null;
  decimales: number;
  /** Formato de porcentaje (valores en [0,1]). */
  pct?: boolean;
}

export interface GrupoComparativa {
  titulo: string;
  metricas: MetricaComparativa[];
}

type Extractor = (v: VEquipoTemporada) => number | null;

interface DefMetrica {
  clave: string;
  etiqueta: string;
  valor: Extractor;
  /** Media de la liga de la misma magnitud; `opuesta` = condición contraria (lo concedido por un local lo marca un visitante). */
  liga?: { valor: (m: VLigaMedias) => number | null; opuesta: boolean };
  decimales?: number;
  pct?: boolean;
}

const col =
  (k: MetricaEquipoTemporada): Extractor =>
  (v) =>
    v[k];
const colLiga =
  (k: MetricaLigaMedias) =>
  (m: VLigaMedias): number | null =>
    m[k];
const resta = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);

const GRUPOS: { titulo: string; metricas: DefMetrica[] }[] = [
  {
    titulo: "Goles",
    metricas: [
      { clave: "goles", etiqueta: "Goles a favor", valor: col("goles"), liga: { valor: colLiga("goles"), opuesta: false } },
      {
        clave: "goles_encajados",
        etiqueta: "Goles en contra",
        valor: col("goles_encajados"),
        liga: { valor: colLiga("goles"), opuesta: true },
      },
      { clave: "btts_rate", etiqueta: "Ambos marcan", valor: col("btts_rate"), pct: true, decimales: 0 },
    ],
  },
  {
    titulo: "xG",
    metricas: [
      { clave: "xg", etiqueta: "xG a favor", valor: col("xg"), liga: { valor: colLiga("xg"), opuesta: false }, decimales: 2 },
      { clave: "xga", etiqueta: "xG en contra (xGA)", valor: col("xga"), liga: { valor: colLiga("xg"), opuesta: true }, decimales: 2 },
    ],
  },
  {
    titulo: "Tiros",
    metricas: [
      { clave: "remates", etiqueta: "Tiros hechos", valor: col("remates"), liga: { valor: colLiga("remates"), opuesta: false } },
      {
        clave: "remates_concedidos",
        etiqueta: "Tiros concedidos",
        valor: col("remates_concedidos"),
        liga: { valor: colLiga("remates"), opuesta: true },
      },
      {
        clave: "remates_puerta",
        etiqueta: "A puerta hechos",
        valor: col("remates_puerta"),
        liga: { valor: colLiga("remates_puerta"), opuesta: false },
      },
      {
        clave: "remates_puerta_concedidos",
        etiqueta: "A puerta concedidos",
        valor: col("remates_puerta_concedidos"),
        liga: { valor: colLiga("remates_puerta"), opuesta: true },
      },
    ],
  },
  {
    titulo: "Córners",
    metricas: [
      { clave: "corners", etiqueta: "Córners a favor", valor: col("corners"), liga: { valor: colLiga("corners"), opuesta: false } },
      {
        clave: "corners_concedidos",
        etiqueta: "Córners en contra",
        valor: col("corners_concedidos"),
        liga: { valor: colLiga("corners"), opuesta: true },
      },
    ],
  },
  {
    titulo: "Faltas y tarjetas",
    metricas: [
      {
        clave: "faltas_cometidas",
        etiqueta: "Faltas cometidas",
        valor: col("faltas_cometidas"),
        liga: { valor: colLiga("faltas_cometidas"), opuesta: false },
      },
      {
        clave: "faltas_recibidas",
        etiqueta: "Faltas recibidas",
        valor: col("faltas_recibidas"),
        liga: { valor: colLiga("faltas_recibidas"), opuesta: false },
      },
      {
        clave: "tarjetas",
        etiqueta: "Tarjetas propias",
        valor: col("tarjetas"),
        liga: { valor: colLiga("tarjetas"), opuesta: false },
        decimales: 2,
      },
      {
        clave: "tarjetas_rival",
        etiqueta: "Tarjetas que provoca",
        valor: col("tarjetas_rival"),
        liga: { valor: colLiga("tarjetas"), opuesta: true },
        decimales: 2,
      },
    ],
  },
  {
    titulo: "Por partes",
    metricas: [
      {
        clave: "goles_1p",
        etiqueta: "Goles a favor 1ª parte",
        valor: col("goles_1p"),
        liga: { valor: colLiga("goles_1p"), opuesta: false },
        decimales: 2,
      },
      {
        clave: "goles_2p",
        etiqueta: "Goles a favor 2ª parte",
        valor: col("goles_2p"),
        liga: { valor: (m) => resta(m.goles, m.goles_1p), opuesta: false },
        decimales: 2,
      },
      {
        clave: "goles_encajados_1p",
        etiqueta: "Goles en contra 1ª parte",
        valor: col("goles_encajados_1p"),
        liga: { valor: colLiga("goles_1p"), opuesta: true },
        decimales: 2,
      },
      {
        clave: "goles_encajados_2p",
        etiqueta: "Goles en contra 2ª parte",
        valor: col("goles_encajados_2p"),
        liga: { valor: (m) => resta(m.goles, m.goles_1p), opuesta: true },
        decimales: 2,
      },
    ],
  },
];

/**
 * Comparativa de la temporada: fila 'local' del equipo local y fila 'visitante' del visitante
 * (misma liga y temporada). Las medias de liga usan la condición que corresponde a cada lado.
 */
export function comparativaEquipos(
  local: VEquipoTemporada | null | undefined,
  visitante: VEquipoTemporada | null | undefined,
  ligaMedias: readonly VLigaMedias[],
): GrupoComparativa[] {
  const ligaL = ligaMedias.find((m) => m.condicion === "local") ?? null;
  const ligaV = ligaMedias.find((m) => m.condicion === "visitante") ?? null;
  const val = (v: VEquipoTemporada | null | undefined, f: Extractor) => (v && v.partidos > 0 ? f(v) : null);
  return GRUPOS.map((g) => ({
    titulo: g.titulo,
    metricas: g.metricas.map((d) => {
      // lado local: misma condición = liga 'local'; opuesta = liga 'visitante' (y viceversa)
      const refLocal = d.liga ? (d.liga.opuesta ? ligaV : ligaL) : null;
      const refVisit = d.liga ? (d.liga.opuesta ? ligaL : ligaV) : null;
      return {
        clave: d.clave,
        etiqueta: d.etiqueta,
        local: val(local, d.valor),
        visitante: val(visitante, d.valor),
        ligaLocal: refLocal && d.liga ? d.liga.valor(refLocal) : null,
        ligaVisitante: refVisit && d.liga ? d.liga.valor(refVisit) : null,
        decimales: d.decimales ?? 1,
        pct: d.pct,
      };
    }),
  }));
}

/** Escala común de una fila de barras enfrentadas (incluye las medias de liga). */
export function maximoFila(m: Pick<MetricaComparativa, "local" | "visitante" | "ligaLocal" | "ligaVisitante" | "pct">): number {
  if (m.pct) return 1;
  const xs = [m.local, m.visitante, m.ligaLocal, m.ligaVisitante].filter((x): x is number => typeof x === "number" && Number.isFinite(x));
  const max = xs.length ? Math.max(...xs) : 0;
  return max > 0 ? max * 1.1 : 1;
}

// ---------- Estadísticas del propio partido (finalizado) ----------------------------

export interface MetricaPartido {
  etiqueta: string;
  local: number | null;
  visitante: number | null;
  decimales: number;
  sufijo?: string;
}

export function metricasDelPartido(local: StatsEquipoPartido | undefined, visitante: StatsEquipoPartido | undefined): MetricaPartido[] {
  if (!local || !visitante) return [];
  const t = (s: StatsEquipoPartido) => (s.amarillas ?? 0) + (s.rojas ?? 0);
  return [
    { etiqueta: "xG", local: local.xg, visitante: visitante.xg, decimales: 2 },
    { etiqueta: "Tiros", local: local.remates, visitante: visitante.remates, decimales: 0 },
    { etiqueta: "A puerta", local: local.remates_puerta, visitante: visitante.remates_puerta, decimales: 0 },
    { etiqueta: "Córners", local: local.corners, visitante: visitante.corners, decimales: 0 },
    { etiqueta: "Faltas", local: local.faltas_cometidas, visitante: visitante.faltas_cometidas, decimales: 0 },
    { etiqueta: "Tarjetas", local: t(local), visitante: t(visitante), decimales: 0 },
    { etiqueta: "Posesión", local: local.posesion, visitante: visitante.posesion, decimales: 0, sufijo: " %" },
  ];
}

// ---------- Tendencia de xG ----------------------------------------------------------

export interface PuntoXG {
  partido_id: number;
  fecha_utc: string;
  rival_id: number;
  es_local: boolean;
  xg: number | null;
  xga: number | null;
  goles: number | null;
  goles_encajados: number | null;
}

/** Últimos `n` partidos de la temporada (orden cronológico: más antiguo → más reciente). */
export function tendenciaXG(filas: readonly StatsEquipoPartido[], temporada: string, n = 10): PuntoXG[] {
  return filas
    .filter((f) => f.temporada === temporada)
    .sort((a, b) => b.fecha_utc.localeCompare(a.fecha_utc))
    .slice(0, n)
    .reverse()
    .map((f) => ({
      partido_id: f.partido_id,
      fecha_utc: f.fecha_utc,
      rival_id: f.rival_id,
      es_local: f.es_local,
      xg: f.xg,
      xga: f.xga,
      goles: f.goles,
      goles_encajados: f.goles_encajados,
    }));
}

export function mediaXG(puntos: readonly PuntoXG[]): { xg: number | null; xga: number | null } {
  return { xg: promedio(puntos.map((p) => p.xg)), xga: promedio(puntos.map((p) => p.xga)) };
}

// ---------- Onces del partido ----------------------------------------------------------

/** De dónde sale el once mostrado: oficial › previsto › último once usado › plantilla. */
export type OrigenOnce = "oficial" | "previsto" | "ultimo" | "plantilla";

export interface JugadorDelPartido {
  jugador: Pick<Jugador, "id" | "nombre" | "posicion" | "dorsal" | "foto_url">;
  equipo_id: number;
  es_local: boolean;
  origen: OrigenOnce;
  /** null en «plantilla» (sin información de titularidad). */
  es_titular: boolean | null;
  prob_titular: number | null;
}

export interface EntradaOnces {
  localId: number;
  visitanteId: number;
  /** Filas de partido_onces (previsto u oficial) con su jugador. */
  onces: readonly (Pick<PartidoOnce, "equipo_id" | "jugador_id" | "es_titular" | "tipo" | "prob_titular"> & {
    jugador: Pick<Jugador, "id" | "nombre" | "posicion" | "dorsal" | "foto_url">;
  })[];
  /** Filas del último partido jugado por cada equipo (stats_jugador_partido). */
  ultimoPartido: Record<number, readonly Pick<StatsJugadorPartido, "jugador_id" | "es_titular" | "minutos" | "posicion">[]>;
  /** Plantilla activa de ambos equipos. */
  plantillas: readonly Pick<Jugador, "id" | "nombre" | "posicion" | "dorsal" | "foto_url" | "equipo_id" | "activo">[];
}

const ORDEN_POS: Record<Posicion, number> = { POR: 0, DEF: 1, MED: 2, DEL: 3 };

/** Construye la lista de jugadores de ambos equipos con su estado en el once. */
export function construirOnces(e: EntradaOnces): { jugadores: JugadorDelPartido[]; origen: Record<number, OrigenOnce> } {
  const porId = new Map(e.plantillas.map((j) => [j.id, j]));
  const res: JugadorDelPartido[] = [];
  const origen: Record<number, OrigenOnce> = {};
  for (const [equipoId, esLocal] of [
    [e.localId, true],
    [e.visitanteId, false],
  ] as const) {
    const onces = e.onces.filter((o) => o.equipo_id === equipoId);
    let lista: JugadorDelPartido[];
    if (onces.length) {
      const o: OrigenOnce = onces.some((x) => x.tipo === "oficial") ? "oficial" : "previsto";
      lista = onces.map((x) => ({
        jugador: x.jugador,
        equipo_id: equipoId,
        es_local: esLocal,
        origen: o,
        es_titular: x.es_titular,
        prob_titular: x.prob_titular,
      }));
      origen[equipoId] = o;
    } else if (e.ultimoPartido[equipoId]?.length) {
      lista = e.ultimoPartido[equipoId]
        .filter((f) => f.es_titular || f.minutos > 0)
        .map((f) => {
          const j = porId.get(f.jugador_id);
          return j
            ? {
                jugador: { id: j.id, nombre: j.nombre, posicion: j.posicion ?? f.posicion, dorsal: j.dorsal, foto_url: j.foto_url },
                equipo_id: equipoId,
                es_local: esLocal,
                origen: "ultimo" as const,
                es_titular: f.es_titular,
                prob_titular: null,
              }
            : null;
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
      origen[equipoId] = "ultimo";
    } else {
      lista = e.plantillas
        .filter((j) => j.equipo_id === equipoId && j.activo)
        .map((j) => ({
          jugador: { id: j.id, nombre: j.nombre, posicion: j.posicion, dorsal: j.dorsal, foto_url: j.foto_url },
          equipo_id: equipoId,
          es_local: esLocal,
          origen: "plantilla" as const,
          es_titular: null,
          prob_titular: null,
        }));
      origen[equipoId] = "plantilla";
    }
    lista.sort(
      (a, b) =>
        Number(b.es_titular ?? false) - Number(a.es_titular ?? false) ||
        (a.jugador.posicion ? ORDEN_POS[a.jugador.posicion] : 9) - (b.jugador.posicion ? ORDEN_POS[b.jugador.posicion] : 9) ||
        a.jugador.nombre.localeCompare(b.jugador.nombre, "es"),
    );
    res.push(...lista);
  }
  return { jugadores: res, origen };
}

export function etiquetaEstadoOnce(j: Pick<JugadorDelPartido, "origen" | "es_titular">): string {
  switch (j.origen) {
    case "oficial":
      return j.es_titular ? "Oficial titular" : "Suplente (oficial)";
    case "previsto":
      return j.es_titular ? "Previsto titular" : "Suplente (previsto)";
    case "ultimo":
      return j.es_titular ? "Titular últ. partido" : "Suplente últ. partido";
    default:
      return "Plantilla";
  }
}

/** Estado del once para el modelo: sólo el oficial fija titular/suplente. */
export function estadoOnceModelo(j: Pick<JugadorDelPartido, "origen" | "es_titular" | "prob_titular">): {
  estado: EstadoOnce;
  prob_titular?: number | null;
} {
  if (j.origen === "oficial") return { estado: j.es_titular ? "titular" : "suplente" };
  if (j.origen === "previsto") return { estado: "desconocido", prob_titular: j.prob_titular ?? (j.es_titular ? 0.85 : 0.15) };
  return { estado: "desconocido" };
}

// ---------- Filas compactas ------------------------------------------------------------

/**
 * Fila compacta de jugador: [partido_id, fecha_utc, rival_id, es_local, es_titular, minutos,
 * remates, remates_puerta, faltas_cometidas, faltas_recibidas, entradas, amarillas, rojas,
 * goles, asistencias]. Booleanos como 0/1.
 */
export type FilaCompacta = [
  number,
  string,
  number,
  0 | 1,
  0 | 1,
  number,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
  number | null,
];

export function comprimirFila(f: StatsJugadorPartido): FilaCompacta {
  return [
    f.partido_id,
    f.fecha_utc,
    f.rival_id,
    f.es_local ? 1 : 0,
    f.es_titular ? 1 : 0,
    f.minutos,
    f.remates,
    f.remates_puerta,
    f.faltas_cometidas,
    f.faltas_recibidas,
    f.entradas,
    f.amarillas,
    f.rojas,
    f.goles,
    f.asistencias,
  ];
}

export function expandirFila(
  c: FilaCompacta,
  base: Pick<StatsJugadorPartido, "jugador_id" | "equipo_id" | "liga_id" | "temporada" | "posicion">,
): StatsJugadorPartido {
  return {
    ...base,
    partido_id: c[0],
    fecha_utc: c[1],
    rival_id: c[2],
    es_local: c[3] === 1,
    es_titular: c[4] === 1,
    minutos: c[5],
    remates: c[6],
    remates_puerta: c[7],
    faltas_cometidas: c[8],
    faltas_recibidas: c[9],
    entradas: c[10],
    amarillas: c[11],
    rojas: c[12],
    goles: c[13],
    asistencias: c[14],
    xg: null,
    xgot: null,
  };
}

// ---------- Tabla «Jugadores del partido» ------------------------------------------------

export interface FilaTablaJugador {
  jugador_id: number;
  /** Partidos de liga esta temporada (con minutos). */
  partidos: number;
  hitU10: HitRate;
  /** Media U10. */
  media: number | null;
  /** P90 de la temporada. */
  p90: number | null;
  /** Probabilidad del modelo del lado pedido. */
  p: number | null;
  /** Probabilidad de push (línea entera); 0 con líneas x,5. */
  p_push: number;
  /**
   * Si el prior del modelo incluye la temporada anterior (< 270 min esta temporada), su
   * muestra; null si no. Debe mostrarse junto a p (PLAN §0 regla 2, §5.1).
   */
  anterior: MuestraAnterior | null;
}

/** Muestra de la temporada anterior usada en el prior del modelo. */
export interface MuestraAnterior {
  partidos: number;
  minutos: number | null;
}

/** Extrae la muestra de temporada anterior de una estimación (null si no se usó). */
export function muestraAnterior(m: {
  usa_temporada_anterior: boolean;
  partidos_temporada_anterior: number;
  minutos_temporada_anterior: number | null;
}): MuestraAnterior | null {
  return m.usa_temporada_anterior ? { partidos: m.partidos_temporada_anterior, minutos: m.minutos_temporada_anterior } : null;
}

export interface EntradaFilaTabla {
  jugador: Pick<JugadorDelPartido, "jugador" | "origen" | "es_titular" | "prob_titular" | "es_local">;
  mercado: MercadoJugador;
  linea: number;
  lado: Lado;
  temporada: string;
  /** Filas de liga de la temporada actual (minutos > 0 o no; se filtran aquí). */
  filas: readonly StatsJugadorPartido[];
  filasAnterior: readonly StatsJugadorPartido[];
  prior: PriorPosicionLiga | null;
  rivalTemporada: VEquipoTemporada | null;
  ligaTotal: VLigaMedias | null;
  /** Instante límite: sólo cuentan partidos anteriores (ficha de un partido ya jugado). */
  antesDe?: string | null;
  /**
   * Solo partidos como titular (PLAN §1.3) para hit rate, media y P90: los cameos desde el
   * banquillo no cuentan ni en el numerador ni en el denominador. El modelo usa siempre
   * todas las apariciones (ya separa los escenarios titular/suplente).
   */
  soloTitular?: boolean;
}

export function filaTablaJugador(e: EntradaFilaTabla): FilaTablaJugador {
  const temporada = e.filas
    .filter((f) => f.temporada === e.temporada && f.minutos > 0 && (!e.antesDe || f.fecha_utc < e.antesDe))
    .sort((a, b) => b.fecha_utc.localeCompare(a.fecha_utc));
  const vista = e.soloTitular ? temporada.filter((f) => f.es_titular) : temporada;
  const u10 = vista.slice(0, 10);
  const valores = u10.map((f) => valorMercadoJugador(f, e.mercado));
  let p: number | null = null;
  let pPush = 0;
  let anterior: MuestraAnterior | null = null;
  if (temporada.length || e.filasAnterior.length) {
    try {
      const pos = e.jugador.jugador.posicion;
      const est = estimarJugador({
        mercado: e.mercado,
        linea: e.linea,
        lado: e.lado,
        posicion: pos,
        temporada: e.temporada,
        filas: temporada,
        filasAnterior: e.filasAnterior,
        priorPosicion90: pos && e.prior ? e.prior[pos][e.mercado] : null,
        esLocal: e.jugador.es_local,
        rivalTemporada: e.rivalTemporada,
        ligaMedias: e.ligaTotal,
        once: estadoOnceModelo(e.jugador),
      });
      p = est.p;
      pPush = probabilidadPush(e.linea, est.p_mas, est.p_menos);
      anterior = muestraAnterior(est.muestra);
    } catch {
      p = null;
    }
  }
  return {
    jugador_id: e.jugador.jugador.id,
    partidos: vista.length,
    hitU10: hitRate(valores, e.linea, e.lado),
    media: promedio(valores),
    p90: p90(vista, e.mercado),
    p,
    p_push: pPush,
    anterior,
  };
}

export type ColumnaOrden = "jugador" | "equipo" | "posicion" | "estado" | "hit" | "p90" | "media" | "p" | "cuota";
