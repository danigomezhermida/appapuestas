"use client";

/**
 * Parte interactiva de la ficha de equipo: mismos patrones que la ficha de jugador (DISENO §3.3)
 * para mercados de equipo y totales del próximo partido. Pestañas de mercado → gráfico con línea
 * móvil (− +, arrastre en PC) y filtros pegados → Racha vs Realidad; a la derecha (PC) o tras el
 * gráfico (móvil) la calculadora de valor y el contexto del rival. Barra fija de valor en móvil.
 * Los filtros se reflejan en la URL con history.replaceState.
 */
import { useMemo, useState } from "react";
import { ColumnaLateral } from "@/components/jugador/ColumnaLateral";
import { GraficoPartidos, LeyendaGrafico } from "@/components/jugador/GraficoPartidos";
import { ChipMuestra, DatoGrafico, PanelGrafico } from "@/components/jugador/PanelGrafico";
import { RachaRealidad } from "@/components/jugador/RachaRealidad";
import { TablaPartidosGrafico } from "@/components/jugador/TablaPartidosGrafico";
import { Segmented, Stepper, Tabs } from "@/components/ui";
import { BarraValorMovil } from "@/components/valor/BarraValorMovil";
import { CalculadoraValor, type FactorModelo } from "@/components/valor/CalculadoraValor";
import type { DatosEquipo } from "@/lib/data/equipo";
import { estimarEquipo, estimarPartido } from "@/lib/engine/modelo";
import { probabilidadPush } from "@/lib/engine/valor";
import {
  ALCANCES,
  CONDICIONES,
  filtrarPorAlcance,
  hayCompeticionesNoLiga,
  hitRate,
  promedio,
  rachaVsRealidad,
  valorFilaEquipo,
  type AlcanceCompeticion,
  type FiltroCondicion,
} from "@/lib/engine/ventanas";
import {
  lineaDefectoEquipo,
  MERCADOS_GRAFICO_EQUIPO,
  resumenSerieEquipo,
  serializarFiltrosEquipo,
  serieEquipo,
  tipoMercadoGrafico,
  VENTANAS_EQUIPO,
  type FiltrosEquipoFicha,
  type MercadoGraficoEquipo,
  type VentanaEquipo,
} from "@/lib/equipo";
import type { RachaFicha } from "@/lib/ficha";
import { formatLineaMercado, formatNumero, formatNumeroCompacto, formatPct, formatRecord } from "@/lib/format";
import type { MercadoEquipo, MercadoPartido } from "@/lib/mercados";
import { etiquetaTemporada } from "@/lib/temporada";
import type { Lado } from "@/lib/types";
import { ContextoRivalEquipo } from "./ContextoRivalEquipo";

type Props = Pick<
  DatosEquipo,
  | "equipo"
  | "temporadaActual"
  | "temporadaAnterior"
  | "filas"
  | "ligaMedias"
  | "temporadaVistas"
  | "proximo"
  | "equipos"
  | "tiposCompeticion"
>;

const ALCANCE_CORTO: Record<AlcanceCompeticion, string> = { liga: "Liga", club: "Club", todo: "Todo" };
const ID_CALC = "calculadora";

