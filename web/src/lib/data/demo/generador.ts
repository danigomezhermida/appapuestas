/**
 * Generador del dataset sintético del modo demo (CONTRACTS §7).
 *  - Determinista: semilla fija. El calendario tiene fechas ABSOLUTAS (cada temporada
 *    arranca a mediados de agosto y acaba en mayo), así que un partido conserva fecha y
 *    resultado de un día para otro: qué está jugado lo decide `ahora` (DemoDataSource),
 *    no un calendario que se desplace con "hoy". Las temporadas no se solapan.
 *  - Ligas reales (seed.sql), equipos/jugadores/árbitros FICTICIOS.
 *  - Temporada actual y anterior completas (generadas bajo demanda por liga).
 *  - Onces dependientes de la trayectoria: quien viene siendo titular tiende a seguir
 *    siéndolo, el portero nº 1 juega ~97 % de los partidos que está disponible y el once
 *    "previsto" se predice con la titularidad reciente (no es el once real).
 *  - Limitación conocida: al cambiar de temporada (1 de julio) la temporada que acaba
 *    pasa a ser la "anterior" y se regenera (ids y bajas distintos).
 *  - Las stats de equipo son coherentes con las de jugador (sumas, faltas recibidas =
 *    faltas cometidas del rival, goles = goles de jugadores…).
 */
import { madridAUtc, parseFechaCivil, sumarDias } from "../../fechas";
import { anioInicio, temporadaAnterior, temporadaPorFecha } from "../../temporada";
import type {
  Arbitro,
  Equipo,
  Jugador,
  Liga,
  Partido,
  PartidoOnce,
  Posicion,
  StatsEquipoPartido,
  StatsJugadorPartido,
} from "../../types";
import { ARBITROS_POR_PAIS, PAISES } from "./nombres";
import { Rng } from "./prng";

export const SEMILLA = "futbol-valor-demo-v1";

/** Ligas: idénticas a supabase/seed.sql (ids en orden de inserción). */
export const LIGAS_DEMO: Liga[] = [
  { id: 1, slug: "premier-league", nombre: "Premier League", pais: "Inglaterra", nivel: 1, tipo: "liga", fuente_id: "fotmob:47", activa: true, orden: 1 },
  { id: 2, slug: "laliga", nombre: "LaLiga EA Sports", pais: "España", nivel: 1, tipo: "liga", fuente_id: "fotmob:87", activa: true, orden: 2 },
  { id: 3, slug: "serie-a", nombre: "Serie A", pais: "Italia", nivel: 1, tipo: "liga", fuente_id: "fotmob:55", activa: true, orden: 3 },
  { id: 4, slug: "bundesliga", nombre: "Bundesliga", pais: "Alemania", nivel: 1, tipo: "liga", fuente_id: "fotmob:54", activa: true, orden: 4 },
  { id: 5, slug: "ligue-1", nombre: "Ligue 1", pais: "Francia", nivel: 1, tipo: "liga", fuente_id: "fotmob:53", activa: true, orden: 5 },
  { id: 6, slug: "championship", nombre: "EFL Championship", pais: "Inglaterra", nivel: 2, tipo: "liga", fuente_id: "fotmob:48", activa: true, orden: 6 },
  { id: 7, slug: "laliga-hypermotion", nombre: "LaLiga Hypermotion", pais: "España", nivel: 2, tipo: "liga", fuente_id: "fotmob:140", activa: true, orden: 7 },
];

const EQUIPOS_POR_LIGA: Record<number, number> = { 1: 20, 2: 20, 3: 20, 4: 18, 5: 18, 6: 24, 7: 22 };
/** Desplazamiento en la lista de ciudades del país (2ª división tras la 1ª). */
const OFFSET_CIUDADES: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 20, 7: 20 };

/** Composición de la plantilla. */
const PLANTILLA: [Posicion, number][] = [
  ["POR", 2],
  ["DEF", 7],
  ["MED", 7],
  ["DEL", 5],
];

/** Tasas por 90 medianas por posición. */
const TASAS_BASE: Record<Posicion, Tasas> = {
  POR: { remates: 0.02, pPuerta: 0.4, conversion: 0.1, faltasC: 0.06, faltasR: 0.25, entradas: 0.15, amarillas: 0.05, asist: 0.01, xgRemate: 0.05 },
  DEF: { remates: 0.6, pPuerta: 0.28, conversion: 0.27, faltasC: 1.05, faltasR: 0.75, entradas: 1.9, amarillas: 0.19, asist: 0.06, xgRemate: 0.075 },
  MED: { remates: 1.15, pPuerta: 0.33, conversion: 0.26, faltasC: 1.15, faltasR: 1.3, entradas: 1.7, amarillas: 0.2, asist: 0.12, xgRemate: 0.07 },
  DEL: { remates: 2.5, pPuerta: 0.38, conversion: 0.33, faltasC: 0.9, faltasR: 1.25, entradas: 0.6, amarillas: 0.13, asist: 0.12, xgRemate: 0.12 },
};

