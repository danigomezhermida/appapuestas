/**
 * Calculadora de valor (PLAN §5.2).
 *  - cuota_justa = 1/p
 *  - cuota_minima_valor = max(cuota_minima_cfg, (1 + ev_minimo_cfg)/p)
 *  - Con cuota del usuario: EV = p·cuota − 1; implícita = 1/cuota; discrepancia = |implícita − p|.
 *  - Líneas enteras (CONTRACTS §5): con probabilidad de push q = P(X = línea) se devuelve el
 *    stake, así que EV = p·cuota + q − 1, cuota justa = (1 − q)/p, cuota mínima =
 *    max(cfg, (1 + ev_min − q)/p) y la comparación con la casa usa p/(1 − q). Con x,5, q = 0
 *    y todo coincide con las fórmulas del PLAN.
 *  - Alertas anti-sesgo: tramo de baja confianza, racha vs realidad, cuota bajo mínimo,
 *    EV bajo mínimo, discrepancia excesiva.
 *  - Stake por tramos de EV, tope por mercado y tope diario (considerando lo ya apostado hoy).
 *
 * Los filtros "duros" (cuota mínima y EV mínimo) ponen el stake recomendado a 0;
 * el resto son avisos informativos. El usuario puede editar el stake antes de guardar.
 */
import type { BancaConfig, TramoStake } from "./banca";
import { topeDiarioU, valorUnidadEur } from "./banca";
import type { RachaVsRealidad } from "./ventanas";
import { formatCuota, formatEV, formatPct, formatPuntos, formatU } from "../format";

const EPS = 1e-9;

export type TipoAlerta =
  | "tramo_bajo"
  | "racha_inflada"
  | "racha_floja"
  | "cuota_bajo_minimo"
  | "ev_bajo_minimo"
  | "discrepancia"
  | "tope_mercado"
  | "tope_diario"
  | "probabilidad_extrema";

export type NivelAlerta = "info" | "aviso" | "bloqueo";

export interface Alerta {
  tipo: TipoAlerta;
  nivel: NivelAlerta;
  mensaje: string;
}

export interface EntradaValor {
  /** Probabilidad estimada de GANAR el lado elegido, en [0,1]. */
  p: number;
  /** Probabilidad de push (línea entera e igualdad ⇒ se devuelve el stake). 0 con líneas x,5. */
  pPush?: number;
  /** Cuota decimal escrita por el usuario (opcional). */
  cuota?: number | null;
  /** Clave de mercado (para el tope por mercado). */
  mercado?: string;
  config: BancaConfig;
  /** Racha vs realidad para la misma línea y lado (opcional). */
  racha?: RachaVsRealidad | null;
  /** Unidades ya apostadas hoy (para el tope diario). */
  stakeHoyU?: number;
}

export interface Stake {
  /** Stake recomendado final (u). */
  u: number;
  eur: number;
  /** Stake del tramo antes de topes. */
  u_tramo: number;
  tramo: TramoStake | null;
  limitado_por: ("mercado" | "diario")[];
  tope_diario_u: number;
  restante_diario_u: number;
}

export interface ResultadoValor {
  p: number;
  /** Probabilidad de push (0 en líneas x,5). */
  p_push: number;
  cuota_justa: number | null;
  cuota_minima_valor: number | null;
  cuota: number | null;
  ev: number | null;
  implicita: number | null;
  /** |implícita − p| como fracción (×100 = puntos). */
  discrepancia: number | null;
  unidad_eur: number;
  alertas: Alerta[];
  /** true si pasa los filtros duros (cuota mínima y EV mínimo). Sin cuota: null. */
  pasa_filtros: boolean | null;
  /** null sin cuota del usuario. */
  stake: Stake | null;
}

/** Cuota sin margen (EV = 0). Con push q: (1 − q)/p. */
export function cuotaJusta(p: number, pPush = 0): number | null {
  return p > 0 ? (1 - pPush) / p : null;
}

/** max(cuota mínima, cuota con EV = EV mínimo). Con push q: (1 + ev_min − q)/p. */
export function cuotaMinimaValor(
  p: number,
  cfg: Pick<BancaConfig, "cuota_minima" | "ev_minimo">,
  pPush = 0,
): number | null {
  if (p <= 0) return null;
  return Math.max(cfg.cuota_minima, (1 + cfg.ev_minimo - pPush) / p);
}

/** EV por unidad apostada: p·cuota − 1 (+ q si hay push, que devuelve el stake). */
export function calcularEV(p: number, cuota: number, pPush = 0): number {
  return p * cuota + pPush - 1;
}

/** Probabilidad de push de una línea a partir de P(más) y P(menos) (0 si la línea es x,5). */
export function probabilidadPush(linea: number, pMas: number, pMenos: number): number {
  if (!Number.isInteger(linea)) return 0;
  return Math.min(1, Math.max(0, 1 - pMas - pMenos));
}

/** Tramo aplicable: el de mayor ev_min ≤ EV. */
export function tramoParaEV(ev: number, tramos: readonly TramoStake[]): TramoStake | null {
  let elegido: TramoStake | null = null;
  for (const t of [...tramos].sort((a, b) => a.ev_min - b.ev_min)) {
    if (ev + EPS >= t.ev_min) elegido = t;
  }
  return elegido;
}

function floor2(n: number): number {
  return Math.floor(n * 100 + EPS) / 100;
}

