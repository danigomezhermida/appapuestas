/**
 * Motor de probabilidad orientativa (PLAN §5.1). Funciones puras.
 *
 * JUGADOR
 *  1. Tasa por 90 de la temporada (λs) y de la forma reciente (últimas 5 apariciones, λr).
 *     Mezcla: λm = w·λs + (1−w)·λr con w = n/(n+k), k ≈ 8 (n = partidos de la temporada).
 *  2. Encogimiento bayesiano hacia el prior posición+liga (fuerza ≈ 450 min):
 *     λ = (λm·M + λprior·M0)/(M + M0).
 *     Si M < 270 min, la temporada anterior entra en el prior (aviso explícito).
 *  3. Factor local/visitante del propio jugador encogido hacia 1 (prior ≈ 900 min).
 *  4. Factor rival = media concedida por el rival / media de la liga (prior 5 partidos), en [0,7; 1,4].
 *  5. Minutos esperados según el once (titular / suplente / desconocido = mezcla).
 *  6. μ = λ·min/90·f_lv·f_rival. Conteo Poisson (φ ≤ 1,15) o Binomial Negativa (r = μ/(φ−1), φ ≤ 3).
 *
 * EQUIPO: media por partido de la temporada mezclada con U5, encogida hacia la media de la liga
 * (prior 5 partidos), factor local/visitante (reparto del equipo frente al de la liga) y factor rival.
 * PARTIDO: μ total = μ local + μ visitante; BTTS = P(local ≥ 1)·P(visitante ≥ 1).
 *
 * Toda salida es una "estimación estadística del modelo", nunca una garantía.
 */
import {
  CONCESION_EQUIPO,
  CONCESION_JUGADOR,
  MEDIA_EQUIPO_DE_MERCADO,
  MEDIA_LIGA_DE_CONCESION,
  PARTIDO_A_EQUIPO,
  valorMercadoEquipo,
  valorMercadoJugador,
  type MercadoEquipo,
  type MercadoJugador,
  type MercadoPartido,
} from "../mercados";
import type {
  Lado,
  Posicion,
  StatsEquipoPartido,
  StatsJugadorPartido,
  VEquipoTemporada,
  VLigaMedias,
} from "../types";
import {
  clamp01,
  elegirDistribucion,
  estimarDispersion,
  probMas,
  probMenos,
  type Distribucion,
  type TipoDistribucion,
} from "./distribuciones";

export const PARAMS_MODELO = {
  /** k de la mezcla temporada/forma: w = n/(n+k). */
  kForma: 8,
  /** Apariciones que definen la "forma reciente". */
  nForma: 5,
  /** Fuerza del prior posición+liga en minutos. */
  priorMinJugador: 450,
  /** Fuerza del prior del factor local/visitante (jugador) en minutos. */
  priorMinLocalVisitante: 900,
  /** Fuerza del prior del factor rival en partidos. */
  priorPartidosRival: 5,
  /** Límites del factor rival. */
  rivalMin: 0.7,
  rivalMax: 1.4,
  /** Fuerza del prior de equipo (media de la liga) en partidos. */
  priorPartidosEquipo: 5,
  /** Fuerza del prior del factor local/visitante (equipo) en partidos. */
  priorPartidosLocalVisitante: 5,
  /** Por debajo de estos minutos se usa la temporada anterior como parte del prior. */
  minutosUmbralTemporadaAnterior: 270,
  /** Peso máximo (min) que aporta la temporada anterior al prior. */
  minutosMaxTemporadaAnterior: 900,
  /** Tope de minutos esperados. */
  minutosTope: 95,
  /**
   * Minutos mínimos de una aparición para entrar en la estimación de φ: con exposiciones
   * muy bajas el término de Pearson (x−e)²/e explota (un remate en 1′ ⇒ φ al tope).
   */
  minutosMinDispersion: 30,
} as const;

export const ETIQUETA_ESTIMACION = "Estimación estadística del modelo";

