"use client";

/**
 * Calculadoras de totales de la ficha de partido (DISENO §3.4) en acordeón: Goles, Córners,
 * Tarjetas, Ambos marcan y Otros totales. Cada fila cerrada ya enseña la línea por defecto, la
 * p del modelo y la cuota justa; al abrirla: objetivo (partido / local / visitante), mercado,
 * línea (− +), lado, histórico de la línea en la temporada y la CalculadoraValor reutilizable
 * con «★ Seguir línea» (tipo_objetivo 'equipo' o 'partido').
 */
import { useId, useMemo, useState } from "react";
import { CalculadoraValor, type FactorModelo, type PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import { CarrilChips, Panel, Segmented, Stepper, cx } from "@/components/ui";
import { IconoChevronAbajo } from "@/components/ui/Iconos";
import type { EquipoMini } from "@/lib/data/ficha";
import { estimarEquipo, estimarPartido, type Estimacion } from "@/lib/engine/modelo";
import { hitRate, rachaVsRealidad, valorFilaEquipo, type HitRate } from "@/lib/engine/ventanas";
import { formatCuota, formatLineaMercado, formatNumero, formatPct, formatRecord } from "@/lib/format";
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

interface Familia {
  clave: string;
  titulo: string;
  partido: MercadoPartido[];
  equipo: MercadoEquipo[];
}

/** Familias del acordeón (las cuatro del spec primero). */
const FAMILIAS: Familia[] = [
  { clave: "goles", titulo: "Goles", partido: ["goles_total", "goles_1p_total"], equipo: ["goles", "goles_1p"] },
  { clave: "corners", titulo: "Córners", partido: ["corners_total"], equipo: ["corners"] },
  { clave: "tarjetas", titulo: "Tarjetas", partido: ["tarjetas_total"], equipo: ["tarjetas"] },
  { clave: "btts", titulo: "Ambos marcan", partido: ["btts"], equipo: [] },
  { clave: "otros", titulo: "Tiros y faltas", partido: ["remates_total", "faltas_total"], equipo: ["remates", "remates_puerta", "faltas_cometidas"] },
];

export function lineaDefecto(tipo: "equipo" | "partido", mercado: string): number {
  const l = lineasSugeridas(tipo, mercado);
  return l[Math.floor((l.length - 1) / 2)] ?? 0.5;
}

function etiquetaMercado(obj: Objetivo, m: string): string {
  return obj === "partido" ? ETIQUETAS_MERCADO_PARTIDO[m as MercadoPartido] : ETIQUETAS_MERCADO_EQUIPO[m as MercadoEquipo];
}

/** Etiqueta corta para los chips (sin «(total)»). */
function etiquetaCorta(obj: Objetivo, m: string): string {
  return etiquetaMercado(obj, m).replace(" (total)", "");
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

function estimar(
  props: PropsCalculadorasPartido,
  obj: Objetivo,
  mercado: string,
  linea: number,
  lado: Lado,
): Estimacion<unknown> | null {
  const { temporada, filasLocal, filasVisitante, ligaMedias, totalLocal, totalVisitante } = props;
  try {
    if (obj === "partido") {
      return estimarPartido({
        mercado: mercado as MercadoPartido,
        linea,
        lado,
        local: { temporada, filas: filasLocal, ligaMedias, rivalTemporada: totalVisitante },
        visitante: { temporada, filas: filasVisitante, ligaMedias, rivalTemporada: totalLocal },
      });
    }
    const esLocal = obj === "local";
    return estimarEquipo({
      mercado: mercado as MercadoEquipo,
      linea,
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
}

export function CalculadorasPartido(props: PropsCalculadorasPartido) {
  const [abiertas, setAbiertas] = useState<Set<string>>(() => new Set());
  const alternar = (c: string) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  return (
    <Panel
      titulo="Calculadoras de totales"
      subtitulo="Modelo con la media de la temporada, la forma (U5), el reparto casa/fuera y lo que concede el rival."
      relleno={false}
    >
      <ul className="mt-3 border-t border-line">
        {FAMILIAS.map((f) => (
          <ItemFamilia key={f.clave} familia={f} abierta={abiertas.has(f.clave)} onAlternar={() => alternar(f.clave)} {...props} />
        ))}
      </ul>
      <p className="px-4 py-3 text-small text-t3 lg:px-5">
        Totales: suma de ambos equipos. «Ambos marcan» = P(marca el local) × P(marca el visitante). Estimación estadística, no garantía · +18.
      </p>
    </Panel>
  );
}

function ItemFamilia({
  familia,
  abierta,
  onAlternar,
  ...props
}: PropsCalculadorasPartido & { familia: Familia; abierta: boolean; onAlternar: () => void }) {
  const id = useId();
  const mercado0 = familia.partido[0];
  const linea0 = mercado0 === "btts" ? LINEA_BTTS : lineaDefecto("partido", mercado0);
  const resumen = useMemo(
    () => estimar(props, "partido", mercado0, linea0, "mas"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mercado0, linea0, props.filasLocal, props.filasVisitante, props.ligaMedias, props.totalLocal, props.totalVisitante, props.temporada],
  );
  const p = resumen?.p ?? null;
  return (
    <li className="border-b border-line">
      <h3>
        <button
          type="button"
          id={`${id}-boton`}
          aria-expanded={abierta}
          aria-controls={`${id}-panel`}
          onClick={onAlternar}
          className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-120 hover:bg-s2 lg:px-5"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-heading text-t1">{familia.titulo}</span>
            <span className="block truncate text-small text-t3">
              {formatLineaMercado(mercado0, linea0, "mas")} · partido
            </span>
          </span>
          <span className="flex shrink-0 items-baseline gap-4" data-num>
            <span className="flex flex-col items-end">
              <span className="text-data-md text-t1">{formatPct(p, 1)}</span>
              <span className="text-label text-t3">p modelo</span>
            </span>
            <span className="hidden flex-col items-end sm:flex">
              <span className="text-data-md text-t1">{p ? formatCuota(1 / p) : "—"}</span>
              <span className="text-label text-t3">Justa</span>
            </span>
          </span>
          <IconoChevronAbajo
            width={18}
            height={18}
            className={cx("shrink-0 text-t3 transition-transform duration-180", abierta && "rotate-180")}
          />
        </button>
      </h3>
      <div id={`${id}-panel`} role="region" aria-labelledby={`${id}-boton`} hidden={!abierta}>
        {abierta ? <CuerpoFamilia familia={familia} {...props} /> : null}
      </div>
    </li>
  );
}

function CuerpoFamilia({ familia, ...props }: PropsCalculadorasPartido & { familia: Familia }) {
  const { partido, local, visitante, filasLocal, filasVisitante } = props;
  const [obj, setObj] = useState<Objetivo>("partido");
  const [mercado, setMercado] = useState<string>(familia.partido[0]);
  const [linea, setLinea] = useState<number>(lineaDefecto("partido", familia.partido[0]));
  const [lado, setLado] = useState<Lado>("mas");

  const tipo = obj === "partido" ? "partido" : "equipo";
  const esBtts = mercado === "btts";
  const equipo = obj === "local" ? local : obj === "visitante" ? visitante : null;
  const lineaEf = esBtts ? LINEA_BTTS : linea;
  const mercados: string[] = obj === "partido" ? familia.partido : familia.equipo;

  function cambiarObjetivo(o: Objetivo) {
    setObj(o);
    const t = o === "partido" ? "partido" : "equipo";
    const i = Math.max(0, (obj === "partido" ? familia.partido : familia.equipo).indexOf(mercado as never));
    const lista: string[] = t === "partido" ? familia.partido : familia.equipo;
    const equivalente = lista[Math.min(i, lista.length - 1)] ?? lista[0];
    setMercado(equivalente);
    setLinea(lineaDefecto(t, equivalente));
  }

  function cambiarMercado(m: string) {
    setMercado(m);
    setLinea(lineaDefecto(tipo, m));
    if (m === "btts") setLado("mas");
  }

  const estimacion = useMemo(
    () => estimar(props, obj, mercado, lineaEf, lado),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [obj, mercado, lineaEf, lado, props.temporada, props.filasLocal, props.filasVisitante, props.ligaMedias, props.totalLocal, props.totalVisitante],
  );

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
        { titulo: `${local.nombre} en casa`, hit: hitDe(filasLocal, mercado, lineaEf, lado, true), color: "bg-local" },
        { titulo: `${visitante.nombre} fuera`, hit: hitDe(filasVisitante, mercado, lineaEf, lado, false), color: "bg-visit" },
      ];
    }
    const filas = obj === "local" ? filasLocal : filasVisitante;
    const color = obj === "local" ? "bg-local" : "bg-visit";
    return [
      { titulo: obj === "local" ? "En casa" : "Fuera", hit: hitDe(filas, mercado, lineaEf, lado, obj === "local"), color },
      { titulo: "Temporada", hit: hitDe(filas, mercado, lineaEf, lado, null), color },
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
  const conEquipo = familia.equipo.length > 0;

  return (
    <div className="grid items-start gap-4 px-4 pt-1 pb-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6 lg:px-5 [&>*]:min-w-0">
      <div className="space-y-4">
        {conEquipo ? (
          <Segmented<Objetivo>
            etiqueta="Objetivo"
            mostrarEtiqueta
            bloque
            opciones={[
              { clave: "partido", etiqueta: "Total partido" },
              { clave: "local", etiqueta: local.nombre_corto || local.nombre, title: local.nombre },
              { clave: "visitante", etiqueta: visitante.nombre_corto || visitante.nombre, title: visitante.nombre },
            ]}
            valor={obj}
            onCambio={cambiarObjetivo}
          />
        ) : null}
        {mercados.length > 1 ? (
          <CarrilChips<string>
            etiqueta="Mercado"
            mostrarEtiqueta
            tamano="sm"
            opciones={mercados.map((m) => ({ clave: m, etiqueta: etiquetaCorta(obj, m) }))}
            valor={mercado}
            onCambio={cambiarMercado}
          />
        ) : null}
        <div className="flex flex-wrap items-end gap-3">
          {esBtts ? null : (
            <Stepper valor={linea} min={0.5} max={60.5} onCambio={setLinea} etiqueta="Línea" mostrarEtiqueta textoValor={lineaTxt} />
          )}
          <Segmented<Lado>
            etiqueta={esBtts ? "Ambos marcan" : "Lado"}
            mostrarEtiqueta
            opciones={[
              { clave: "mas", etiqueta: esBtts ? "Sí" : "Más" },
              { clave: "menos", etiqueta: esBtts ? "No" : "Menos" },
            ]}
            valor={lado}
            onCambio={setLado}
          />
        </div>
        <div>
          <p className="mb-2 text-label text-t3">Histórico de la línea · temporada</p>
          <dl className="grid grid-cols-2 gap-px overflow-clip rounded-ctl border border-line bg-line">
            {historico.map((h) => (
              <div key={h.titulo} className="min-w-0 bg-s1 px-3 py-2.5">
                <dt className="flex min-w-0 items-center gap-1.5 text-small text-t2">
                  <span className={cx("size-2 shrink-0 rounded-[2px]", h.color)} aria-hidden="true" />
                  <span className="truncate">{h.titulo}</span>
                </dt>
                <dd className="mt-1 flex items-baseline gap-2" data-num>
                  <span
                    className={cx(
                      "text-data-lg",
                      h.hit.tasa === null ? "text-t3" : h.hit.tasa >= 0.6 ? "text-pos" : h.hit.tasa <= 0.4 ? "text-neg" : "text-t1",
                    )}
                  >
                    {formatPct(h.hit.tasa, 0)}
                  </span>
                  <span className="text-small text-t3">{formatRecord(h.hit.aciertos, h.hit.total)}</span>
                </dd>
                <dd className="mt-2 h-1 overflow-hidden rounded-full bg-s3" aria-hidden="true">
                  <span
                    className={cx("block h-full rounded-full", h.hit.tasa !== null && h.hit.tasa <= 0.4 ? "bg-neg-fill" : "bg-pos-fill")}
                    style={{ width: `${(h.hit.tasa ?? 0) * 100}%` }}
                  />
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-1.5 text-small text-t3">
            {etiqueta} · {lineaTxt} · partidos de liga anteriores a este.
          </p>
        </div>
      </div>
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
