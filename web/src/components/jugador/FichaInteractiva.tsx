"use client";

/**
 * Parte interactiva de la ficha de jugador: mercado, línea (− 0,5 +), lado, filtros
 * instantáneos (U5/U10/U15/Temporada/Temp. anterior, Todos/Casa/Fuera, Solo titular),
 * gráfico, Racha vs Realidad, calculadora de valor y contexto del rival y árbitro.
 * Los filtros se reflejan en la URL con history.replaceState (sin ida y vuelta al servidor).
 */
import { useMemo, useState } from "react";
import { CalculadoraValor, type FactorModelo } from "@/components/valor/CalculadoraValor";
import { cx, Tarjeta } from "@/components/ui/basicos";
import { Interruptor, Segmentado, StepperLinea } from "@/components/ui/controles";
import { compararArbitro, metricaConcesion, rankingConcesion } from "@/lib/contexto";
import type { DatosFicha, ProximoFicha } from "@/lib/data/ficha";
import { estimarJugador, type EstadoOnce } from "@/lib/engine/modelo";
import {
  ALCANCES,
  CONDICIONES,
  filtrarPorAlcance,
  hayCompeticionesNoLiga,
  type AlcanceCompeticion,
  type FiltroCondicion,
  type Ventana,
} from "@/lib/engine/ventanas";
import { rachaFicha, resumenSerie, serieGrafico, serializarFiltrosFicha, VENTANAS_FICHA, type FiltrosFicha } from "@/lib/ficha";
import {
  formatDiaMes,
  formatLinea,
  formatNumero,
  formatNumeroCompacto,
  formatPct,
  formatRecord,
  NOMBRE_POSICION,
} from "@/lib/format";
import { ETIQUETAS_MERCADO_JUGADOR, MERCADOS_JUGADOR, type MercadoJugador } from "@/lib/mercados";
import { LINEA_DEFECTO, LINEA_MAX, LINEA_MIN } from "@/lib/tendencias";
import { etiquetaTemporada } from "@/lib/temporada";
import type { Lado } from "@/lib/types";
import { GraficoPartidos, LeyendaGrafico } from "./GraficoPartidos";
import { ContextoRival } from "./ContextoRival";
import { RachaRealidad } from "./RachaRealidad";

function estadoOnce(o: ProximoFicha["once"]): {
  estado: EstadoOnce;
  prob_titular?: number | null;
} {
  if (!o) return { estado: "desconocido" };
  if (o.tipo === "oficial") return { estado: o.es_titular ? "titular" : "suplente" };
  return { estado: "desconocido", prob_titular: o.prob_titular ?? (o.es_titular ? 0.85 : 0.15) };
}