interface Tasas {
  remates: number;
  pPuerta: number;
  conversion: number;
  faltasC: number;
  faltasR: number;
  entradas: number;
  amarillas: number;
  asist: number;
  xgRemate: number;
}

export interface PerfilJugador {
  jugador: Jugador;
  posicion: Posicion;
  tasas: Tasas;
  /** Peso para ser titular (regulares ≫ rotación ≫ fondo de armario). */
  peso: number;
  /** Rondas (0-based) no disponibles por temporada ('actual' / 'anterior'). */
  ausencias: { actual: [number, number][]; anterior: [number, number][] };
  /** No jugó la temporada anterior (fichaje). */
  nuevo: boolean;
}

export interface PerfilEquipo {
  equipo: Equipo;
  ataque: number;
  /** >1 = concede más. */
  defensa: number;
  corners: number;
  posesion: number;
  agresividad: number;
  formacion: [number, number, number];
}

export interface PerfilArbitro {
  arbitro: Arbitro;
  liga_id: number;
  faltas: number;
  tarjetas: number;
  penaltis: number;
}

export interface Base {
  hoy: string;
  temporadaActual: string;
  temporadaAnterior: string;
  /** Instante de referencia para `actualizado_en`. */
  actualizadoEn: string;
  ligas: Liga[];
  equipos: Equipo[];
  jugadores: Jugador[];
  arbitros: Arbitro[];
  perfilesEquipo: Map<number, PerfilEquipo>;
  perfilesJugador: Map<number, PerfilJugador>;
  plantillas: Map<number, PerfilJugador[]>;
  equiposLiga: Map<number, Equipo[]>;
  arbitrosLiga: Map<number, PerfilArbitro[]>;
}

export interface PartidoGenerado {
  /** Estado FINAL (como si ya se hubiera jugado). El estado visible se calcula con `ahora`. */
  partido: Partido;
  ronda: number;
  statsEquipo: [StatsEquipoPartido, StatsEquipoPartido];
  statsJugador: StatsJugadorPartido[];
  /** Convocatoria real (titulares + suplentes): el once "oficial". */
  convocatoria: Omit<PartidoOnce, "tipo" | "actualizado_en">[];
  /**
   * Once "previsto": predicción hecha ANTES del partido con la titularidad reciente
   * (no con el once real), con su prob_titular.
   */
  previsto: Omit<PartidoOnce, "tipo" | "actualizado_en">[];
}

export interface TemporadaGenerada {
  liga_id: number;
  temporada: string;
  partidos: PartidoGenerado[];
}

function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

function r2(x: number): number {
  return Math.round(x * 100) / 100;
}

// =============================================================================
// Base: ligas, equipos, jugadores, árbitros
// =============================================================================