/** Tasas por 90 de referencia por posición (fallback si no hay prior de liga). */
export const PRIOR_POSICION_DEFECTO: Record<Posicion, Record<MercadoJugador, number>> = {
  POR: { remates: 0.02, remates_puerta: 0.01, faltas_cometidas: 0.06, faltas_recibidas: 0.25, entradas: 0.15, tarjetas: 0.06, goles: 0.002, asistencias: 0.01, goles_asistencias: 0.012 },
  DEF: { remates: 0.6, remates_puerta: 0.17, faltas_cometidas: 1.05, faltas_recibidas: 0.75, entradas: 1.9, tarjetas: 0.2, goles: 0.045, asistencias: 0.06, goles_asistencias: 0.105 },
  MED: { remates: 1.15, remates_puerta: 0.38, faltas_cometidas: 1.15, faltas_recibidas: 1.3, entradas: 1.7, tarjetas: 0.21, goles: 0.1, asistencias: 0.12, goles_asistencias: 0.22 },
  DEL: { remates: 2.5, remates_puerta: 0.95, faltas_cometidas: 0.9, faltas_recibidas: 1.25, entradas: 0.6, tarjetas: 0.14, goles: 0.38, asistencias: 0.12, goles_asistencias: 0.5 },
};

/** Minutos esperados por defecto si no hay historial. */
const MINUTOS_TITULAR_DEFECTO = 82;
const MINUTOS_SUPLENTE_DEFECTO = 20;

export type EstadoOnce = "titular" | "suplente" | "desconocido";

export interface Muestra {
  partidos: number;
  /** Minutos (jugador) o null (equipo). */
  minutos: number | null;
  temporada: string;
  usa_temporada_anterior: boolean;
  partidos_temporada_anterior: number;
  minutos_temporada_anterior: number | null;
}

export interface DistribucionInfo {
  tipo: TipoDistribucion | "btts";
  phi: number;
  r: number | null;
}

export interface Estimacion<F> {
  /** Probabilidad del lado pedido. */
  p: number;
  p_mas: number;
  p_menos: number;
  linea: number;
  lado: Lado;
  mu: number;
  distribucion: DistribucionInfo;
  muestra: Muestra;
  factores: F;
  avisos: string[];
  etiqueta: typeof ETIQUETA_ESTIMACION;
}

// ---------- utilidades ---------------------------------------------------------

function encoger(valor: number, peso: number, prior: number, pesoPrior: number): number {
  if (peso + pesoPrior <= 0) return prior;
  return (valor * peso + prior * pesoPrior) / (peso + pesoPrior);
}

function clamp(x: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, x));
}

function porFechaDesc<T extends { fecha_utc: string }>(a: T, b: T): number {
  return a.fecha_utc < b.fecha_utc ? 1 : a.fecha_utc > b.fecha_utc ? -1 : 0;
}

function num(x: number | null | undefined): number | null {
  return typeof x === "number" && Number.isFinite(x) ? x : null;
}

export interface FactorRival {
  factor: number;
  bruto: number | null;
  media_rival: number | null;
  media_liga: number | null;
  partidos_rival: number;
}

/**
 * Factor rival: (media concedida por el rival / media de la liga), encogido hacia 1
 * con un prior de 5 partidos y limitado a [0,7; 1,4].
 */
export function factorRival(
  rival: Pick<VEquipoTemporada, "partidos"> & Partial<VEquipoTemporada> | null | undefined,
  metrica: keyof VEquipoTemporada,
  ligaTotal: Partial<VLigaMedias> | null | undefined,
): FactorRival {
  const metricaLiga = MEDIA_LIGA_DE_CONCESION[metrica as keyof typeof MEDIA_LIGA_DE_CONCESION];
  const mediaRival = rival ? num(rival[metrica] as number | null | undefined) : null;
  const mediaLiga = ligaTotal && metricaLiga ? num(ligaTotal[metricaLiga] as number | null | undefined) : null;
  const partidos = rival?.partidos ?? 0;
  if (mediaRival === null || mediaLiga === null || mediaLiga <= 0 || partidos <= 0) {
    return { factor: 1, bruto: null, media_rival: mediaRival, media_liga: mediaLiga, partidos_rival: partidos };
  }
  const bruto = mediaRival / mediaLiga;
  const factor = clamp(
    encoger(bruto, partidos, 1, PARAMS_MODELO.priorPartidosRival),
    PARAMS_MODELO.rivalMin,
    PARAMS_MODELO.rivalMax,
  );
  return { factor, bruto, media_rival: mediaRival, media_liga: mediaLiga, partidos_rival: partidos };
}