export function calcularValor(e: EntradaValor): ResultadoValor {
  const cfg = e.config;
  const p = Math.min(1, Math.max(0, e.p));
  const q = Math.min(1 - p, Math.max(0, e.pPush ?? 0));
  /** Probabilidad de ganar condicionada a que no haya push (la que compara con la casa). */
  const pc = q > 0 && q < 1 ? p / (1 - q) : p;
  const unidad = valorUnidadEur(cfg);
  const alertas: Alerta[] = [];

  if (pc + EPS >= cfg.tramo_bajo_min && pc - EPS <= cfg.tramo_bajo_max) {
    alertas.push({
      tipo: "tramo_bajo",
      nivel: "aviso",
      mensaje: `Probabilidad en tramo de baja confianza (${formatPct(cfg.tramo_bajo_min, 0)}–${formatPct(cfg.tramo_bajo_max, 0)}).`,
    });
  }
  if (pc >= 0.9 || pc <= 0.05) {
    alertas.push({
      tipo: "probabilidad_extrema",
      nivel: "info",
      mensaje: "Probabilidad extrema: el modelo es menos fiable en las colas.",
    });
  }
  if (e.racha?.rachaInflada && e.racha.u5.tasa !== null && e.racha.temporada.tasa !== null) {
    alertas.push({
      tipo: "racha_inflada",
      nivel: "aviso",
      mensaje: `Racha vs realidad: U5 ${e.racha.u5.aciertos}/${e.racha.u5.total} (${formatPct(e.racha.u5.tasa, 0)}) muy por encima de la temporada (${formatPct(e.racha.temporada.tasa, 0)}).`,
    });
  }
  if (e.racha?.rachaFloja) {
    alertas.push({
      tipo: "racha_floja",
      nivel: "aviso",
      mensaje: `Solo ${e.racha.aciertosUltimos7}/7 en los últimos 7 partidos con dato.`,
    });
  }

  const base: ResultadoValor = {
    p,
    p_push: q,
    cuota_justa: cuotaJusta(p, q),
    cuota_minima_valor: cuotaMinimaValor(p, cfg, q),
    cuota: null,
    ev: null,
    implicita: null,
    discrepancia: null,
    unidad_eur: unidad,
    alertas,
    pasa_filtros: null,
    stake: null,
  };

  const cuota = e.cuota;
  if (cuota === null || cuota === undefined || !Number.isFinite(cuota) || cuota <= 1) return base;

  const ev = calcularEV(p, cuota, q);
  const implicita = 1 / cuota;
  const discrepancia = Math.abs(implicita - pc);
  let pasa = true;

  if (cuota + EPS < cfg.cuota_minima) {
    pasa = false;
    alertas.push({
      tipo: "cuota_bajo_minimo",
      nivel: "bloqueo",
      mensaje: `Cuota ${formatCuota(cuota)} por debajo de tu mínimo (${formatCuota(cfg.cuota_minima)}).`,
    });
  }
  if (ev + EPS < cfg.ev_minimo) {
    pasa = false;
    alertas.push({
      tipo: "ev_bajo_minimo",
      nivel: "bloqueo",
      mensaje: `EV ${formatEV(ev)} por debajo de tu mínimo (${formatEV(cfg.ev_minimo, 0)}).`,
    });
  }
  if (discrepancia * 100 > cfg.discrepancia_max_pt + EPS) {
    alertas.push({
      tipo: "discrepancia",
      nivel: "aviso",
      mensaje: `Discrepancia de ${formatPuntos(discrepancia)} con la casa (máx. ${cfg.discrepancia_max_pt} pt): revisa si falta información (lesiones, rotaciones).`,
    });
  }

  // Stake
  const tramo = pasa ? tramoParaEV(ev, cfg.tramos) : null;
  const uTramo = tramo?.stake_u ?? 0;
  let u = uTramo;
  const limitado: ("mercado" | "diario")[] = [];
  const topeMercado = e.mercado ? cfg.topes_mercado.find((t) => t.mercado === e.mercado) : undefined;
  if (topeMercado && u > topeMercado.max_u + EPS) {
    u = topeMercado.max_u;
    limitado.push("mercado");
    alertas.push({
      tipo: "tope_mercado",
      nivel: "info",
      mensaje: `Stake limitado a ${formatU(topeMercado.max_u)} por tu tope del mercado.`,
    });
  }
  const tope = topeDiarioU(cfg);
  const restante = Math.max(0, floor2(tope - (e.stakeHoyU ?? 0)));
  if (u > restante + EPS) {
    u = restante;
    limitado.push("diario");
    alertas.push({
      tipo: "tope_diario",
      nivel: restante <= 0 ? "bloqueo" : "aviso",
      mensaje:
        restante <= 0
          ? `Tope diario alcanzado (${formatU(tope)}).`
          : `Stake recortado: te quedan ${formatU(restante)} del tope diario (${formatU(tope)}).`,
    });
  }
  u = floor2(Math.max(0, u));

  return {
    ...base,
    cuota,
    ev,
    implicita,
    discrepancia,
    alertas,
    pasa_filtros: pasa,
    stake: {
      u,
      eur: Math.round(u * unidad * 100) / 100,
      u_tramo: uTramo,
      tramo,
      limitado_por: limitado,
      tope_diario_u: tope,
      restante_diario_u: restante,
    },
  };
}