export function generarBase(hoy: string): Base {
  const temporadaActual = temporadaPorFecha(`${hoy}T12:00:00Z`);
  const { y, m, d } = parseFechaCivil(hoy);
  const actualizadoEn = madridAUtc(y, m, d, 6, 30).toISOString();
  const equipos: Equipo[] = [];
  const jugadores: Jugador[] = [];
  const arbitros: Arbitro[] = [];
  const perfilesEquipo = new Map<number, PerfilEquipo>();
  const perfilesJugador = new Map<number, PerfilJugador>();
  const plantillas = new Map<number, PerfilJugador[]>();
  const equiposLiga = new Map<number, Equipo[]>();
  const arbitrosLiga = new Map<number, PerfilArbitro[]>();

  for (const liga of LIGAS_DEMO) {
    const pais = PAISES[liga.pais];
    const rng = Rng.de(SEMILLA, "liga", liga.id);
    const n = EQUIPOS_POR_LIGA[liga.id];
    const lista: Equipo[] = [];
    for (let i = 0; i < n; i++) {
      const ciudad = pais.ciudades[OFFSET_CIUDADES[liga.id] + i];
      const id = liga.id * 100 + i + 1;
      const nombre = pais.formato(ciudad, i + liga.id);
      const equipo: Equipo = {
        id,
        fuente_id: `demo:equipo:${slug(nombre)}`,
        nombre,
        nombre_corto: ciudad,
        escudo_url: null,
        liga_id: liga.id,
        actualizado_en: actualizadoEn,
      };
      lista.push(equipo);
      equipos.push(equipo);
      const calidad = rng.normal(0, 1);
      const formacion: [number, number, number] = rng.bernoulli(0.6) ? [4, 3, 3] : [4, 4, 2];
      perfilesEquipo.set(id, {
        equipo,
        ataque: Math.exp(0.16 * calidad + rng.normal(0, 0.05)),
        defensa: Math.exp(-0.14 * calidad + rng.normal(0, 0.06)),
        corners: Math.exp(0.1 * calidad + rng.normal(0, 0.08)),
        posesion: calidad,
        agresividad: Math.exp(rng.normal(0, 0.1)),
        formacion,
      });

      // Plantilla
      const rj = Rng.de(SEMILLA, "plantilla", id);
      const usados = new Set<string>();
      const perfiles: PerfilJugador[] = [];
      let dorsal = 1;
      for (const [pos, cuantos] of PLANTILLA) {
        for (let k = 0; k < cuantos; k++) {
          let nombreJ = "";
          for (let intento = 0; intento < 20; intento++) {
            const local = rj.bernoulli(0.65);
            const fuente = local ? pais : PAISES[rj.elegir(Object.keys(PAISES))];
            nombreJ = `${rj.elegir(fuente.nombres)} ${rj.elegir(fuente.apellidos)}`;
            if (!usados.has(nombreJ)) break;
          }
          usados.add(nombreJ);
          const jid = id * 100 + perfiles.length + 1;
          const jugador: Jugador = {
            id: jid,
            fuente_id: `demo:jugador:${jid}`,
            nombre: nombreJ,
            equipo_id: id,
            posicion: pos,
            dorsal: dorsal++,
            foto_url: null,
            activo: true,
            actualizado_en: actualizadoEn,
          };
          const base = TASAS_BASE[pos];
          const talento = rj.normal(0, 1);
          const f = (sd: number, corr = 0) => Math.exp(sd * rj.normal(0, 1) + corr * talento);
          const tasas: Tasas = {
            // acotado: ningún jugador real sostiene > ~1,9× la media de su posición en remates
            remates: base.remates * Math.min(1.9, Math.max(0.45, f(0.3, 0.12))),
            pPuerta: Math.min(0.6, base.pPuerta * f(0.12)),
            conversion: Math.min(0.5, base.conversion * f(0.15, 0.05)),
            faltasC: base.faltasC * f(0.3),
            faltasR: base.faltasR * f(0.35, 0.05),
            entradas: base.entradas * f(0.3),
            amarillas: base.amarillas * f(0.3),
            asist: base.asist * f(0.35, 0.12),
            xgRemate: base.xgRemate * f(0.15),
          };
          // titularidad: el orden dentro de la posición marca la jerarquía
          const necesarios = pos === "POR" ? 1 : pos === "DEF" ? 4 : pos === "MED" ? 4 : 3;
          const peso =
            k < necesarios - (pos === "MED" || pos === "DEL" ? 1 : 0)
              ? rj.uniforme(7, 11)
              : k < necesarios + 1
                ? rj.uniforme(2, 4)
                : rj.uniforme(0.3, 1.2);
          const ausencias: PerfilJugador["ausencias"] = { actual: [], anterior: [] };
          const u = rj.next();
          // los porteros se lesionan bastante menos que los jugadores de campo
          const [pLarga, pCorta] = pos === "POR" ? [0.02, 0.06] : [0.05, 0.15];
          if (u < pLarga) {
            // vuelve tarde de lesión: pocos minutos esta temporada (prior con temporada anterior)
            ausencias.actual.push([0, rj.entero(11, 14)]);
          } else if (u < pCorta) {
            const ini = rj.entero(0, 12);
            ausencias.actual.push([ini, ini + rj.entero(2, 6)]);
          }
          if (rj.bernoulli(0.12)) {
            const ini = rj.entero(0, 30);
            ausencias.anterior.push([ini, ini + rj.entero(2, 8)]);
          }
          const nuevo = rj.bernoulli(0.1);
          const perfil: PerfilJugador = { jugador, posicion: pos, tasas, peso, ausencias, nuevo };
          perfiles.push(perfil);
          perfilesJugador.set(jid, perfil);
          jugadores.push(jugador);
        }
      }
      plantillas.set(id, perfiles);
    }
    equiposLiga.set(liga.id, lista);

    // Árbitros
    const ra = Rng.de(SEMILLA, "arbitros", liga.id);
    const poolArb = ARBITROS_POR_PAIS[liga.pais];
    const nArb = Math.ceil(n * 0.7);
    const listaArb: PerfilArbitro[] = [];
    const usadosArb = new Set<string>(arbitros.map((a) => a.nombre));
    for (let k = 0; k < nArb; k++) {
      let nombre = "";
      for (let intento = 0; intento < 30; intento++) {
        nombre = `${ra.elegir(poolArb.nombres)} ${ra.elegir(poolArb.apellidos)}`;
        if (!usadosArb.has(nombre)) break;
      }
      usadosArb.add(nombre);
      const arbitro: Arbitro = { id: liga.id * 100 + k + 1, fuente_id: `demo:ref:${slug(nombre)}`, nombre, pais: liga.pais };
      arbitros.push(arbitro);
      listaArb.push({
        arbitro,
        liga_id: liga.id,
        faltas: Math.exp(ra.normal(0, 0.1)),
        tarjetas: Math.exp(ra.normal(0, 0.2)),
        penaltis: Math.exp(ra.normal(0, 0.3)),
      });
    }
    arbitrosLiga.set(liga.id, listaArb);
  }

  return {
    hoy,
    temporadaActual,
    temporadaAnterior: temporadaAnterior(temporadaActual),
    actualizadoEn,
    ligas: LIGAS_DEMO,
    equipos,
    jugadores,
    arbitros,
    perfilesEquipo,
    perfilesJugador,
    plantillas,
    equiposLiga,
    arbitrosLiga,
  };
}

