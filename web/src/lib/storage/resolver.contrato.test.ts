/**
 * Paridad con el resolver SQL (`resolver_lineas_pendientes()`) y la réplica Python:
 * recorre los mismos casos dorados de docs/contratos/resolver_casos.json que
 * etl/tests/test_integracion_db.py y etl/tests/test_contratos.py.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { filaEquipo, filaJugador } from "@/test/fabricas";
import type {
  EstadoLinea,
  StatsEquipoPartido,
  StatsJugadorPartido,
} from "../types";
import { crearLinea, type LineaSeguida } from "./lineas";
import { resolverLineasLocales, type PartidoResolucion } from "./resolver";

interface Caso {
  id: string;
  nota?: string;
  modo: "partido" | "radar";
  partido_id: number | null;
  tipo_objetivo: "jugador" | "equipo" | "partido";
  jugador_id: number | null;
  equipo_id: number | null;
  mercado: string;
  linea: number;
  lado: "mas" | "menos";
  estado: EstadoLinea;
  esperado: { estado: EstadoLinea; valor_real: number | null };
}

interface Golden {
  partidos: PartidoResolucion[];
  statsEquipo: Partial<StatsEquipoPartido>[];
  statsJugador: Partial<StatsJugadorPartido>[];
  casos: Caso[];
}

const golden = JSON.parse(
  readFileSync(
    join(__dirname, "../../../../docs/contratos/resolver_casos.json"),
    "utf8",
  ),
) as Golden;

// "Columnas de stats ausentes = null": se anulan las métricas por defecto de las fábricas.
const METRICAS_EQUIPO = [
  "goles",
  "goles_encajados",
  "goles_1p",
  "goles_encajados_1p",
  "goles_2p",
  "goles_encajados_2p",
  "xg",
  "xga",
  "remates",
  "remates_concedidos",
  "remates_puerta",
  "remates_puerta_concedidos",
  "corners",
  "corners_concedidos",
  "corners_1p",
  "corners_2p",
  "faltas_cometidas",
  "faltas_recibidas",
  "amarillas",
  "rojas",
  "amarillas_rival",
  "rojas_rival",
  "posesion",
] as const;
const METRICAS_JUGADOR = [
  "remates",
  "remates_puerta",
  "faltas_cometidas",
  "faltas_recibidas",
  "entradas",
  "amarillas",
  "rojas",
  "goles",
  "asistencias",
  "xg",
  "xgot",
] as const;

const nulos = (claves: readonly string[]) =>
  Object.fromEntries(claves.map((k) => [k, null]));

const datos = {
  partidos: golden.partidos.map(
    ({ id, estado, stats_completas, local_id, visitante_id }) => ({
      id,
      estado,
      stats_completas,
      local_id,
      visitante_id,
    }),
  ),
  statsEquipo: golden.statsEquipo.map((s) =>
    filaEquipo({ ...nulos(METRICAS_EQUIPO), ...s }),
  ),
  statsJugador: golden.statsJugador.map((s) =>
    filaJugador({ ...nulos(METRICAS_JUGADOR), ...s }),
  ),
};

const T0 = new Date("2026-12-19T10:00:00Z");
const AHORA = new Date("2026-12-20T09:00:00Z");

// La web rechaza crear líneas con mercado desconocido (validarLinea), pero pueden llegar
// sincronizadas desde la cuenta: se crea con un mercado válido y se sustituye después.
const MERCADO_VALIDO = {
  jugador: "goles",
  equipo: "goles",
  partido: "goles_total",
} as const;

function lineaDe(c: Caso): LineaSeguida {
  let mercadoValido = true;
  try {
    crearLinea(
      {
        modo: c.modo,
        partido_id: c.partido_id,
        tipo_objetivo: c.tipo_objetivo,
        jugador_id: c.jugador_id,
        equipo_id: c.equipo_id,
        mercado: c.mercado,
        linea: c.linea,
        lado: c.lado,
      },
      T0,
    );
  } catch {
    mercadoValido = false;
  }
  const l = crearLinea(
    {
      modo: c.modo,
      partido_id: c.partido_id,
      tipo_objetivo: c.tipo_objetivo,
      jugador_id: c.jugador_id,
      equipo_id: c.equipo_id,
      mercado: mercadoValido ? c.mercado : MERCADO_VALIDO[c.tipo_objetivo],
      linea: c.linea,
      lado: c.lado,
    },
    T0,
  );
  return { ...l, mercado: c.mercado, estado: c.estado };
}

describe("resolverLineasLocales · casos dorados compartidos con SQL y Python", () => {
  it("hay casos que recorrer", () => {
    expect(golden.casos.length).toBeGreaterThan(20);
  });

  it.each(
    golden.casos.map((c) => [`${c.id} ${c.nota ?? ""}`.trim(), c] as const),
  )("%s", (_n, c) => {
    const { lineas } = resolverLineasLocales([lineaDe(c)], datos, AHORA);
    expect({
      estado: lineas[0].estado,
      valor_real: lineas[0].valor_real ?? null,
    }).toEqual(c.esperado);
  });
});
