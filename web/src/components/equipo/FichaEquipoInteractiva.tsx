"use client";

/**
 * Parte interactiva de la ficha de equipo: gráfico por partido del mercado elegido con línea
 * móvil (− +), lado, ventana (U5/U10/Temporada/Temp. anterior) y condición (Todos/Casa/Fuera),
 * más la calculadora de valor del próximo partido (mercados de equipo y totales del partido).
 * Los filtros se reflejan en la URL con history.replaceState.
 */
import { useMemo, useState } from "react";
import { GraficoPartidos, LeyendaGrafico } from "@/components/jugador/GraficoPartidos";
import { cx, Tarjeta } from "@/components/ui/basicos";
import { Segmentado, StepperLinea } from "@/components/ui/controles";
import { CalculadoraValor, type FactorModelo } from "@/components/valor/CalculadoraValor";
import type { DatosEquipo } from "@/lib/data/equipo";
import { estimarEquipo, estimarPartido } from "@/lib/engine/modelo";
import {
  ALCANCES,
  CONDICIONES,
  filtrarPorAlcance,
  hayCompeticionesNoLiga,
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
import { formatLineaMercado, formatNumero, formatNumeroCompacto, formatPct, formatRecord } from "@/lib/format";
import type { MercadoEquipo, MercadoPartido } from "@/lib/mercados";
import { etiquetaTemporada } from "@/lib/temporada";
import type { Lado } from "@/lib/types";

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

export function FichaEquipoInteractiva({ datos, inicial }: { datos: Props; inicial: FiltrosEquipoFicha }) {
  const [f, setF] = useState<FiltrosEquipoFicha>(inicial);
  const { equipo, temporadaActual, proximo } = datos;

  function cambiar(c: Partial<FiltrosEquipoFicha>) {
    setF((prev) => {
      const sig = { ...prev, ...c };
      if (c.mercado && c.mercado !== prev.mercado && c.linea === undefined) sig.linea = lineaDefectoEquipo(c.mercado);
      if (sig.mercado === "btts") sig.linea = 0.5;
      const qs = serializarFiltrosEquipo(sig);
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      return sig;
    });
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
  // Temporada completa (misma condición y competición) junto a U5/U10 (PLAN §1.4).
  const puntosTemporada = useMemo(
    () => (f.ventana === "U5" || f.ventana === "U10" ? serieEquipo(datos.filas, { ...f, ventana: "temporada" }, temporadaActual, tipos) : null),
    [datos.filas, f, temporadaActual, tipos],
  );
  const resumenTemporada = useMemo(
    () => (puntosTemporada ? resumenSerieEquipo(puntosTemporada, f.linea, f.lado) : null),
    [puntosTemporada, f.linea, f.lado],
  );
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

  const racha = useMemo(
    () =>
      tipo === "equipo"
        ? rachaVsRealidad(
            [...filasActual].sort((a, b) => b.fecha_utc.localeCompare(a.fecha_utc)).map((x) => valorFilaEquipo(x, f.mercado)),
            f.linea,
            f.lado,
          )
        : null,
    [tipo, filasActual, f.mercado, f.linea, f.lado],
  );

  const ventanaTxt = VENTANAS_EQUIPO.find((v) => v.clave === f.ventana)?.etiqueta ?? "";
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
  const resumenTexto =
    puntos.length === 0
      ? `Sin partidos con estos filtros en la temporada ${etiquetaTemporada(temporadaVista)}.`
      : esBtts
        ? `${ventanaTxt} (${etiquetaTemporada(temporadaVista)}): ambos marcaron en ${resumen.hit.aciertos} de ${resumen.hit.total} partidos de ${equipo.nombre}.`
        : `${ventanaTxt} (${etiquetaTemporada(temporadaVista)}): ${resumen.hit.aciertos} de ${resumen.hit.total} partidos ${
            f.lado === "mas" ? "por encima" : "por debajo"
          } de ${formatNumeroCompacto(f.linea, 1)} (${formatPct(resumen.hit.tasa, 0)}). Media ${formatNumero(resumen.media, 2)}.`;

  return (
    <div className="space-y-4">
      <Tarjeta className="space-y-3 p-3 sm:p-4" as="div">
        <Segmentado<MercadoGraficoEquipo>
          etiqueta="Mercado"
          desplazable
          opciones={MERCADOS_GRAFICO_EQUIPO.map((m) => ({ clave: m.clave, etiqueta: m.etiqueta }))}
          valor={f.mercado}
          onCambio={(mercado) => cambiar({ mercado })}
        />
        <div className="flex flex-wrap items-end gap-3">
          {esBtts ? null : <StepperLinea valor={f.linea} min={0.5} max={40.5} onCambio={(linea) => cambiar({ linea })} />}
          <Segmentado<Lado>
            etiqueta={esBtts ? "Ambos marcan" : "Lado"}
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "mas", etiqueta: esBtts ? "Sí" : "Más" },
              { clave: "menos", etiqueta: esBtts ? "No" : "Menos" },
            ]}
            valor={f.lado}
            onCambio={(lado) => cambiar({ lado })}
          />
          <Segmentado<VentanaEquipo>
            etiqueta="Ventana"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={VENTANAS_EQUIPO}
            valor={f.ventana}
            onCambio={(ventana) => cambiar({ ventana })}
          />
          <Segmentado<FiltroCondicion>
            etiqueta="Condición"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={CONDICIONES}
            valor={f.condicion}
            onCambio={(condicion) => cambiar({ condicion })}
          />
          <Segmentado<AlcanceCompeticion>
            etiqueta="Competición"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={ALCANCES}
            valor={f.alcance}
            onCambio={(alcance) => cambiar({ alcance })}
          />
        </div>
        {f.alcance !== "liga" && sinOtrasCompeticiones ? (
          <p className="text-xs text-texto-3">
            Solo hay partidos de liga cargados para este equipo: «{ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta}» muestra lo mismo que «Solo liga».
          </p>
        ) : null}
      </Tarjeta>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] [&>*]:min-w-0">
        <Tarjeta className="p-4">
          <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-texto">
                {def.etiqueta} por partido · {lineaTxt}
              </h2>
              <p className="text-xs text-texto-3">
                {ventanaTxt} · {CONDICIONES.find((c) => c.clave === f.condicion)?.etiqueta} · temporada {etiquetaTemporada(temporadaVista)}{" "}
                · {alcanceTxt}
                {tipo === "partido" ? " · suma de ambos equipos" : ""}
              </p>
            </div>
            <dl className="flex gap-4 text-right">
              <div>
                <dt className="text-[11px] text-texto-3">Hit rate</dt>
                <dd className="num text-lg leading-tight font-semibold text-texto">
                  {formatPct(resumen.hit.tasa, 0)}{" "}
                  <span className="text-xs font-normal text-texto-3">{formatRecord(resumen.hit.aciertos, resumen.hit.total)}</span>
                </dd>
              </div>
              {resumenTemporada ? (
                <div>
                  <dt className="text-[11px] text-texto-3">Temporada</dt>
                  <dd className="num text-lg leading-tight font-semibold text-texto-2">
                    {formatPct(resumenTemporada.hit.tasa, 0)}{" "}
                    <span className="text-xs font-normal text-texto-3">
                      {formatRecord(resumenTemporada.hit.aciertos, resumenTemporada.hit.total)}
                    </span>
                  </dd>
                </div>
              ) : null}
              {esBtts ? null : (
                <div>
                  <dt className="text-[11px] text-texto-3">Media</dt>
                  <dd className="num text-lg leading-tight font-semibold text-texto">{formatNumero(resumen.media, 2)}</dd>
                </div>
              )}
            </dl>
          </header>
          {anterior ? (
            <p className="mb-3 rounded-lg border border-aviso/30 bg-aviso/10 px-3 py-2 text-xs text-aviso">
              Estás viendo la <strong className="font-semibold">temporada anterior ({etiquetaTemporada(datos.temporadaAnterior)})</strong>.
              La calculadora usa siempre la temporada actual.
            </p>
          ) : null}
          <GraficoPartidos puntos={puntos} equipos={datos.equipos} linea={f.linea} etiquetaMercado={def.etiqueta} minutos={false} />
          <div className="mt-3">
            <LeyendaGrafico minutos={false} lado={f.lado} />
          </div>
          <p className={cx("mt-3 text-xs leading-relaxed text-texto-2")}>{resumenTexto}</p>
        </Tarjeta>

        <CalculadoraValor
          key={`${f.mercado}|${f.linea}|${f.lado}`}
          titulo={`${sujeto} · ${def.etiqueta} · ${lineaTxt}${proximo && tipo === "equipo" ? ` · vs ${proximo.rival.nombre}` : ""}`}
          estimacion={
            estimacion
              ? { p: estimacion.p, p_mas: estimacion.p_mas, p_menos: estimacion.p_menos, muestra: estimacion.muestra, avisos: estimacion.avisos }
              : null
          }
          factores={factores}
          racha={racha}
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
        />
      </div>
    </div>
  );
}