// =============================================================================
// Calendario
// =============================================================================

/** Calendario de doble vuelta (método del círculo). Devuelve rondas de pares [local, visitante]. */
export function calendarioDobleVuelta(ids: readonly number[]): [number, number][][] {
  const n = ids.length;
  const arr = [...ids];
  const rondas: [number, number][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const ronda: [number, number][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = arr[i];
      const b = arr[n - 1 - i];
      // Alternar localía: con la rotación del círculo cada equipo avanza una posición por ronda,
      // así que la paridad de `i` (no `r + i`, que es constante para cada equipo) alterna casa/fuera.
      ronda.push(i === 0 ? (r % 2 === 0 ? [a, b] : [b, a]) : i % 2 === 0 ? [a, b] : [b, a]);
    }
    rondas.push(ronda);
    // rotar todos menos el primero
    arr.splice(1, 0, arr.pop() as number);
  }
  const vuelta = rondas.map((ronda) => ronda.map(([a, b]) => [b, a] as [number, number]));
  return [...rondas, ...vuelta];
}

const HORAS: [number, number][] = [
  [13, 0],
  [14, 0],
  [15, 0],
  [16, 15],
  [18, 30],
  [21, 0],
];

function fechaPartido(dia: string, k: number): string {
  const { y, m, d } = parseFechaCivil(dia);
  const [h, min] = HORAS[k % HORAS.length];
  return madridAUtc(y, m, d, h, min).toISOString();
}

// =============================================================================
// Simulación de un partido
// =============================================================================

interface Convocado {
  perfil: PerfilJugador;
  titular: boolean;
  minutos: number;
}

function ausente(p: PerfilJugador, esActual: boolean, ronda: number): boolean {
  if (!esActual && p.nuevo) return true;
  const lista = esActual ? p.ausencias.actual : p.ausencias.anterior;
  return lista.some(([a, b]) => ronda >= a && ronda < b);
}

/**
 * Titularidad reciente: por jugador, si fue titular en cada partido de su equipo de la
 * temporada (en orden cronológico; `false` también cuando estaba de baja).
 */
export type HistorialTitulares = Map<number, boolean[]>;

/** Partidos recientes que miran la rotación y la predicción del once. */
const VENTANA_TITULAR = 5;
/** Probabilidad de que juegue el portero nº 1 cuando está disponible. */
const P_PORTERO_TITULAR = 0.97;

function cuotaTitular(hist: HistorialTitulares, p: PerfilJugador): number | null {
  const h = hist.get(p.jugador.id);
  if (!h || h.length === 0) return null;
  const ult = h.slice(-VENTANA_TITULAR);
  return ult.filter(Boolean).length / ult.length;
}

function necesidades(pe: PerfilEquipo): [Posicion, number][] {
  const [nDef, nMed, nDel] = pe.formacion;
  return [
    ["POR", 1],
    ["DEF", nDef],
    ["MED", nMed],
    ["DEL", nDel],
  ];
}

function porterosOrdenados(disp: PerfilJugador[]): PerfilJugador[] {
  return disp.filter((p) => p.posicion === "POR").sort((a, b) => b.peso - a.peso);
}