// ================================================================================
// JUGADOR
// ================================================================================

export interface EntradaJugador {
  mercado: MercadoJugador;
  linea: number;
  lado?: Lado;
  posicion: Posicion | null;
  /** Temporada actual. */
  temporada: string;
  /** Filas de la temporada actual (ya filtradas por alcance de competición). */
  filas: readonly StatsJugadorPartido[];
  /** Filas de la temporada anterior (para el prior si hay < 270 min). */
  filasAnterior?: readonly StatsJugadorPartido[];
  /** Tasa por 90 de su posición en su liga (null ⇒ PRIOR_POSICION_DEFECTO). */
  priorPosicion90?: number | null;
  /** ¿Juega en casa el próximo partido? null = desconocido (factor 1). */
  esLocal: boolean | null;
  /** Fila 'total' de v_equipo_temporada del rival. */
  rivalTemporada?: VEquipoTemporada | null;
  /** Fila 'total' de v_liga_medias de la liga. */
  ligaMedias?: VLigaMedias | null;
  once: { estado: EstadoOnce; prob_titular?: number | null };
}

export interface FactoresJugador {
  tasa90_temporada: number | null;
  tasa90_reciente: number | null;
  peso_temporada: number;
  tasa90_mezcla: number | null;
  tasa90_prior: number;
  /** Fuerza del prior en minutos. */
  prior_minutos: number;
  tasa90_temporada_anterior: number | null;
  tasa90_final: number;
  f_local_visitante: number;
  f_rival: number;
  rival: FactorRival;
  minutos_esperados: number;
  /** Escenarios de minutos (la mezcla aplica cuando el once es desconocido). */
  minutos_titular: number;
  minutos_suplente: number;
  prob_titular: number;
  estado_once: EstadoOnce;
}

function sumaFilas(filas: readonly StatsJugadorPartido[], mercado: MercadoJugador) {
  let total = 0;
  let minutos = 0;
  let n = 0;
  for (const f of filas) {
    const v = valorMercadoJugador(f, mercado);
    if (v === null || f.minutos <= 0) continue;
    total += v;
    minutos += f.minutos;
    n++;
  }
  return { total, minutos, n, tasa90: minutos > 0 ? (total / minutos) * 90 : null };
}

