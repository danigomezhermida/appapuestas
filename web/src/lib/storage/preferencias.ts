import type { AlcanceCompeticion, FiltroCondicion, FiltroTitular, Ventana } from "../engine/ventanas";
import type { MercadoEquipo, MercadoJugador } from "../mercados";
import { esMercadoEquipo, esMercadoJugador } from "../mercados";
import { crearAlmacen, type AlmacenamientoBasico } from "./almacen";

/** Preferencias de filtros de la UI (persisten entre visitas). */
export interface PreferenciasUI {
  ventana: Ventana;
  condicion: FiltroCondicion;
  titular: FiltroTitular;
  alcance: AlcanceCompeticion;
  mercadoJugador: MercadoJugador;
  mercadoEquipo: MercadoEquipo;
  vistaTendencias: "jugadores" | "equipos";
  /** Hit rate mínimo en Tendencias (fracción). */
  hitRateMin: number;
  /** Ligas visibles en Jornada (null = todas). */
  ligasJornada: number[] | null;
}

export const PREFERENCIAS_POR_DEFECTO: Readonly<PreferenciasUI> = Object.freeze({
  ventana: "U10",
  condicion: "todos",
  titular: "todos",
  alcance: "liga",
  mercadoJugador: "remates",
  mercadoEquipo: "goles",
  vistaTendencias: "jugadores",
  hitRateMin: 0.6,
  ligasJornada: null,
} satisfies PreferenciasUI);

const VENTANAS: Ventana[] = ["U5", "U10", "U15", "temporada", "temporada_anterior"];
const CONDICIONES: FiltroCondicion[] = ["todos", "casa", "fuera"];
const TITULAR: FiltroTitular[] = ["todos", "titular", "min60"];
const ALCANCES: AlcanceCompeticion[] = ["liga", "club", "todo"];

function de<T extends string>(lista: readonly T[], v: unknown, d: T): T {
  return lista.includes(v as T) ? (v as T) : d;
}

export function normalizarPreferencias(raw: unknown): PreferenciasUI {
  const d = PREFERENCIAS_POR_DEFECTO;
  if (!raw || typeof raw !== "object") return { ...d };
  const r = raw as Record<string, unknown>;
  return {
    // "Temp. anterior" nunca se recuerda: la temporada actual es SIEMPRE la de defecto (PLAN §1.2).
    ventana: r.ventana === "temporada_anterior" ? d.ventana : de(VENTANAS, r.ventana, d.ventana),
    condicion: de(CONDICIONES, r.condicion, d.condicion),
    titular: de(TITULAR, r.titular, d.titular),
    alcance: de(ALCANCES, r.alcance, d.alcance),
    mercadoJugador: typeof r.mercadoJugador === "string" && esMercadoJugador(r.mercadoJugador) ? r.mercadoJugador : d.mercadoJugador,
    mercadoEquipo: typeof r.mercadoEquipo === "string" && esMercadoEquipo(r.mercadoEquipo) ? r.mercadoEquipo : d.mercadoEquipo,
    vistaTendencias: r.vistaTendencias === "equipos" ? "equipos" : "jugadores",
    hitRateMin:
      typeof r.hitRateMin === "number" && r.hitRateMin >= 0 && r.hitRateMin <= 1 ? r.hitRateMin : d.hitRateMin,
    ligasJornada: Array.isArray(r.ligasJornada) ? r.ligasJornada.filter((x): x is number => Number.isInteger(x)) : null,
  };
}

export const CLAVE_PREFERENCIAS = "futbol-valor:preferencias";
export const VERSION_PREFERENCIAS = 1;

export function crearAlmacenPreferencias(almacenamiento?: () => AlmacenamientoBasico | null) {
  return crearAlmacen<PreferenciasUI>({
    clave: CLAVE_PREFERENCIAS,
    version: VERSION_PREFERENCIAS,
    defecto: () => ({ ...PREFERENCIAS_POR_DEFECTO }),
    normalizar: normalizarPreferencias,
    migrar: (datos) => normalizarPreferencias(datos),
    almacenamiento,
  });
}

export const almacenPreferencias = crearAlmacenPreferencias();