function elegirConvocatoria(rng: Rng, disp: PerfilJugador[], pe: PerfilEquipo, hist: HistorialTitulares) {
  const titulares: PerfilJugador[] = [];
  const porteros = porterosOrdenados(disp);
  if (porteros.length) titulares.push(porteros.length === 1 || rng.bernoulli(P_PORTERO_TITULAR) ? porteros[0] : porteros[1]);
  // dependiente de la trayectoria: quien viene siendo titular pesa hasta 4× más
  const peso = (p: PerfilJugador) => p.peso * (1 + 3 * (cuotaTitular(hist, p) ?? 0));
  for (const [pos, n] of necesidades(pe)) {
    if (pos === "POR") continue;
    const cands = disp.filter((p) => p.posicion === pos && !titulares.includes(p));
    titulares.push(...rng.muestraPonderada(cands, cands.map(peso), n));
  }
  // completar si faltan (lesiones): cualquier jugador de campo
  while (titulares.length < 11) {
    const cands = disp.filter((p) => p.posicion !== "POR" && !titulares.includes(p));
    if (!cands.length) break;
    titulares.push(...rng.muestraPonderada(cands, cands.map(peso), 1));
  }
  const resto = disp.filter((p) => !titulares.includes(p));
  const porBanquillo = resto.filter((p) => p.posicion === "POR").slice(0, 1);
  const campo = resto.filter((p) => p.posicion !== "POR");
  const suplentes = [...porBanquillo, ...rng.muestraPonderada(campo, campo.map((c) => 0.5 + c.peso), 7 - porBanquillo.length)];
  return { titulares, suplentes };
}

/**
 * Once previsto ANTES del partido: por puesto, los disponibles con más titularidades
 * recientes (sin historial, la jerarquía de la plantilla). prob_titular sale de esa
 * titularidad reciente más un poco de ruido, coherente con titular/suplente previsto.
 */
function preverOnce(rng: Rng, disp: PerfilJugador[], pe: PerfilEquipo, hist: HistorialTitulares) {
  const prior = (p: PerfilJugador) => (p.peso >= 7 ? 0.9 : p.peso >= 2 ? 0.3 : 0.05);
  const cuota = new Map(disp.map((p) => [p, cuotaTitular(hist, p) ?? prior(p)]));
  const punt = (p: PerfilJugador) => (cuota.get(p) as number) + p.peso / 1000;
  const ordenar = (xs: PerfilJugador[]) => [...xs].sort((a, b) => punt(b) - punt(a));
  const titulares: PerfilJugador[] = [];
  const porteros = porterosOrdenados(disp);
  if (porteros.length) titulares.push(porteros[0]);
  for (const [pos, n] of necesidades(pe)) {
    if (pos === "POR") continue;
    titulares.push(...ordenar(disp.filter((p) => p.posicion === pos)).slice(0, n));
  }
  if (titulares.length < 11) {
    titulares.push(...ordenar(disp.filter((p) => p.posicion !== "POR" && !titulares.includes(p))).slice(0, 11 - titulares.length));
  }
  const resto = disp.filter((p) => !titulares.includes(p));
  const porBanquillo = resto.filter((p) => p.posicion === "POR").slice(0, 1);
  const suplentes = [...porBanquillo, ...ordenar(resto.filter((p) => p.posicion !== "POR")).slice(0, 7 - porBanquillo.length)];
  const lista = [
    ...titulares.map((p) => {
      const c = p.posicion === "POR" ? Math.max(cuota.get(p) as number, P_PORTERO_TITULAR) : (cuota.get(p) as number);
      return { p, titular: true, prob: Math.min(0.98, Math.max(0.55, 0.6 + 0.37 * c + rng.normal(0, 0.03))) };
    }),
    ...suplentes.map((p) => ({ p, titular: false, prob: Math.min(0.45, Math.max(0.02, 0.04 + 0.35 * (cuota.get(p) as number) + rng.normal(0, 0.03))) })),
  ];
  return lista;
}

function registrarTitulares(hist: HistorialTitulares, plantilla: PerfilJugador[], titulares: PerfilJugador[]) {
  for (const p of plantilla) {
    const h = hist.get(p.jugador.id);
    const v = titulares.includes(p);
    if (h) h.push(v);
    else hist.set(p.jugador.id, [v]);
  }
}

function asignarMinutos(rng: Rng, titulares: PerfilJugador[], suplentes: PerfilJugador[]): Convocado[] {
  const conv: Convocado[] = titulares.map((p) => ({ perfil: p, titular: true, minutos: 90 }));
  const banquilloCampo = suplentes.filter((p) => p.posicion !== "POR");
  const nCambios = Math.min(rng.entero(3, 5), banquilloCampo.length);
  const entran = rng.muestraPonderada(banquilloCampo, banquilloCampo.map((c) => 0.5 + c.peso), nCambios);
  const sustituibles = conv.filter((c) => c.perfil.posicion !== "POR");
  for (const s of entran) {
    const pesos = sustituibles.map((c) =>
      c.minutos < 90 ? 0 : (c.perfil.posicion === "DEL" ? 3 : c.perfil.posicion === "MED" ? 2.5 : 1) * (s.posicion === c.perfil.posicion ? 2 : 1),
    );
    if (pesos.every((w) => w === 0)) break;
    const sale = sustituibles[rng.indicePonderado(pesos)];
    const minuto = rng.entero(60, 80);
    sale.minutos = minuto;
    conv.push({ perfil: s, titular: false, minutos: 90 - minuto });
  }
  for (const s of suplentes) if (!conv.some((c) => c.perfil === s)) conv.push({ perfil: s, titular: false, minutos: 0 });
  return conv;
}