function media(xs: readonly number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function minutosEsperados(
  filasDesc: readonly StatsJugadorPartido[],
  posicion: Posicion | null,
): { titular: number; suplente: number; cuotaTitular: number | null } {
  const titulares = filasDesc.filter((f) => f.es_titular && f.minutos > 0).slice(0, 5).map((f) => f.minutos);
  const suplentes = filasDesc.filter((f) => !f.es_titular && f.minutos > 0).slice(0, 5).map((f) => f.minutos);
  const apariciones = filasDesc.filter((f) => f.minutos > 0);
  const defectoTit = posicion === "POR" ? 90 : MINUTOS_TITULAR_DEFECTO;
  return {
    titular: Math.min(PARAMS_MODELO.minutosTope, media(titulares) ?? defectoTit),
    suplente: Math.min(PARAMS_MODELO.minutosTope, media(suplentes) ?? MINUTOS_SUPLENTE_DEFECTO),
    cuotaTitular: apariciones.length ? apariciones.filter((f) => f.es_titular).length / apariciones.length : null,
  };
}

export function estimarJugador(e: EntradaJugador): Estimacion<FactoresJugador> {
  const lado = e.lado ?? "mas";
  const avisos: string[] = [];
  const P = PARAMS_MODELO;
  const filas = e.filas.filter((f) => f.temporada === e.temporada && f.minutos > 0).sort(porFechaDesc);
  const anteriores = (e.filasAnterior ?? []).filter((f) => f.minutos > 0).sort(porFechaDesc);

  // 1. temporada + forma
  const temp = sumaFilas(filas, e.mercado);
  const rec = sumaFilas(filas.slice(0, P.nForma), e.mercado);
  const peso = temp.n / (temp.n + P.kForma);
  const mezcla =
    temp.tasa90 === null ? null : rec.tasa90 === null ? temp.tasa90 : peso * temp.tasa90 + (1 - peso) * rec.tasa90;

  // 2. prior posición+liga (+ temporada anterior si hay pocos minutos)
  const pos: Posicion = e.posicion ?? "MED";
  if (!e.posicion) avisos.push("Posición desconocida: se usa el prior de centrocampista.");
  let prior = e.priorPosicion90 ?? PRIOR_POSICION_DEFECTO[pos][e.mercado];
  if (e.priorPosicion90 === null || e.priorPosicion90 === undefined)
    avisos.push("Prior de posición genérico (sin media de la liga disponible).");
  let priorMin: number = P.priorMinJugador;
  let usaAnterior = false;
  const ant = sumaFilas(anteriores, e.mercado);
  if (temp.minutos < P.minutosUmbralTemporadaAnterior) {
    if (ant.minutos > 0 && ant.tasa90 !== null) {
      const pesoAnt = Math.min(ant.minutos, P.minutosMaxTemporadaAnterior);
      prior = encoger(ant.tasa90, pesoAnt, prior, P.priorMinJugador);
      priorMin = P.priorMinJugador + pesoAnt / 2;
      usaAnterior = true;
      avisos.push(
        `Menos de ${P.minutosUmbralTemporadaAnterior} min esta temporada (${temp.minutos} min): el prior incluye la temporada anterior (${ant.n} partidos, ${ant.minutos} min).`,
      );
    } else {
      avisos.push(
        `Muestra muy corta (${temp.minutos} min esta temporada) y sin temporada anterior: la estimación se apoya sobre todo en la media de su posición.`,
      );
    }
  }
  const tasaFinal = mezcla === null ? prior : encoger(mezcla, temp.minutos, prior, priorMin);

  // 3. local / visitante del propio jugador
  let fLV = 1;
  if (e.esLocal !== null && temp.tasa90 !== null && temp.tasa90 > 0) {
    const split = sumaFilas(
      filas.filter((f) => f.es_local === e.esLocal),
      e.mercado,
    );
    if (split.tasa90 !== null) {
      fLV = encoger(split.tasa90 / temp.tasa90, split.minutos, 1, P.priorMinLocalVisitante);
    }
  }

  // 4. rival
  const rival = factorRival(e.rivalTemporada ?? null, CONCESION_JUGADOR[e.mercado], e.ligaMedias ?? null);
  if (!e.rivalTemporada) avisos.push("Sin datos del rival: factor rival neutro (1,00).");

  // 5. minutos esperados
  const base = filas.length ? filas : anteriores;
  const mins = minutosEsperados(base, e.posicion);
  let probTit: number;
  if (e.once.estado === "titular") probTit = 1;
  else if (e.once.estado === "suplente") probTit = 0;
  else {
    probTit = e.once.prob_titular ?? mins.cuotaTitular ?? 0.5;
    avisos.push(
      "Once sin confirmar: mezcla de escenarios titular/suplente según su proporción de titularidades (supone que juega).",
    );
  }
  if (e.once.estado === "suplente") avisos.push("Suplente en el once: minutos esperados reducidos.");

  // 6. distribución
  const fFijos = fLV * rival.factor;
  const muTit = (tasaFinal * mins.titular * fFijos) / 90;
  const muSup = (tasaFinal * mins.suplente * fFijos) / 90;
  const filasDisp = usaAnterior ? [...filas, ...anteriores] : filas;
  const conteos: number[] = [];
  const exposiciones: number[] = [];
  for (const f of filasDisp) {
    const v = valorMercadoJugador(f, e.mercado);
    if (v === null) continue;
    conteos.push(v);
    exposiciones.push(f.minutos / 90);
  }
  const phi = estimarDispersion(conteos, exposiciones, P.minutosMinDispersion / 90);
  const dTit = elegirDistribucion(muTit, phi);
  const dSup = elegirDistribucion(muSup, phi);
  const pMas = clamp01(probTit * probMas(dTit, e.linea) + (1 - probTit) * probMas(dSup, e.linea));
  const pMenos = clamp01(probTit * probMenos(dTit, e.linea) + (1 - probTit) * probMenos(dSup, e.linea));
  const mu = probTit * muTit + (1 - probTit) * muSup;
  const minutosEsp = probTit * mins.titular + (1 - probTit) * mins.suplente;
  const dRef = probTit >= 0.5 ? dTit : dSup;

  if (temp.n > 0 && temp.n < 5) avisos.push(`Muestra corta: ${temp.n} partidos esta temporada.`);

  return {
    p: lado === "mas" ? pMas : pMenos,
    p_mas: pMas,
    p_menos: pMenos,
    linea: e.linea,
    lado,
    mu,
    distribucion: { tipo: dRef.tipo, phi: dRef.phi, r: dRef.r },
    muestra: {
      partidos: temp.n,
      minutos: temp.minutos,
      temporada: e.temporada,
      usa_temporada_anterior: usaAnterior,
      partidos_temporada_anterior: usaAnterior ? ant.n : 0,
      minutos_temporada_anterior: usaAnterior ? ant.minutos : null,
    },
    factores: {
      tasa90_temporada: temp.tasa90,
      tasa90_reciente: rec.tasa90,
      peso_temporada: peso,
      tasa90_mezcla: mezcla,
      tasa90_prior: prior,
      prior_minutos: priorMin,
      tasa90_temporada_anterior: ant.tasa90,
      tasa90_final: tasaFinal,
      f_local_visitante: fLV,
      f_rival: rival.factor,
      rival,
      minutos_esperados: minutosEsp,
      minutos_titular: mins.titular,
      minutos_suplente: mins.suplente,
      prob_titular: probTit,
      estado_once: e.once.estado,
    },
    avisos,
    etiqueta: ETIQUETA_ESTIMACION,
  };
}

// ================================================================================
// EQUIPO
// ================================================================================

export interface EntradaEquipo {
  mercado: MercadoEquipo;
  linea: number;
  lado?: Lado;
  temporada: string;
  /** Filas del equipo (temporada actual; sólo partidos con stats completas). */
  filas: readonly StatsEquipoPartido[];
  esLocal: boolean | null;
  /** Filas de v_liga_medias de la liga y temporada (total/local/visitante). */
  ligaMedias: readonly VLigaMedias[];
  /** Fila 'total' de v_equipo_temporada del rival. */
  rivalTemporada?: VEquipoTemporada | null;
}

export interface FactoresEquipo {
  media_temporada: number | null;
  media_reciente: number | null;
  peso_temporada: number;
  media_mezcla: number | null;
  media_liga: number | null;
  media_final: number;
  f_local_visitante: number;
  /** Reparto local/visitante de la liga (prior del factor). */
  ratio_liga_condicion: number | null;
  f_rival: number;
  rival: FactorRival;
}

function mediaValores(filas: readonly StatsEquipoPartido[], mercado: MercadoEquipo) {
  const vs = filas.map((f) => valorMercadoEquipo(f, mercado)).filter((v): v is number => v !== null);
  return { n: vs.length, media: media(vs), valores: vs };
}

interface MuEquipo {
  mu: number;
  phi: number;
  factores: FactoresEquipo;
  avisos: string[];
  partidos: number;
}

function calcularMuEquipo(e: Omit<EntradaEquipo, "linea" | "lado">): MuEquipo {
  const P = PARAMS_MODELO;
  const avisos: string[] = [];
  const filas = e.filas.filter((f) => f.temporada === e.temporada).sort(porFechaDesc);
  const temp = mediaValores(filas, e.mercado);
  const rec = mediaValores(filas.slice(0, P.nForma), e.mercado);
  const peso = temp.n / (temp.n + P.kForma);
  const mezcla =
    temp.media === null ? null : rec.media === null ? temp.media : peso * temp.media + (1 - peso) * rec.media;

  const col = MEDIA_EQUIPO_DE_MERCADO[e.mercado];
  const ligaTotal = e.ligaMedias.find((l) => l.condicion === "total") ?? null;
  const mediaLiga = ligaTotal ? num(ligaTotal[col]) : null;
  let mediaFinal: number;
  if (mezcla === null) {
    mediaFinal = mediaLiga ?? 0;
    avisos.push("Sin partidos esta temporada: se usa la media de la liga.");
  } else if (mediaLiga === null) {
    mediaFinal = mezcla;
    avisos.push("Sin media de liga disponible: no se aplica encogimiento.");
  } else {
    mediaFinal = encoger(mezcla, temp.n, mediaLiga, P.priorPartidosEquipo);
  }

  // local/visitante: reparto del equipo frente al de la liga
  let fLV = 1;
  let ratioLiga: number | null = null;
  if (e.esLocal !== null) {
    const cond = e.esLocal ? "local" : "visitante";
    const ligaCond = e.ligaMedias.find((l) => l.condicion === cond);
    const mlc = ligaCond ? num(ligaCond[col]) : null;
    ratioLiga = mlc !== null && mediaLiga !== null && mediaLiga > 0 ? mlc / mediaLiga : null;
    const split = mediaValores(
      filas.filter((f) => f.es_local === e.esLocal),
      e.mercado,
    );
    const g = ratioLiga ?? 1;
    if (split.media !== null && temp.media !== null && temp.media > 0) {
      fLV = encoger(split.media / temp.media, split.n, g, P.priorPartidosLocalVisitante);
    } else {
      fLV = g;
    }
  }

  const rival = factorRival(e.rivalTemporada ?? null, CONCESION_EQUIPO[e.mercado], ligaTotal);
  if (!e.rivalTemporada) avisos.push("Sin datos del rival: factor rival neutro (1,00).");
  if (temp.n > 0 && temp.n < 5) avisos.push(`Muestra corta: ${temp.n} partidos esta temporada.`);

  const phi = estimarDispersion(temp.valores);
  return {
    mu: Math.max(0, mediaFinal * fLV * rival.factor),
    phi,
    partidos: temp.n,
    avisos,
    factores: {
      media_temporada: temp.media,
      media_reciente: rec.media,
      peso_temporada: peso,
      media_mezcla: mezcla,
      media_liga: mediaLiga,
      media_final: mediaFinal,
      f_local_visitante: fLV,
      ratio_liga_condicion: ratioLiga,
      f_rival: rival.factor,
      rival,
    },
  };
}

function muestraEquipo(partidos: number, temporada: string): Muestra {
  return {
    partidos,
    minutos: null,
    temporada,
    usa_temporada_anterior: false,
    partidos_temporada_anterior: 0,
    minutos_temporada_anterior: null,
  };
}

export function estimarEquipo(e: EntradaEquipo): Estimacion<FactoresEquipo> {
  const lado = e.lado ?? "mas";
  const r = calcularMuEquipo(e);
  const d = elegirDistribucion(r.mu, r.phi);
  const pMas = probMas(d, e.linea);
  const pMenos = probMenos(d, e.linea);
  return {
    p: lado === "mas" ? pMas : pMenos,
    p_mas: pMas,
    p_menos: pMenos,
    linea: e.linea,
    lado,
    mu: d.mu,
    distribucion: { tipo: d.tipo, phi: d.phi, r: d.r },
    muestra: muestraEquipo(r.partidos, e.temporada),
    factores: r.factores,
    avisos: r.avisos,
    etiqueta: ETIQUETA_ESTIMACION,
  };
}

// ================================================================================
// PARTIDO
// ================================================================================

export type LadoPartido = Omit<EntradaEquipo, "mercado" | "linea" | "lado" | "esLocal">;

export interface EntradaPartido {
  mercado: MercadoPartido;
  linea: number;
  lado?: Lado;
  local: LadoPartido;
  visitante: LadoPartido;
}

export interface FactoresPartido {
  mu_local: number;
  mu_visitante: number;
  phi_local: number;
  phi_visitante: number;
  local: FactoresEquipo;
  visitante: FactoresEquipo;
  /** Sólo BTTS. */
  p_local_marca: number | null;
  p_visitante_marca: number | null;
}

export function estimarPartido(e: EntradaPartido): Estimacion<FactoresPartido> {
  const lado = e.lado ?? "mas";
  const mercadoEquipo: MercadoEquipo = e.mercado === "btts" ? "goles" : PARTIDO_A_EQUIPO[e.mercado];
  const L = calcularMuEquipo({ ...e.local, mercado: mercadoEquipo, esLocal: true });
  const V = calcularMuEquipo({ ...e.visitante, mercado: mercadoEquipo, esLocal: false });
  const avisos = [...L.avisos.map((a) => `Local: ${a}`), ...V.avisos.map((a) => `Visitante: ${a}`)];
  const partidos = Math.min(L.partidos, V.partidos);
  const temporada = e.local.temporada;

  let pMas: number;
  let pMenos: number;
  let mu: number;
  let dist: DistribucionInfo;
  let pL: number | null = null;
  let pV: number | null = null;

  if (e.mercado === "btts") {
    const dL: Distribucion = elegirDistribucion(L.mu, L.phi);
    const dV: Distribucion = elegirDistribucion(V.mu, V.phi);
    pL = probMas(dL, 0.5);
    pV = probMas(dV, 0.5);
    pMas = clamp01(pL * pV);
    pMenos = 1 - pMas;
    mu = pMas;
    dist = { tipo: "btts", phi: 1, r: null };
  } else {
    mu = L.mu + V.mu;
    const varianza = L.phi * L.mu + V.phi * V.mu;
    const phi = mu > 0 ? varianza / mu : 1;
    const d = elegirDistribucion(mu, phi);
    pMas = probMas(d, e.linea);
    pMenos = probMenos(d, e.linea);
    dist = { tipo: d.tipo, phi: d.phi, r: d.r };
  }

  return {
    p: lado === "mas" ? pMas : pMenos,
    p_mas: pMas,
    p_menos: pMenos,
    linea: e.linea,
    lado,
    mu,
    distribucion: dist,
    muestra: muestraEquipo(partidos, temporada),
    factores: {
      mu_local: L.mu,
      mu_visitante: V.mu,
      phi_local: L.phi,
      phi_visitante: V.phi,
      local: L.factores,
      visitante: V.factores,
      p_local_marca: pL,
      p_visitante_marca: pV,
    },
    avisos,
    etiqueta: ETIQUETA_ESTIMACION,
  };
}

// ================================================================================
// Prior posición + liga
// ================================================================================

export type PriorPosicionLiga = Record<Posicion, Record<MercadoJugador, number>>;

/**
 * Calcula las tasas por 90 por posición a partir de todas las filas de jugador de una
 * liga y temporada (Σ valor / Σ minutos · 90). Posiciones con < 900 min usan el defecto.
 */
export function calcularPriorPosicion(filas: readonly StatsJugadorPartido[]): PriorPosicionLiga {
  const acc: Record<string, { min: number; tot: Record<string, number> }> = {};
  for (const f of filas) {
    if (!f.posicion || f.minutos <= 0) continue;
    const a = (acc[f.posicion] ??= { min: 0, tot: {} });
    a.min += f.minutos;
    for (const m of Object.keys(PRIOR_POSICION_DEFECTO.DEF) as MercadoJugador[]) {
      a.tot[m] = (a.tot[m] ?? 0) + (valorMercadoJugador(f, m) ?? 0);
    }
  }
  const res = {} as PriorPosicionLiga;
  for (const pos of Object.keys(PRIOR_POSICION_DEFECTO) as Posicion[]) {
    const a = acc[pos];
    res[pos] = { ...PRIOR_POSICION_DEFECTO[pos] };
    if (a && a.min >= 900) {
      for (const m of Object.keys(PRIOR_POSICION_DEFECTO[pos]) as MercadoJugador[]) {
        res[pos][m] = ((a.tot[m] ?? 0) / a.min) * 90;
      }
    }
  }
  return res;
}
