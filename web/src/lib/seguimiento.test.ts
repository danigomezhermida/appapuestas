import { describe, expect, it } from "vitest";
import {
  beneficioLinea,
  calcularKpis,
  contextoReconstruido,
  CABECERA_CSV,
  estadoOnceJugador,
  filtrarLineas,
  lineasACsv,
  ordenarLineasPartido,
  stakeEurLinea,
} from "./seguimiento";
import type { LineaSeguida } from "./storage/lineas";

let n = 0;
function linea(p: Partial<LineaSeguida> = {}): LineaSeguida {
  n++;
  return {
    client_id: `c${n}`,
    modo: "partido",
    partido_id: 1,
    tipo_objetivo: "jugador",
    jugador_id: 7,
    equipo_id: null,
    mercado: "remates",
    linea: 1.5,
    lado: "mas",
    p_modelo: 0.6,
    cuota_manual: 2,
    ev_calculado: 0.2,
    stake_u: 1,
    stake_eur: 10,
    nota: null,
    estado: "pendiente",
    valor_real: null,
    resuelta_en: null,
    creado_en: "2026-12-18T10:00:00.000Z",
    actualizado_en: "2026-12-18T10:00:00.000Z",
    contexto: { titulo: "Jugador Uno · Remates · Más de 1,5", subtitulo: "A – B", fecha_utc: "2026-12-19T20:00:00.000Z", liga_id: 1 },
    ...p,
  };
}

describe("importes por línea", () => {
  it("verde = stake·(cuota−1), roja = −stake, anulada = 0", () => {
    expect(beneficioLinea(linea({ estado: "verde", cuota_manual: 2.5, stake_u: 0.5, stake_eur: 5 }), 20)).toEqual({ u: 0.75, eur: 7.5 });
    expect(beneficioLinea(linea({ estado: "rojo" }), 20)).toEqual({ u: -1, eur: -10 });
    expect(beneficioLinea(linea({ estado: "anulada" }), 20)).toEqual({ u: 0, eur: 0 });
    expect(beneficioLinea(linea({ estado: "pendiente" }), 20)).toBeNull();
    expect(beneficioLinea(linea({ estado: "verde", cuota_manual: null }), 20)).toBeNull();
  });
  it("€: pendientes con la unidad actual, resueltas con el € guardado", () => {
    expect(stakeEurLinea(linea({ stake_u: 0.5, stake_eur: 5 }), 20)).toBe(10);
    expect(stakeEurLinea(linea({ estado: "rojo", stake_u: 0.5, stake_eur: 5 }), 20)).toBe(5);
    expect(stakeEurLinea(linea({ estado: "rojo", stake_u: 0.5, stake_eur: null }), 20)).toBe(10);
    expect(stakeEurLinea(linea({ stake_u: null }), 20)).toBeNull();
  });
});

describe("calcularKpis", () => {
  const lineas = [
    linea({ estado: "verde", cuota_manual: 2, stake_u: 1, stake_eur: 10 }),
    linea({ estado: "verde", cuota_manual: 1.8, stake_u: 0.5, stake_eur: 5 }),
    linea({ estado: "rojo", cuota_manual: 2.2, stake_u: 1, stake_eur: 10 }),
    linea({ estado: "rojo", cuota_manual: null, stake_u: null, stake_eur: null }), // sin cuota: no cuenta
    linea({ estado: "anulada", cuota_manual: 1.9, stake_u: 1, stake_eur: 10 }),
    linea({ estado: "pendiente", cuota_manual: 2, stake_u: 0.25, stake_eur: 2.5 }),
    linea({ estado: "pendiente", modo: "radar", cuota_manual: null, stake_u: null }),
  ];
  it("cuentas, apostado, beneficio y yield sólo con cuota + stake", () => {
    const k = calcularKpis(lineas, 20);
    expect([k.pendientes, k.verdes, k.rojas, k.anuladas, k.total]).toEqual([2, 2, 2, 1, 7]);
    expect(k.conApuesta).toBe(3);
    expect(k.apostado_u).toBe(2.5);
    expect(k.apostado_eur).toBe(25);
    // +1 + 0.4 − 1 = 0.4u ; +10 + 4 − 10 = 4 €
    expect(k.beneficio_u).toBe(0.4);
    expect(k.beneficio_eur).toBe(4);
    expect(k.yield).toBeCloseTo(0.16);
    expect(k.pendiente_u).toBe(0.25);
    expect(k.pendiente_eur).toBe(5); // con la unidad actual (20 €)
  });
  it("sin apuestas resueltas el yield es null", () => {
    expect(calcularKpis([linea()], 10).yield).toBeNull();
    expect(calcularKpis([], 10).total).toBe(0);
  });
});