/** Remates máximos de un jugador en un partido (se re-muestrea, no se recorta). */
export const MAX_REMATES_PARTIDO = 9;
/** Tope de la tasa de remates (talento × contexto) respecto a la media de su posición. */
const TOPE_TASA_REMATES = 1.6;

/**
 * Remates de un jugador en un partido: Binomial Negativa poco sobredispersa (tamaño 15)
 * sobre una tasa acotada a 1,6× la media de su posición; la cola se re-muestrea por
 * encima de 9 en lugar de amontonarse en un tope.
 */
function rematesPartido(rng: Rng, perfil: PerfilJugador, exposicion: number, ctxAtaque: number): number {
  const tasa = Math.min(perfil.tasas.remates * ctxAtaque, TOPE_TASA_REMATES * TASAS_BASE[perfil.posicion].remates) * exposicion;
  for (let intento = 0; intento < 50; intento++) {
    const x = rng.negBin(tasa, 15);
    if (x <= MAX_REMATES_PARTIDO) return x;
  }
  return MAX_REMATES_PARTIDO;
}

interface LadoSim {
  pe: PerfilEquipo;
  conv: Convocado[];
  esLocal: boolean;
  posesion: number;
}

export function simularPartido(
  base: Base,
  liga: Liga,
  temporada: string,
  ronda: number,
  indice: number,
  localId: number,
  visitanteId: number,
  fecha_utc: string,
  esActual: boolean,
  historial: HistorialTitulares = new Map(),
): PartidoGenerado {
  const rng = Rng.de(SEMILLA, "partido", liga.id, temporada, ronda, indice);
  const peL = base.perfilesEquipo.get(localId) as PerfilEquipo;
  const peV = base.perfilesEquipo.get(visitanteId) as PerfilEquipo;
  const arbs = base.arbitrosLiga.get(liga.id) as PerfilArbitro[];
  // permutación por jornada: ningún árbitro pita dos partidos de la misma jornada
  const perm = Rng.de(SEMILLA, "arbitros-ronda", liga.id, temporada, ronda).barajar(arbs.map((_, i) => i));
  const arb = arbs[perm[indice % perm.length]];

  const plantillaL = base.plantillas.get(localId) as PerfilJugador[];
  const plantillaV = base.plantillas.get(visitanteId) as PerfilJugador[];
  const dispL = plantillaL.filter((p) => !ausente(p, esActual, ronda));
  const dispV = plantillaV.filter((p) => !ausente(p, esActual, ronda));
  // la predicción usa su propio flujo aleatorio y sólo información previa al partido
  const rngPrev = Rng.de(SEMILLA, "previsto", liga.id, temporada, ronda, indice);
  const prevL = preverOnce(rngPrev, dispL, peL, historial);
  const prevV = preverOnce(rngPrev, dispV, peV, historial);
  const convL = elegirConvocatoria(rng, dispL, peL, historial);
  const convV = elegirConvocatoria(rng, dispV, peV, historial);
  registrarTitulares(historial, plantillaL, convL.titulares);
  registrarTitulares(historial, plantillaV, convV.titulares);
  const minL = asignarMinutos(rng, convL.titulares, convL.suplentes);
  const minV = asignarMinutos(rng, convV.titulares, convV.suplentes);

  let posL = 50 + 6 * (peL.posesion - peV.posesion) + 2 + rng.normal(0, 4.5);
  posL = Math.round(Math.min(72, Math.max(28, posL)) * 10) / 10;
  const lados: [LadoSim, LadoSim] = [
    { pe: peL, conv: minL, esLocal: true, posesion: posL },
    { pe: peV, conv: minV, esLocal: false, posesion: Math.round((100 - posL) * 10) / 10 },
  ];

  const partido_id = idPartido(liga.id, temporada, base, ronda, indice);
  type Acum = {
    filas: StatsJugadorPartido[];
    goles: number;
    goles1p: number;
    xg: number;
    remates: number;
    puerta: number;
    faltasC: number;
    amarillas: number;
    rojas: number;
    corners: number;
    corners1p: number;
    penaltis: number;
  };
  const acum: Acum[] = [];

  for (let li = 0; li < 2; li++) {
    const lado = lados[li];
    const rival = lados[1 - li];
    const ctxAtaque = lado.pe.ataque * rival.pe.defensa * (lado.esLocal ? 1.07 : 0.94);
    const a: Acum = { filas: [], goles: 0, goles1p: 0, xg: 0, remates: 0, puerta: 0, faltasC: 0, amarillas: 0, rojas: 0, corners: 0, corners1p: 0, penaltis: 0 };
    for (const c of lado.conv) {
      if (c.minutos <= 0) continue;
      const t = c.perfil.tasas;
      const e = c.minutos / 90;
      const remates = rematesPartido(rng, c.perfil, e, ctxAtaque);
      const puerta = rng.binomial(remates, t.pPuerta);
      const goles = rng.binomial(puerta, t.conversion);
      const lambdaFC = t.faltasC * e * arb.faltas * lado.pe.agresividad;
      const faltasC = rng.negBin(lambdaFC, 6);
      const entradas = rng.poisson(t.entradas * e * (rival.posesion / 50));
      const pAm = Math.min(0.75, t.amarillas * e * arb.tarjetas * (0.55 + (0.45 * faltasC) / Math.max(0.3, lambdaFC)));
      const amarillas = rng.bernoulli(pAm) ? 1 : 0;
      const rojas = rng.bernoulli(0.007 * e * arb.tarjetas) ? 1 : 0;
      const xg = r2(remates * t.xgRemate * rng.uniforme(0.6, 1.4) + goles * 0.04);
      const xgot = r2(puerta * 0.3 * rng.uniforme(0.6, 1.4) + goles * 0.08);
      const fila: StatsJugadorPartido = {
        partido_id,
        jugador_id: c.perfil.jugador.id,
        equipo_id: lado.pe.equipo.id,
        rival_id: rival.pe.equipo.id,
        liga_id: liga.id,
        temporada,
        fecha_utc,
        es_local: lado.esLocal,
        es_titular: c.titular,
        minutos: c.minutos,
        posicion: c.perfil.posicion,
        remates,
        remates_puerta: puerta,
        faltas_cometidas: faltasC,
        faltas_recibidas: 0,
        entradas,
        amarillas,
        rojas,
        goles,
        asistencias: 0,
        xg,
        xgot,
      };
      a.filas.push(fila);
      a.goles += goles;
      a.remates += remates;
      a.puerta += puerta;
      a.faltasC += faltasC;
      a.amarillas += amarillas;
      a.rojas += rojas;
      a.xg += xg;
    }
    // asistencias: ~72 % de los goles
    for (const f of a.filas) {
      for (let g = 0; g < (f.goles ?? 0); g++) {
        if (rng.next() < 0.44) a.goles1p++;
        if (!rng.bernoulli(0.72)) continue;
        const cands = a.filas.filter((x) => x !== f);
        const w = cands.map((x) => (base.perfilesJugador.get(x.jugador_id) as PerfilJugador).tasas.asist * x.minutos);
        const asistente = cands[rng.indicePonderado(w)];
        if (asistente) asistente.asistencias = (asistente.asistencias ?? 0) + 1;
      }
    }
    a.corners = rng.poisson(4.9 * lado.pe.corners * Math.sqrt(rival.pe.defensa) * (lado.esLocal ? 1.06 : 0.94));
    a.corners1p = rng.binomial(a.corners, 0.47);
    a.penaltis = rng.poisson(0.12 * arb.penaltis);
    acum.push(a);
  }

  // faltas recibidas = faltas cometidas por el rival, repartidas entre los jugadores en el campo
  for (let li = 0; li < 2; li++) {
    const propias = acum[li].filas;
    const total = acum[1 - li].faltasC;
    const pesos = propias.map((f) => (base.perfilesJugador.get(f.jugador_id) as PerfilJugador).tasas.faltasR * f.minutos);
    for (let k = 0; k < total; k++) {
      const i = rng.indicePonderado(pesos);
      propias[i].faltas_recibidas = (propias[i].faltas_recibidas ?? 0) + 1;
    }
  }

  const filaEquipo = (li: number): StatsEquipoPartido => {
    const a = acum[li];
    const b = acum[1 - li];
    const lado = lados[li];
    return {
      partido_id,
      equipo_id: lado.pe.equipo.id,
      rival_id: lados[1 - li].pe.equipo.id,
      es_local: lado.esLocal,
      temporada,
      liga_id: liga.id,
      fecha_utc,
      goles: a.goles,
      goles_encajados: b.goles,
      goles_1p: a.goles1p,
      goles_encajados_1p: b.goles1p,
      goles_2p: a.goles - a.goles1p,
      goles_encajados_2p: b.goles - b.goles1p,
      xg: r2(a.xg),
      xga: r2(b.xg),
      remates: a.remates,
      remates_concedidos: b.remates,
      remates_puerta: a.puerta,
      remates_puerta_concedidos: b.puerta,
      corners: a.corners,
      corners_concedidos: b.corners,
      corners_1p: a.corners1p,
      corners_2p: a.corners - a.corners1p,
      faltas_cometidas: a.faltasC,
      faltas_recibidas: b.faltasC,
      amarillas: a.amarillas,
      rojas: a.rojas,
      amarillas_rival: b.amarillas,
      rojas_rival: b.rojas,
      posesion: lado.posesion,
    };
  };

  const partido: Partido = {
    id: partido_id,
    fuente_id: `demo:partido:${partido_id}`,
    liga_id: liga.id,
    temporada,
    jornada: ronda + 1,
    fecha_utc,
    estado: "finalizado",
    local_id: localId,
    visitante_id: visitanteId,
    goles_local: acum[0].goles,
    goles_visitante: acum[1].goles,
    goles_local_1p: acum[0].goles1p,
    goles_visitante_1p: acum[1].goles1p,
    penaltis_local: acum[0].penaltis,
    penaltis_visitante: acum[1].penaltis,
    arbitro_id: arb.arbitro.id,
    tipo_once: "oficial",
    stats_completas: true,
    actualizado_en: base.actualizadoEn,
  };

  const convocatoria: PartidoGenerado["convocatoria"] = [];
  for (const lado of lados) {
    for (const c of lado.conv) {
      convocatoria.push({
        partido_id,
        equipo_id: lado.pe.equipo.id,
        jugador_id: c.perfil.jugador.id,
        es_titular: c.titular,
        prob_titular: c.titular ? 1 : 0,
        posicion: c.perfil.posicion,
      });
    }
  }
  const previsto: PartidoGenerado["previsto"] = [];
  for (const [lado, prev] of [
    [lados[0], prevL],
    [lados[1], prevV],
  ] as const) {
    for (const x of prev) {
      previsto.push({
        partido_id,
        equipo_id: lado.pe.equipo.id,
        jugador_id: x.p.jugador.id,
        es_titular: x.titular,
        prob_titular: r3(x.prob),
        posicion: x.p.posicion,
      });
    }
  }

  return {
    partido,
    ronda,
    statsEquipo: [filaEquipo(0), filaEquipo(1)],
    statsJugador: [...acum[0].filas, ...acum[1].filas],
    convocatoria,
    previsto,
  };
}