export function FichaEquipoInteractiva({ datos, inicial }: { datos: Props; inicial: FiltrosEquipoFicha }) {
  const [f, setF] = useState<FiltrosEquipoFicha>(inicial);
  const [cuota, setCuota] = useState("");
  const { equipo, temporadaActual, proximo } = datos;

  function cambiar(c: Partial<FiltrosEquipoFicha>) {
    const sig = { ...f, ...c };
    if (c.mercado && c.mercado !== f.mercado && c.linea === undefined) sig.linea = lineaDefectoEquipo(c.mercado);
    if (sig.mercado === "btts") sig.linea = 0.5;
    if (sig.mercado !== f.mercado || sig.linea !== f.linea || sig.lado !== f.lado) setCuota("");
    setF(sig);
    const qs = serializarFiltrosEquipo(sig);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
  }

  const def = MERCADOS_GRAFICO_EQUIPO.find((m) => m.clave === f.mercado)!;
  const tipo = tipoMercadoGrafico(f.mercado);
  const esBtts = f.mercado === "btts";
  const lineaTxt = formatLineaMercado(f.mercado, f.linea, f.lado);
  const anterior = f.ventana === "temporada_anterior";
  const temporadaVista = anterior ? datos.temporadaAnterior : temporadaActual;

  const tipos = datos.tiposCompeticion;
  const puntos = useMemo(() => serieEquipo(datos.filas, f, temporadaActual, tipos), [datos.filas, f, temporadaActual, tipos]);
  const resumen = useMemo(() => resumenSerieEquipo(puntos, f.linea, f.lado), [puntos, f.linea, f.lado]);
  const alcanceTxt = ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta.toLowerCase() ?? "solo liga";
  const sinOtrasCompeticiones = !hayCompeticionesNoLiga(datos.filas, tipos);

  const filasActual = useMemo(
    () => filtrarPorAlcance(datos.filas, f.alcance, tipos).filter((x) => x.temporada === temporadaActual),
    [datos.filas, f.alcance, tipos, temporadaActual],
  );
  const total = datos.temporadaVistas.find((v) => v.condicion === "total") ?? null;

  const estimacion = useMemo(() => {
    try {
      if (tipo === "equipo") {
        return estimarEquipo({
          mercado: f.mercado as MercadoEquipo,
          linea: f.linea,
          lado: f.lado,
          temporada: temporadaActual,
          filas: filasActual,
          esLocal: proximo ? proximo.es_local : null,
          ligaMedias: datos.ligaMedias,
          rivalTemporada: proximo?.rivalTotal ?? null,
        });
      }
      if (!proximo) return null;
      const propio = { temporada: temporadaActual, filas: filasActual, ligaMedias: datos.ligaMedias, rivalTemporada: proximo.rivalTotal };
      const rival = {
        temporada: temporadaActual,
        filas: filtrarPorAlcance(proximo.filasRival, f.alcance, tipos),
        ligaMedias: datos.ligaMedias,
        rivalTemporada: total,
      };
      return estimarPartido({
        mercado: f.mercado as MercadoPartido,
        linea: f.linea,
        lado: f.lado,
        local: proximo.es_local ? propio : rival,
        visitante: proximo.es_local ? rival : propio,
      });
    } catch {
      return null;
    }
  }, [tipo, f.mercado, f.linea, f.lado, f.alcance, tipos, temporadaActual, filasActual, proximo, datos.ligaMedias, total]);
  const pPush = estimacion ? probabilidadPush(f.linea, estimacion.p_mas, estimacion.p_menos) : 0;

  const factores: FactorModelo[] = useMemo(() => {
    if (!estimacion) return [];
    const n2 = (v: number | null | undefined) => formatNumero(v ?? null, 2);
    const dist: FactorModelo = {
      etiqueta: "Distribución",
      valor:
        estimacion.distribucion.tipo === "binomial_negativa"
          ? `Binomial neg. (φ ${n2(estimacion.distribucion.phi)})`
          : estimacion.distribucion.tipo === "btts"
            ? "P(local marca) × P(visitante marca)"
            : "Poisson",
    };
    if ("media_temporada" in estimacion.factores) {
      const x = estimacion.factores;
      return [
        { etiqueta: "Media temporada", valor: n2(x.media_temporada) },
        { etiqueta: "Media últimos 5", valor: n2(x.media_reciente) },
        { etiqueta: "Media de la liga", valor: n2(x.media_liga) },
        { etiqueta: "Media final", valor: n2(x.media_final) },
        {
          etiqueta: proximo ? (proximo.es_local ? "Factor local" : "Factor visitante") : "Factor local/visitante",
          valor: `×${n2(x.f_local_visitante)}`,
        },
        { etiqueta: "Factor rival", valor: `×${n2(x.f_rival)}` },
        { etiqueta: "Media esperada (μ)", valor: n2(estimacion.mu) },
        dist,
      ];
    }
    const x = estimacion.factores;
    return [
      { etiqueta: "μ local", valor: n2(x.mu_local) },
      { etiqueta: "μ visitante", valor: n2(x.mu_visitante) },
      ...(esBtts
        ? [
            { etiqueta: "P(marca el local)", valor: formatPct(x.p_local_marca, 0) },
            { etiqueta: "P(marca el visitante)", valor: formatPct(x.p_visitante_marca, 0) },
          ]
        : [{ etiqueta: "Media esperada total (μ)", valor: n2(estimacion.mu) }]),
      dist,
    ];
  }, [estimacion, proximo, esBtts]);

  // Racha vs Realidad (temporada actual, misma condición y competición; la ventana no aplica).
  const racha: RachaFicha = useMemo(() => {
    const filasCond = [...filasActual]
      .filter((x) => f.condicion === "todos" || (f.condicion === "casa" ? x.es_local : !x.es_local))
      .sort((a, b) => b.fecha_utc.localeCompare(a.fecha_utc));
    const valores = filasCond.map((x) => valorFilaEquipo(x, f.mercado));
    const r = rachaVsRealidad(valores, f.linea, f.lado);
    const tramo = (etiqueta: "U5" | "U10" | "Temporada", v: (number | null)[]) => ({
      etiqueta,
      hit: hitRate(v, f.linea, f.lado),
      p90: promedio(v),
      partidos: v.length,
    });
    return {
      tramos: [tramo("U5", valores.slice(0, 5)), tramo("U10", valores.slice(0, 10)), tramo("Temporada", valores)],
      racha: r,
      divergencias: valores.length > 0 && valores.length < 5 ? [{ nivel: "info" as const, mensaje: `Muestra corta: ${valores.length} partidos con estos filtros.` }] : [],
    };
  }, [filasActual, f.condicion, f.mercado, f.linea, f.lado]);

  const ventanaTxt = VENTANAS_EQUIPO.find((v) => v.clave === f.ventana)?.etiqueta ?? "";
  const ventanaCorta = anterior ? "Temp. ant." : f.ventana === "temporada" ? "Temp." : ventanaTxt;
  const condTxt = f.condicion === "casa" ? "Casa" : f.condicion === "fuera" ? "Fuera" : null;
  const muestraTxt = [ventanaCorta, condTxt, etiquetaTemporada(temporadaVista), f.alcance !== "liga" ? alcanceTxt : null, tipo === "partido" ? "suma de ambos" : null]
    .filter(Boolean)
    .join(" · ");
  const partidoCalc = proximo
    ? {
        id: proximo.partido_id,
        titulo: `${proximo.local.nombre} – ${proximo.visitante.nombre}`,
        fecha_utc: proximo.fecha_utc,
        liga_id: proximo.liga_id,
        empezado: proximo.empezado,
      }
    : null;
  const sujeto = tipo === "partido" && partidoCalc ? partidoCalc.titulo : equipo.nombre;
  const lineaNum = formatNumeroCompacto(f.linea, 1);
  const resumenCorto = !puntos.length
    ? `Sin partidos con estos filtros en ${etiquetaTemporada(temporadaVista)}.`
    : esBtts
      ? `${ventanaCorta} · ambos marcaron en ${formatRecord(resumen.hit.aciertos, resumen.hit.total)} (${formatPct(resumen.hit.tasa, 0)})`
      : `${ventanaCorta} · ${formatRecord(resumen.hit.aciertos, resumen.hit.total)} ${f.lado === "mas" ? "por encima" : "por debajo"} de ${lineaNum} (${formatPct(resumen.hit.tasa, 0)}) · media ${formatNumero(resumen.media, 2)}`;
  const tituloTemp = `Temporada ${etiquetaTemporada(datos.temporadaAnterior)}`;

  return (
    <div>
      <Tabs<MercadoGraficoEquipo>
        etiqueta="Mercado"
        idPanel="ficha-mercado"
        panelUnico
        items={MERCADOS_GRAFICO_EQUIPO.map((m) => ({ clave: m.clave, etiqueta: m.etiqueta }))}
        valor={f.mercado}
        onCambio={(mercado) => cambiar({ mercado })}
      />

      <div
        id="ficha-mercado"
        role="tabpanel"
        aria-labelledby={`ficha-mercado-tab-${f.mercado}`}
        className="mt-4 grid grid-cols-1 gap-3 lg:mt-6 lg:grid-cols-12 lg:gap-4"
      >
        <PanelGrafico
          className="order-1 lg:col-span-8 lg:row-start-1"
          descripcionId="grafico-equipo"
          titulo={`${def.etiqueta} por partido`}
          muestra={
            <>
              <ChipMuestra title="Muestra usada por el gráfico">{muestraTxt}</ChipMuestra>
              {anterior ? (
                <ChipMuestra aviso title="El gráfico muestra la temporada anterior; no se mezcla con la actual">
                  {tituloTemp}
                </ChipMuestra>
              ) : null}
            </>
          }
          controles={
            esBtts ? (
              <Segmented<Lado>
                etiqueta="Ambos marcan"
                opciones={[
                  { clave: "mas", etiqueta: "Sí" },
                  { clave: "menos", etiqueta: "No" },
                ]}
                valor={f.lado}
                onCambio={(lado) => cambiar({ lado })}
              />
            ) : (
              <>
                <Segmented<Lado>
                  etiqueta="Lado"
                  opciones={[
                    { clave: "mas", etiqueta: "Más" },
                    { clave: "menos", etiqueta: "Menos" },
                  ]}
                  valor={f.lado}
                  onCambio={(lado) => cambiar({ lado })}
                />
                <Stepper
                  etiqueta="Línea"
                  valor={f.linea}
                  min={0.5}
                  max={40.5}
                  paso={1}
                  formato={(v) => formatNumero(v, 1)}
                  textoValor={`${lineaTxt} ${def.etiqueta.toLowerCase()}`}
                  onCambio={(linea) => cambiar({ linea })}
                />
              </>
            )
          }
          hero={
            <div>
              <p className="text-label text-t3">Hit rate · {esBtts ? `Ambos marcan: ${lineaTxt}` : lineaTxt}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-data-hero text-t1">{formatPct(resumen.hit.tasa, 0)}</span>
                <span className="text-data-md text-t3">{formatRecord(resumen.hit.aciertos, resumen.hit.total)}</span>
              </p>
            </div>
          }
          datos={
            <>
              {esBtts ? null : <DatoGrafico etiqueta="Media" valor={formatNumero(resumen.media, 2)} />}
              {f.ventana !== "temporada" && !anterior ? (
                <DatoGrafico
                  etiqueta="Temp."
                  valor={formatPct(racha.tramos[2].hit.tasa, 0)}
                  title={`Temporada ${etiquetaTemporada(temporadaActual)}: ${formatRecord(racha.tramos[2].hit.aciertos, racha.tramos[2].hit.total)}`}
                />
              ) : null}
            </>
          }
          filtros={
            <>
              <Segmented<VentanaEquipo>
                etiqueta="Ventana"
                tamano="sm"
                className="shrink-0"
                opciones={VENTANAS_EQUIPO.map((v) => ({
                  clave: v.clave,
                  etiqueta: v.clave === "temporada_anterior" ? "Temp. ant." : v.clave === "temporada" ? "Temp." : v.etiqueta,
                  title: v.clave === "temporada_anterior" ? tituloTemp : v.clave === "temporada" ? `Temporada ${etiquetaTemporada(temporadaActual)}` : `Últimos ${v.clave.slice(1)} partidos`,
                }))}
                valor={f.ventana}
                onCambio={(ventana) => cambiar({ ventana })}
              />
              <Segmented<FiltroCondicion>
                etiqueta="Condición"
                tamano="sm"
                className="shrink-0"
                opciones={CONDICIONES}
                valor={f.condicion}
                onCambio={(condicion) => cambiar({ condicion })}
              />
              <Segmented<AlcanceCompeticion>
                etiqueta="Competición"
                tamano="sm"
                className="shrink-0"
                opciones={ALCANCES.map((a) => ({ clave: a.clave, etiqueta: ALCANCE_CORTO[a.clave], title: a.etiqueta }))}
                valor={f.alcance}
                onCambio={(alcance) => cambiar({ alcance })}
              />
            </>
          }
          avisoFiltros={
            f.alcance !== "liga" && sinOtrasCompeticiones ? (
              <p className="text-small text-t3">Solo hay partidos de liga cargados: «{ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta}» muestra lo mismo que «Solo liga».</p>
            ) : null
          }
          grafico={
            <GraficoPartidos
              puntos={puntos}
              equipos={datos.equipos}
              linea={f.linea}
              lado={f.lado}
              etiquetaMercado={def.etiqueta}
              minutos={false}
              binario={esBtts}
              lineaMin={0.5}
              lineaMax={40.5}
              onCambioLinea={esBtts ? undefined : (linea) => cambiar({ linea })}
              vacio={anterior ? { titulo: `Sin partidos en ${etiquetaTemporada(temporadaVista)}`, texto: "No hay datos de liga de esa temporada con estos filtros." } : undefined}
            />
          }
          resumen={resumenCorto}
          pie={
            <>
              <LeyendaGrafico minutos={false} lado={f.lado} />
              <TablaPartidosGrafico
                puntos={puntos}
                equipos={datos.equipos}
                etiquetaMercado={def.etiqueta}
                minutos={false}
                binario={esBtts}
                descripcion={`${def.etiqueta} por partido de ${equipo.nombre} (${ventanaTxt}, ${etiquetaTemporada(temporadaVista)})`}
              />
            </>
          }
        />

        <ColumnaLateral className="lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1">
          <CalculadoraValor
            key={`${f.mercado}|${f.linea}|${f.lado}`}
            id={ID_CALC}
            className="order-2"
            titulo={`${tipo === "partido" ? "Total del partido · " : ""}${def.etiqueta} · ${lineaTxt}`}
            estimacion={
              estimacion
                ? { p: estimacion.p, p_mas: estimacion.p_mas, p_menos: estimacion.p_menos, muestra: estimacion.muestra, avisos: estimacion.avisos }
                : null
            }
            factores={factores}
            racha={tipo === "equipo" ? racha.racha : null}
            objetivo={{
              tipo_objetivo: tipo,
              equipo_id: tipo === "equipo" ? equipo.id : null,
              jugador_id: null,
              mercado: f.mercado,
              linea: f.linea,
              lado: f.lado,
            }}
            partido={partidoCalc}
            contextoTitulo={`${sujeto} · ${def.etiqueta} · ${lineaTxt}`}
            cuota={cuota}
            onCuota={setCuota}
            avisoTemporada={anterior ? `El gráfico muestra la ${tituloTemp.toLowerCase()}; la estimación usa ${etiquetaTemporada(temporadaActual)}.` : null}
          />
          <ContextoRivalEquipo
            className="order-4"
            proximo={proximo}
            mercado={tipo === "equipo" ? (f.mercado as MercadoEquipo) : null}
            mercadoEtiqueta={def.etiqueta}
            ligaMedias={datos.ligaMedias}
          />
        </ColumnaLateral>

        <RachaRealidad
          className="order-3 lg:col-span-8 lg:row-start-2"
          racha={racha}
          etiquetaP90="Media"
          subtitulo={`${def.etiqueta} · ${lineaTxt} · ${[condTxt, `temporada ${etiquetaTemporada(temporadaActual)}`, alcanceTxt].filter(Boolean).join(" · ")}`}
        />
      </div>

      <BarraValorMovil
        p={estimacion?.p ?? null}
        pPush={pPush}
        cuota={cuota}
        idCalculadora={ID_CALC}
        contexto={`${def.etiqueta} · ${lineaTxt}`}
      />
      <div className="h-16 lg:hidden" aria-hidden="true" />
    </div>
  );
}