export function FichaInteractiva({ datos, inicial }: { datos: DatosFicha; inicial: FiltrosFicha }) {
  const [f, setF] = useState<FiltrosFicha>(inicial);
  const { jugador, proximo, temporadaActual } = datos;

  function cambiar(c: Partial<FiltrosFicha>) {
    setF((prev) => {
      const sig = { ...prev, ...c };
      if (c.mercado && c.mercado !== prev.mercado && c.linea === undefined) sig.linea = LINEA_DEFECTO[c.mercado];
      const qs = serializarFiltrosFicha(sig);
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      return sig;
    });
  }

  const etiqueta = ETIQUETAS_MERCADO_JUGADOR[f.mercado];
  const lineaTxt = formatLinea(f.linea, f.lado);
  const anterior = f.ventana === "temporada_anterior";

  const tipos = datos.tiposCompeticion;
  const puntos = useMemo(
    () => serieGrafico(datos.filasActual, datos.filasAnterior, f, temporadaActual, tipos),
    [datos.filasActual, datos.filasAnterior, f, temporadaActual, tipos],
  );
  const resumen = useMemo(() => resumenSerie(puntos, f.linea, f.lado), [puntos, f.linea, f.lado]);
  const racha = useMemo(
    () => rachaFicha(datos.filasActual, f, temporadaActual, tipos),
    [datos.filasActual, f, temporadaActual, tipos],
  );
  // El modelo usa las mismas competiciones que el filtro (por defecto, solo liga).
  const filasModelo = useMemo(() => filtrarPorAlcance(datos.filasActual, f.alcance, tipos), [datos.filasActual, f.alcance, tipos]);
  const filasModeloAnt = useMemo(() => filtrarPorAlcance(datos.filasAnterior, f.alcance, tipos), [datos.filasAnterior, f.alcance, tipos]);
  const alcanceTxt = ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta.toLowerCase() ?? "solo liga";
  const sinOtrasCompeticiones = !hayCompeticionesNoLiga([...datos.filasActual, ...datos.filasAnterior], tipos);

  const ligaTotal = datos.ligaMedias.find((m) => m.condicion === "total") ?? null;
  const rivalTemp = proximo ? (datos.equiposLiga.find((v) => v.equipo_id === proximo.rival.id) ?? null) : null;

  const estimacion = useMemo(() => {
    if (!filasModelo.length && !filasModeloAnt.length) return null;
    return estimarJugador({
      mercado: f.mercado,
      linea: f.linea,
      lado: f.lado,
      posicion: jugador.posicion,
      temporada: temporadaActual,
      filas: filasModelo,
      filasAnterior: filasModeloAnt,
      priorPosicion90: jugador.posicion && datos.prior ? datos.prior[jugador.posicion][f.mercado] : null,
      esLocal: proximo ? proximo.es_local : null,
      rivalTemporada: rivalTemp,
      ligaMedias: ligaTotal,
      once: estadoOnce(proximo?.once ?? null),
    });
  }, [datos, filasModelo, filasModeloAnt, f.mercado, f.linea, f.lado, jugador.posicion, temporadaActual, proximo, rivalTemp, ligaTotal]);

  const factores: FactorModelo[] = useMemo(() => {
    if (!estimacion) return [];
    const x = estimacion.factores;
    const n2 = (v: number | null) => formatNumero(v, 2);
    return [
      { etiqueta: "Tasa /90 temporada", valor: n2(x.tasa90_temporada) },
      { etiqueta: "Tasa /90 últimos 5", valor: n2(x.tasa90_reciente) },
      { etiqueta: "Peso de la temporada", valor: formatPct(x.peso_temporada, 0), ayuda: "w = n/(n+8): con más partidos pesa más la temporada que la racha" },
      {
        etiqueta: `Prior ${jugador.posicion ? NOMBRE_POSICION[jugador.posicion].toLowerCase() : "posición"} /90`,
        valor: n2(x.tasa90_prior),
        ayuda: `Media de su posición en la liga (fuerza ${formatNumero(x.prior_minutos, 0)} min)`,
      },
      { etiqueta: "Tasa /90 final", valor: n2(x.tasa90_final) },
      { etiqueta: proximo ? `Factor ${proximo.es_local ? "local" : "visitante"}` : "Factor local/visitante", valor: `×${n2(x.f_local_visitante)}` },
      {
        etiqueta: "Factor rival",
        valor: `×${n2(x.f_rival)}`,
        ayuda: x.rival.bruto !== null ? `Rival ${n2(x.rival.media_rival)} vs liga ${n2(x.rival.media_liga)} (bruto ×${n2(x.rival.bruto)})` : "Sin datos del rival",
      },
      { etiqueta: "Minutos esperados", valor: `${formatNumero(x.minutos_esperados, 0)}'` },
      { etiqueta: "P(titular)", valor: formatPct(x.prob_titular, 0) },
      { etiqueta: "Media esperada (μ)", valor: n2(estimacion.mu) },
      {
        etiqueta: "Distribución",
        valor: estimacion.distribucion.tipo === "binomial_negativa" ? `Binomial neg. (φ ${n2(estimacion.distribucion.phi)})` : "Poisson",
      },
    ];
  }, [estimacion, jugador.posicion, proximo]);

  const metrica = metricaConcesion("jugador", f.mercado);
  const ranking = proximo && metrica ? rankingConcesion(datos.equiposLiga, proximo.rival.id, metrica, ligaTotal, f.lado) : null;
  const arbitro = proximo?.arbitro ? compararArbitro(proximo.arbitro.temporada, ligaTotal) : null;

  const temporadaVista = anterior ? datos.temporadaAnterior : temporadaActual;
  const ventanaTxt = VENTANAS_FICHA.find((v) => v.clave === f.ventana)?.etiqueta ?? "";
  const resumenTexto =
    puntos.length === 0
      ? `Sin partidos con estos filtros en la temporada ${etiquetaTemporada(temporadaVista)}.`
      : `${ventanaTxt} (${etiquetaTemporada(temporadaVista)}): ${resumen.hit.aciertos} de ${resumen.hit.total} partidos ${
          f.lado === "mas" ? "por encima" : "por debajo"
        } de ${formatNumeroCompacto(f.linea, 1)} ${etiqueta.toLowerCase()} (${formatPct(resumen.hit.tasa, 0)}). Media ${formatNumero(
          resumen.promedio,
          1,
        )}, máximo ${formatNumeroCompacto(resumen.maximo, 1)}, ${resumen.titularidades} como titular y ${
          resumen.partidos - resumen.titularidades
        } como suplente.`;

  const partidoCalc = proximo
    ? {
        id: proximo.partido_id,
        titulo: `${proximo.local.nombre} – ${proximo.visitante.nombre}`,
        fecha_utc: proximo.fecha_utc,
        liga_id: proximo.liga_id,
        empezado: proximo.empezado,
      }
    : null;

  return (
    <div className="space-y-4">
      {/* Controles */}
      <Tarjeta className="space-y-3 p-3 sm:p-4" as="div">
        <Segmentado<MercadoJugador>
          etiqueta="Mercado"
          desplazable
          opciones={MERCADOS_JUGADOR.map((m) => ({ clave: m, etiqueta: ETIQUETAS_MERCADO_JUGADOR[m] }))}
          valor={f.mercado}
          onCambio={(mercado) => cambiar({ mercado })}
        />
        <div className="flex flex-wrap items-end gap-x-3 gap-y-3">
          <StepperLinea valor={f.linea} min={LINEA_MIN} max={LINEA_MAX} onCambio={(linea) => cambiar({ linea })} />
          <Segmentado<Lado>
            etiqueta="Lado"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "mas", etiqueta: "Más" },
              { clave: "menos", etiqueta: "Menos" },
            ]}
            valor={f.lado}
            onCambio={(lado) => cambiar({ lado })}
          />
          <Segmentado<Ventana>
            etiqueta="Ventana"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={VENTANAS_FICHA.map((v) => ({
              clave: v.clave,
              etiqueta: v.clave === "temporada_anterior" ? `Temp. anterior (${etiquetaTemporada(datos.temporadaAnterior)})` : v.etiqueta,
            }))}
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
          <Interruptor
            etiqueta="Solo titular"
            descripcion="Excluye los partidos que empezó en el banquillo"
            activo={f.soloTitular}
            onCambio={(soloTitular) => cambiar({ soloTitular })}
          />
        </div>
        {f.alcance !== "liga" && sinOtrasCompeticiones ? (
          <p className="text-xs text-texto-3">
            Solo hay partidos de liga cargados para este jugador: «{ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta}» muestra lo mismo que «Solo liga».
          </p>
        ) : null}
      </Tarjeta>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-4">
          {/* Gráfico */}
          <Tarjeta className="p-4">
            <header className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-texto">
                  {etiqueta} por partido · {lineaTxt}
                </h2>
                <p className="text-xs text-texto-3">
                  {ventanaTxt} · {CONDICIONES.find((c) => c.clave === f.condicion)?.etiqueta}
                  {f.soloTitular ? " · solo titular" : ""} · temporada {etiquetaTemporada(temporadaVista)} · {alcanceTxt}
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
                <div>
                  <dt className="text-[11px] text-texto-3">Media</dt>
                  <dd className="num text-lg leading-tight font-semibold text-texto">{formatNumero(resumen.promedio, 1)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-texto-3">P90</dt>
                  <dd className="num text-lg leading-tight font-semibold text-texto">{formatNumero(resumen.p90, 2)}</dd>
                </div>
                <div className="hidden sm:block">
                  <dt className="text-[11px] text-texto-3">Min. medios</dt>
                  <dd className="num text-lg leading-tight font-semibold text-texto">{formatNumero(resumen.minutosMedios, 0)}&apos;</dd>
                </div>
              </dl>
            </header>
            {anterior ? (
              <p className="mb-3 rounded-lg border border-aviso/30 bg-aviso/10 px-3 py-2 text-xs text-aviso">
                Estás viendo la <strong className="font-semibold">temporada anterior ({etiquetaTemporada(datos.temporadaAnterior)})</strong>. No se
                mezcla con la actual; la calculadora y Racha vs Realidad usan siempre la temporada actual.
              </p>
            ) : null}
            <GraficoPartidos puntos={puntos} equipos={datos.equipos} linea={f.linea} etiquetaMercado={etiqueta} />
            <div className="mt-3">
              <LeyendaGrafico lado={f.lado} />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-texto-2">{resumenTexto}</p>
            {puntos.length ? (
              <details className="group mt-2">
                <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-xs font-medium text-texto-2 hover:text-texto lg:min-h-0 [&::-webkit-details-marker]:hidden">
                  <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">
                    ›
                  </span>{" "}
                  Ver datos en tabla
                </summary>
                <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-borde">
                  <table className="w-full text-left text-xs">
                    <caption className="sr-only">
                      {etiqueta} por partido ({ventanaTxt})
                    </caption>
                    <thead className="sticky top-0 bg-superficie-2 text-texto-3">
                      <tr>
                        <th scope="col" className="px-2.5 py-1.5 font-medium">Fecha</th>
                        <th scope="col" className="px-2.5 py-1.5 font-medium">Rival</th>
                        <th scope="col" className="px-2.5 py-1.5 font-medium">L/V</th>
                        <th scope="col" className="px-2.5 py-1.5 font-medium">Rol</th>
                        <th scope="col" className="px-2.5 py-1.5 text-right font-medium">Min</th>
                        <th scope="col" className="px-2.5 py-1.5 text-right font-medium">{etiqueta}</th>
                        <th scope="col" className="px-2.5 py-1.5 font-medium">Línea</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-borde">
                      {[...puntos].reverse().map((p) => (
                        <tr key={p.partido_id} className="text-texto-2">
                          <td className="num px-2.5 py-1.5">{formatDiaMes(p.fecha_utc)}</td>
                          <td className="max-w-40 truncate px-2.5 py-1.5">{datos.equipos[p.rival_id]?.nombre ?? "—"}</td>
                          <td className="px-2.5 py-1.5">{p.es_local ? "L" : "V"}</td>
                          <td className="px-2.5 py-1.5">{p.es_titular ? "Titular" : "Suplente"}</td>
                          <td className="num px-2.5 py-1.5 text-right">{p.minutos}</td>
                          <td className="num px-2.5 py-1.5 text-right font-semibold text-texto">{p.valor ?? "—"}</td>
                          <td className={cx("px-2.5 py-1.5", p.acierto === true ? "text-verde" : p.acierto === false ? "text-rojo" : "text-texto-3")}>
                            {p.acierto === true ? "✓ Supera" : p.acierto === false ? "✗ No" : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}
          </Tarjeta>

          <RachaRealidad
            racha={racha}
            subtitulo={`${etiqueta} · ${lineaTxt} · temporada ${etiquetaTemporada(temporadaActual)}${
              f.condicion !== "todos" ? ` · ${f.condicion}` : ""
            }${f.soloTitular ? " · solo titular" : ""} · ${alcanceTxt}`}
          />
        </div>

        <div className="min-w-0 space-y-4">
          <CalculadoraValor
            key={`${f.mercado}|${f.linea}|${f.lado}`}
            titulo={`${etiqueta} · ${lineaTxt}${proximo ? ` · vs ${proximo.rival.nombre}` : ""}`}
            estimacion={estimacion}
            factores={factores}
            racha={racha.racha}
            objetivo={{ tipo_objetivo: "jugador", jugador_id: jugador.id, mercado: f.mercado, linea: f.linea, lado: f.lado }}
            partido={partidoCalc}
            contextoTitulo={`${jugador.nombre} · ${etiqueta} · ${lineaTxt}`}
          />
          <ContextoRival
            rival={proximo ? { id: proximo.rival.id, nombre: proximo.rival.nombre, escudo_url: proximo.rival.escudo_url } : null}
            ranking={ranking}
            arbitro={arbitro}
            arbitroNombre={proximo?.arbitro?.nombre ?? null}
            mercadoEtiqueta={etiqueta.toLowerCase()}
          />
        </div>
      </div>
    </div>
  );
}