function r3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** ID determinista de partido: liga·100000 + (temporada actual ? 0 : 50000) + ronda·100 + índice + 1. */
function idPartido(ligaId: number, temporada: string, base: Base, ronda: number, indice: number): number {
  return ligaId * 100_000 + (temporada === base.temporadaActual ? 0 : 50_000) + ronda * 100 + indice + 1;
}

// =============================================================================
// Temporadas
// =============================================================================

/** Primer día de cada temporada (antes del desfase por liga). */
const INICIO_TEMPORADA = "08-16";
/** Días entre la primera y la última jornada (agosto → mediados de mayo). */
const DURACION_TEMPORADA = 266;

/** Desfase (0–6 días) de cada liga: reparte las jornadas para que haya partidos cada día. */
function desfaseLiga(ligaId: number): number {
  return (ligaId * 3) % 7;
}

/**
 * Temporada completa de una liga con fechas ABSOLUTAS: doble vuelta repartida entre
 * mediados de agosto y mayo; cada jornada ocupa 3 días. Las rondas se simulan en orden
 * para que la titularidad dependa de los partidos anteriores.
 */
export function generarTemporada(base: Base, ligaId: number, temporada: string): TemporadaGenerada {
  const liga = LIGAS_DEMO.find((l) => l.id === ligaId) as Liga;
  const esActual = temporada === base.temporadaActual;
  const rng = Rng.de(SEMILLA, "calendario", ligaId, temporada);
  const ids = rng.barajar((base.equiposLiga.get(ligaId) as Equipo[]).map((e) => e.id));
  const rondas = calendarioDobleVuelta(ids);
  const inicio = sumarDias(`${anioInicio(temporada)}-${INICIO_TEMPORADA}`, desfaseLiga(ligaId));
  const historial: HistorialTitulares = new Map();
  const partidos: PartidoGenerado[] = [];
  rondas.forEach((ronda, j) => {
    const ancla = sumarDias(inicio, Math.round((j * DURACION_TEMPORADA) / (rondas.length - 1)));
    ronda.forEach(([l, v], k) => {
      const dia = sumarDias(ancla, k % 3);
      partidos.push(simularPartido(base, liga, temporada, j, k, l, v, fechaPartido(dia, k + j), esActual, historial));
    });
  });
  return { liga_id: ligaId, temporada, partidos };
}