describe("filtros y orden", () => {
  const a = linea({
    estado: "verde",
    resuelta_en: "2026-12-10T00:00:00Z",
    tipo_objetivo: "equipo",
    mercado: "corners",
    contexto: { titulo: "Equipo Águila · Córners" },
  });
  const b = linea({ estado: "pendiente", contexto: { titulo: "Pérez · Remates", fecha_utc: "2026-12-20T20:00:00Z" }, nota: "lluvia" });
  const c = linea({ estado: "pendiente", contexto: { titulo: "Otro · Remates", fecha_utc: "2026-12-19T18:00:00Z" } });
  const d = linea({ estado: "rojo", resuelta_en: "2026-12-12T00:00:00Z" });
  it("estado, objetivo y texto sin acentos", () => {
    expect(filtrarLineas([a, b, c, d], { estado: "pendiente", objetivo: "todos", texto: "" })).toEqual([b, c]);
    expect(filtrarLineas([a, b, c, d], { estado: "todos", objetivo: "equipo", texto: "" })).toEqual([a]);
    expect(filtrarLineas([a, b, c, d], { estado: "todos", objetivo: "todos", texto: "aguila" })).toEqual([a]);
    expect(filtrarLineas([a, b, c, d], { estado: "todos", objetivo: "todos", texto: "LLUVIA" })).toEqual([b]);
  });
  it("pendientes por hora de inicio y luego resueltas más recientes", () => {
    expect(ordenarLineasPartido([a, b, c, d]).map((x) => x.client_id)).toEqual([c, b, d, a].map((x) => x.client_id));
  });
});

describe("estadoOnceJugador", () => {
  const onces = [
    { equipo_id: 10, jugador_id: 1, es_titular: true, tipo: "oficial" as const },
    { equipo_id: 10, jugador_id: 2, es_titular: false, tipo: "oficial" as const },
    { equipo_id: 20, jugador_id: 3, es_titular: true, tipo: "previsto" as const },
  ];
  it("oficial/previsto, titular/suplente, no convocado y sin once", () => {
    expect(estadoOnceJugador(onces, 1, 10)).toBe("oficial_titular");
    expect(estadoOnceJugador(onces, 2, 10)).toBe("oficial_suplente");
    expect(estadoOnceJugador(onces, 3, 20)).toBe("previsto_titular");
    expect(estadoOnceJugador(onces, 9, 10)).toBe("no_convocado");
    expect(estadoOnceJugador(onces, 9, 20)).toBe("fuera_previsto");
    expect(estadoOnceJugador(onces, 9, 30)).toBe("sin_once");
    expect(estadoOnceJugador([], 1, 10)).toBe("sin_once");
  });
});

describe("CSV", () => {
  it("BOM, separador «;», coma decimal y celdas escapadas", () => {
    const csv = lineasACsv(
      [
        linea({
          estado: "verde",
          cuota_manual: 2.1,
          stake_u: 0.5,
          stake_eur: 5,
          valor_real: 3,
          nota: '=HYPERLINK("x");peligro',
          contexto: { titulo: 'Jugador "Uno"' },
        }),
      ],
      10,
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const [cab, fila] = csv.slice(1).trimEnd().split("\r\n");
    expect(cab.split(";")).toEqual([...CABECERA_CSV]);
    expect(fila).toContain(";2,10;");
    expect(fila).toContain(";0,50;5,00;Verde;3,0;0,55;5,50;");
    expect(fila).toContain('"Jugador ""Uno"""');
    // fórmula neutralizada y entrecomillada por contener «;»
    expect(fila.endsWith(`"'=HYPERLINK(""x"");peligro"`)).toBe(true);
  });
});

describe("contextoReconstruido (líneas descargadas de la cuenta)", () => {
  const base = {
    client_id: "x",
    modo: "partido" as const,
    partido_id: 1,
    tipo_objetivo: "jugador" as const,
    jugador_id: 2,
    equipo_id: null,
    mercado: "remates",
    linea: 1.5,
    lado: "mas" as const,
    p_modelo: null,
    cuota_manual: null,
    ev_calculado: null,
    stake_u: null,
    stake_eur: null,
    nota: null,
    estado: "pendiente" as const,
    valor_real: null,
    resuelta_en: null,
    creado_en: "2026-12-01T00:00:00Z",
    actualizado_en: "2026-12-01T00:00:00Z",
    contexto: null,
  };
  const vivo = { sujeto: "Ana Pérez", partido: { fecha_utc: "2026-12-02T20:00:00Z", local: { nombre: "A" }, visitante: { nombre: "B" } } };

  it("construye título, partido y fecha con el formato de la calculadora", () => {
    expect(contextoReconstruido(base, vivo)).toEqual({
      titulo: "Ana Pérez · Remates · Más de 1,5",
      subtitulo: "A – B",
      fecha_utc: "2026-12-02T20:00:00Z",
      liga_id: null,
    });
  });

  it("en radar no fija partido ni fecha; BTTS usa Sí/No", () => {
    const r = contextoReconstruido({ ...base, modo: "radar", tipo_objetivo: "partido", mercado: "btts", linea: 0.5 }, { ...vivo, sujeto: "A – B" });
    expect(r).toEqual({ titulo: "A – B · Ambos marcan · Sí", subtitulo: "Radar fijo", fecha_utc: null, liga_id: null });
  });

  it("no toca líneas con contexto ni inventa sin nombre", () => {
    expect(contextoReconstruido({ ...base, contexto: { titulo: "ya" } }, vivo)).toBeNull();
    expect(contextoReconstruido(base, { sujeto: null, partido: null })).toBeNull();
    expect(contextoReconstruido(base, undefined)).toBeNull();
  });
});
