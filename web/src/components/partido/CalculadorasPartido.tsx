"use client";

/**
 * Calculadoras de mercados de equipo y de partido de la ficha de partido: objetivo
 * (partido / local / visitante), mercado, línea (− +), lado, histórico de la línea en la
 * temporada (local en casa / visitante fuera) y la calculadora de valor reutilizable con
 * «★ Seguir línea» (tipo_objetivo 'equipo' o 'partido').
 */
import { useMemo, useState } from "react";
import { CalculadoraValor, type FactorModelo, type PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import { cx, Tarjeta } from "@/components/ui/basicos";
import { Segmentado, StepperLinea } from "@/components/ui/controles";
import type { EquipoMini } from "@/lib/data/ficha";
import { estimarEquipo, estimarPartido, type Estimacion } from "@/lib/engine/modelo";
import { hitRate, rachaVsRealidad, valorFilaEquipo, type HitRate } from "@/lib/engine/ventanas";
import { formatLineaMercado, formatNumero, formatPct, formatRecord } from "@/lib/format";
import {
  ETIQUETAS_MERCADO_EQUIPO,
  ETIQUETAS_MERCADO_PARTIDO,
  LINEA_BTTS,
  lineasSugeridas,
  type MercadoEquipo,
  type MercadoPartido,
} from "@/lib/mercados";
import type { Lado, StatsEquipoPartido, VEquipoTemporada, VLigaMedias } from "@/lib/types";

type Objetivo = "partido" | "local" | "visitante";

/** Orden de mercados en el selector (los pedidos por el spec primero). */
const ORDEN_PARTIDO: MercadoPartido[] = [
  "goles_total",
  "corners_total",
  "tarjetas_total",
  "btts",
  "goles_1p_total",
  "remates_total",
  "faltas_total",
];
const ORDEN_EQUIPO: MercadoEquipo[] = ["goles", "corners", "tarjetas", "goles_1p", "remates", "remates_puerta", "faltas_cometidas"];

export function lineaDefecto(tipo: "equipo" | "partido", mercado: string): number {
  const l = lineasSugeridas(tipo, mercado);
  return l[Math.floor((l.length - 1) / 2)] ?? 0.5;
}

function etiquetaMercado(obj: Objetivo, m: string): string {
  return obj === "partido" ? ETIQUETAS_MERCADO_PARTIDO[m as MercadoPartido] : ETIQUETAS_MERCADO_EQUIPO[m as MercadoEquipo];
}

export interface PropsCalculadorasPartido {
  partido: PartidoCalculadora;
  temporada: string;
  local: EquipoMini;
  visitante: EquipoMini;
  filasLocal: StatsEquipoPartido[];
  filasVisitante: StatsEquipoPartido[];
  ligaMedias: VLigaMedias[];
  totalLocal: VEquipoTemporada | null;
  totalVisitante: VEquipoTemporada | null;
}

function hitDe(filas: readonly StatsEquipoPartido[], mercado: string, linea: number, lado: Lado, esLocal: boolean | null): HitRate {
  const vs = filas.filter((f) => esLocal === null || f.es_local === esLocal).map((f) => valorFilaEquipo(f, mercado));
  return hitRate(vs, linea, lado);
}

export function CalculadorasPartido(props: PropsCalculadorasPartido) {
  const { partido, temporada, local, visitante, filasLocal, filasVisitante, ligaMedias, totalLocal, totalVisitante } = props;
  const [obj, setObj] = useState<Objetivo>("partido");
  const [mercado, setMercado] = useState<string>("goles_total");
  const [linea, setLinea] = useState<number>(lineaDefecto("partido", "goles_total"));
  const [lado, setLado] = useState<Lado>("mas");

  const tipo = obj === "partido" ? "partido" : "equipo";
  const esBtts = mercado === "btts";
  const equipo = obj === "local" ? local : obj === "visitante" ? visitante : null;
  const lineaEf = esBtts ? LINEA_BTTS : linea;

  function cambiarObjetivo(o: Objetivo) {
    setObj(o);
    const t = o === "partido" ? "partido" : "equipo";
    // Mismo "concepto" al cambiar de objetivo si existe (goles ↔ goles_total…)
    const equivalente =
      t === "partido"
        ? (ORDEN_PARTIDO.find((m) => m === `${mercado}_total`) ?? "goles_total")
        : (ORDEN_EQUIPO.find((m) => `${m}_total` === mercado || m === mercado) ?? "goles");
    setMercado(equivalente);
    setLinea(lineaDefecto(t, equivalente));
  }

  function cambiarMercado(m: string) {
    setMercado(m);
    setLinea(lineaDefecto(tipo, m));
    if (m === "btts") setLado("mas");
  }

  const estimacion: Estimacion<unknown> | null = useMemo(() => {
    try {
      if (obj === "partido") {
        return estimarPartido({
          mercado: mercado as MercadoPartido,
          linea: lineaEf,
          lado,
          local: { temporada, filas: filasLocal, ligaMedias, rivalTemporada: totalVisitante },
          visitante: { temporada, filas: filasVisitante, ligaMedias, rivalTemporada: totalLocal },
        });
      }
      const esLocal = obj === "local";
      return estimarEquipo({
        mercado: mercado as MercadoEquipo,
        linea: lineaEf,
        lado,
        temporada,
        filas: esLocal ? filasLocal : filasVisitante,
        esLocal,
        ligaMedias,
        rivalTemporada: esLocal ? totalVisitante : totalLocal,
      });
    } catch {
      return null;
    }
  }, [obj, mercado, lineaEf, lado, temporada, filasLocal, filasVisitante, ligaMedias, totalLocal, totalVisitante]);

  const factores: FactorModelo[] = useMemo(() => {
    if (!estimacion) return [];
    const n2 = (v: number | null | undefined) => formatNumero(v ?? null, 2);
    const f = estimacion.factores as Record<string, unknown>;
    if (obj === "partido") {
      const x = estimacion.factores as ReturnType<typeof estimarPartido>["factores"];
      const base: FactorModelo[] = [
        { etiqueta: `μ ${local.nombre}`, valor: n2(x.mu_local), ayuda: "Media esperada del local (en casa, ajustada por rival)" },
        { etiqueta: `μ ${visitante.nombre}`, valor: n2(x.mu_visitante), ayuda: "Media esperada del visitante (fuera, ajustada por rival)" },
        { etiqueta: "Factor rival local", valor: `×${n2(x.local.f_rival)}` },
        { etiqueta: "Factor rival visitante", valor: `×${n2(x.visitante.f_rival)}` },
      ];
      if (esBtts) {
        base.push({ etiqueta: "P(marca el local)", valor: formatPct(x.p_local_marca, 0) });
        base.push({ etiqueta: "P(marca el visitante)", valor: formatPct(x.p_visitante_marca, 0) });
      } else {
        base.push({ etiqueta: "Media esperada total (μ)", valor: n2(estimacion.mu) });
        base.push({
          etiqueta: "Distribución",
          valor: estimacion.distribucion.tipo === "binomial_negativa" ? `Binomial neg. (φ ${n2(estimacion.distribucion.phi)})` : "Poisson",
        });
      }
      return base;
    }
    const x = f as unknown as ReturnType<typeof estimarEquipo>["factores"];
    return [
      { etiqueta: "Media temporada", valor: n2(x.media_temporada) },
      { etiqueta: "Media últimos 5", valor: n2(x.media_reciente) },
      { etiqueta: "Peso de la temporada", valor: formatPct(x.peso_temporada, 0), ayuda: "w = n/(n+8)" },
      { etiqueta: "Media de la liga", valor: n2(x.media_liga), ayuda: "Prior de 5 partidos" },
      { etiqueta: "Media final", valor: n2(x.media_final) },
      { etiqueta: obj === "local" ? "Factor local" : "Factor visitante", valor: `×${n2(x.f_local_visitante)}` },
      {
        etiqueta: "Factor rival",
        valor: `×${n2(x.f_rival)}`,
        ayuda: x.rival.bruto !== null ? `Rival ${n2(x.rival.media_rival)} vs liga ${n2(x.rival.media_liga)}` : "Sin datos del rival",
      },
      { etiqueta: "Media esperada (μ)", valor: n2(estimacion.mu) },
      {
        etiqueta: "Distribución",
        valor: estimacion.distribucion.tipo === "binomial_negativa" ? `Binomial neg. (φ ${n2(estimacion.distribucion.phi)})` : "Poisson",
      },
    ];
  }, [estimacion, obj, esBtts, local.nombre, visitante.nombre]);

  // Histórico de la línea en la temporada (antes del partido).
  const historico = useMemo(() => {
    if (obj === "partido") {
      return [
        { titulo: `${local.nombre} en casa`, hit: hitDe(filasLocal, mercado, lineaEf, lado, true) },
        { titulo: `${visitante.nombre} fuera`, hit: hitDe(filasVisitante, mercado, lineaEf, lado, false) },
      ];
    }
    const filas = obj === "local" ? filasLocal : filasVisitante;
    return [
      { titulo: obj === "local" ? "En casa" : "Fuera", hit: hitDe(filas, mercado, lineaEf, lado, obj === "local") },
      { titulo: "Temporada", hit: hitDe(filas, mercado, lineaEf, lado, null) },
    ];
  }, [obj, mercado, lineaEf, lado, filasLocal, filasVisitante, local.nombre, visitante.nombre]);

  const racha = useMemo(() => {
    if (obj === "partido") return null;
    const filas = obj === "local" ? filasLocal : filasVisitante;
    return rachaVsRealidad(
      filas.map((f) => valorFilaEquipo(f, mercado)),
      lineaEf,
      lado,
    );
  }, [obj, mercado, lineaEf, lado, filasLocal, filasVisitante]);

  const etiqueta = etiquetaMercado(obj, mercado);
  const lineaTxt = formatLineaMercado(mercado, lineaEf, lado);
  const sujeto = equipo ? equipo.nombre : `${local.nombre} – ${visitante.nombre}`;
  const mercados = obj === "partido" ? ORDEN_PARTIDO : ORDEN_EQUIPO;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] [&>*]:min-w-0">
      <Tarjeta className="min-w-0 space-y-3 p-4" as="div">
        <h3 className="text-sm font-semibold text-texto">Mercados de equipo y de partido</h3>
        <Segmentado<Objetivo>
          etiqueta="Objetivo"
          ocultarEtiqueta={false}
          tamano="sm"
          opciones={[
            { clave: "partido", etiqueta: "Partido (total)" },
            { clave: "local", etiqueta: local.nombre },
            { clave: "visitante", etiqueta: visitante.nombre },
          ]}
          valor={obj}
          onCambio={cambiarObjetivo}
        />
        <Segmentado<string>
          etiqueta="Mercado"
          desplazable
          opciones={mercados.map((m) => ({ clave: m, etiqueta: etiquetaMercado(obj, m) }))}
          valor={mercado}
          onCambio={cambiarMercado}
        />
        <div className="flex flex-wrap items-end gap-3">
          {esBtts ? null : <StepperLinea valor={linea} min={0.5} max={60.5} onCambio={setLinea} />}
          <Segmentado<Lado>
            etiqueta={esBtts ? "Ambos marcan" : "Lado"}
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "mas", etiqueta: esBtts ? "Sí" : "Más" },
              { clave: "menos", etiqueta: esBtts ? "No" : "Menos" },
            ]}
            valor={lado}
            onCambio={setLado}
          />
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-texto-3">
            Histórico de {etiqueta.toLowerCase()} · {lineaTxt} (temporada, antes del partido)
          </p>
          <dl className="grid grid-cols-2 gap-2">
            {historico.map((h) => (
              <div key={h.titulo} className="min-w-0 rounded-lg border border-borde p-2.5">
                <dt className="truncate text-xs text-texto-3">{h.titulo}</dt>
                <dd className="num mt-0.5 flex items-baseline gap-1.5">
                  <span
                    className={cx(
                      "text-lg font-semibold",
                      h.hit.tasa === null
                        ? "text-texto-3"
                        : h.hit.tasa >= 0.6
                          ? "text-verde"
                          : h.hit.tasa <= 0.4
                            ? "text-rojo"
                            : "text-texto",
                    )}
                  >
                    {formatPct(h.hit.tasa, 0)}
                  </span>
                  <span className="text-xs text-texto-3">{formatRecord(h.hit.aciertos, h.hit.total)}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-[11px] leading-relaxed text-texto-3">
          El modelo usa la media de la temporada mezclada con la forma (U5), encogida hacia la media de la liga, con el reparto casa/fuera y
          lo que concede el rival. Totales: suma de ambos equipos; «Ambos marcan» = P(local marca) × P(visitante marca).
        </p>
      </Tarjeta>
      <CalculadoraValor
        key={`${obj}|${mercado}|${lineaEf}|${lado}`}
        titulo={`${sujeto} · ${etiqueta} · ${lineaTxt}`}
        estimacion={
          estimacion
            ? { p: estimacion.p, p_mas: estimacion.p_mas, p_menos: estimacion.p_menos, muestra: estimacion.muestra, avisos: estimacion.avisos }
            : null
        }
        factores={factores}
        racha={racha}
        objetivo={{
          tipo_objetivo: tipo,
          equipo_id: equipo?.id ?? null,
          jugador_id: null,
          mercado,
          linea: lineaEf,
          lado,
        }}
        partido={partido}
        contextoTitulo={`${sujeto} · ${etiqueta} · ${lineaTxt}`}
      />
    </div>
  );
}
