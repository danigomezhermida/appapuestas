"use client";

/**
 * Parte interactiva de la ficha de jugador (DISENO §3.3).
 * Móvil: mercados (pestañas) → gráfico + filtros pegados → resumen → Calculadora → Racha vs
 * Realidad → Contexto, con barra fija «p · Justa · Interesa desde · Tu cuota» sobre la navegación.
 * PC: izquierda 8/12 gráfico + Racha vs Realidad; derecha 4/12 Calculadora (pegajosa) + Contexto.
 * Gráfico, Racha vs Realidad y calculadora usan la misma muestra; los filtros van a la URL con
 * history.replaceState (sin ida y vuelta al servidor).
 */
import { useMemo, useState } from "react";
import { Segmented, Stepper, Switch, Tabs } from "@/components/ui";
import { BarraValorMovil } from "@/components/valor/BarraValorMovil";
import { CalculadoraValor, type FactorModelo } from "@/components/valor/CalculadoraValor";
import { compararArbitro, metricaConcesion, rankingConcesion } from "@/lib/contexto";
import type { DatosFicha, ProximoFicha } from "@/lib/data/ficha";
import { estimarJugador, type EstadoOnce } from "@/lib/engine/modelo";
import { probabilidadPush } from "@/lib/engine/valor";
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
import { formatLinea, formatNumero, formatNumeroCompacto, formatPct, formatRecord, NOMBRE_POSICION } from "@/lib/format";
import { ETIQUETAS_MERCADO_JUGADOR, MERCADOS_JUGADOR, type MercadoJugador } from "@/lib/mercados";
import { LINEA_DEFECTO, LINEA_MAX, LINEA_MIN } from "@/lib/tendencias";
import { etiquetaTemporada } from "@/lib/temporada";
import type { Lado } from "@/lib/types";
import { ColumnaLateral } from "./ColumnaLateral";
import { ContextoRival } from "./ContextoRival";
import { GraficoPartidos, LeyendaGrafico } from "./GraficoPartidos";
import { ChipMuestra, DatoGrafico, PanelGrafico } from "./PanelGrafico";
import { RachaRealidad } from "./RachaRealidad";
import { TablaPartidosGrafico } from "./TablaPartidosGrafico";

function estadoOnce(o: ProximoFicha["once"]): {
  estado: EstadoOnce;
  prob_titular?: number | null;
} {
  if (!o) return { estado: "desconocido" };
  if (o.tipo === "oficial") return { estado: o.es_titular ? "titular" : "suplente" };
  return { estado: "desconocido", prob_titular: o.prob_titular ?? (o.es_titular ? 0.85 : 0.15) };
}

const ALCANCE_CORTO: Record<AlcanceCompeticion, string> = { liga: "Liga", club: "Club", todo: "Todo" };
const MERCADOS_ARBITRO = new Set<MercadoJugador>(["faltas_cometidas", "faltas_recibidas", "tarjetas"]);
const ID_CALC = "calculadora";

export function FichaInteractiva({ datos, inicial }: { datos: DatosFicha; inicial: FiltrosFicha }) {
  const [f, setF] = useState<FiltrosFicha>(inicial);
  const [cuota, setCuota] = useState("");
  const { jugador, proximo, temporadaActual } = datos;

  function cambiar(c: Partial<FiltrosFicha>) {
    const sig = { ...f, ...c };
    if (c.mercado && c.mercado !== f.mercado && c.linea === undefined) sig.linea = LINEA_DEFECTO[c.mercado];
    // La cuota es de una línea concreta: si cambia el mercado, la línea o el lado, deja de valer.
    if (sig.mercado !== f.mercado || sig.linea !== f.linea || sig.lado !== f.lado) setCuota("");
    setF(sig);
    const qs = serializarFiltrosFicha(sig);
    window.history.replaceState(window.history.state, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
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
  const pPush = estimacion ? probabilidadPush(f.linea, estimacion.p_mas, estimacion.p_menos) : 0;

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
  const ventanaCorta = anterior ? "Temp. ant." : f.ventana === "temporada" ? "Temp." : ventanaTxt;
  const condTxt = f.condicion === "casa" ? "Casa" : f.condicion === "fuera" ? "Fuera" : null;
  const muestraTxt = [ventanaCorta, condTxt, f.soloTitular ? "titular" : null, etiquetaTemporada(temporadaVista), f.alcance !== "liga" ? alcanceTxt : null]
    .filter(Boolean)
    .join(" · ");
  const lineaNum = formatNumeroCompacto(f.linea, 1);
  const porEncima = f.lado === "mas" ? "por encima" : "por debajo";
  const resumenCorto = puntos.length
    ? `${ventanaCorta} · ${formatRecord(resumen.hit.aciertos, resumen.hit.total)} ${porEncima} de ${lineaNum} (${formatPct(resumen.hit.tasa, 0)}) · P90 ${formatNumero(resumen.p90, 1)} · media ${formatNumero(resumen.promedio, 1)}`
    : `Sin partidos con estos filtros en ${etiquetaTemporada(temporadaVista)}.`;
  const resumenLargo = puntos.length
    ? `${ventanaTxt} (${etiquetaTemporada(temporadaVista)}): ${resumen.hit.aciertos} de ${resumen.hit.total} partidos ${porEncima} de ${lineaNum} ${etiqueta.toLowerCase()}. Máximo ${formatNumeroCompacto(resumen.maximo, 1)}, ${resumen.titularidades} como titular y ${resumen.partidos - resumen.titularidades} como suplente.`
    : "";

  const partidoCalc = proximo
    ? {
        id: proximo.partido_id,
        titulo: `${proximo.local.nombre} – ${proximo.visitante.nombre}`,
        fecha_utc: proximo.fecha_utc,
        liga_id: proximo.liga_id,
        empezado: proximo.empezado,
      }
    : null;

  const tituloTemp = `Temporada ${etiquetaTemporada(datos.temporadaAnterior)}`;

  return (
    <div>
      <Tabs<MercadoJugador>
        etiqueta="Mercado"
        idPanel="ficha-mercado"
        panelUnico
        items={MERCADOS_JUGADOR.map((m) => ({ clave: m, etiqueta: ETIQUETAS_MERCADO_JUGADOR[m] }))}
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
          descripcionId="grafico-jugador"
          titulo={`${etiqueta} por partido`}
          muestra={
            <>
              <ChipMuestra title="Muestra usada por el gráfico, Racha vs Realidad y la calculadora">{muestraTxt}</ChipMuestra>
              {anterior ? (
                <ChipMuestra aviso title="El gráfico muestra la temporada anterior; no se mezcla con la actual">
                  {tituloTemp}
                </ChipMuestra>
              ) : null}
            </>
          }
          controles={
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
                min={LINEA_MIN}
                max={LINEA_MAX}
                paso={1}
                formato={(v) => formatNumero(v, 1)}
                textoValor={`${lineaTxt} ${etiqueta.toLowerCase()}`}
                onCambio={(linea) => cambiar({ linea })}
              />
            </>
          }
          hero={
            <div>
              <p className="text-label text-t3">Hit rate · {lineaTxt}</p>
              <p className="mt-1 flex items-baseline gap-2">
                <span className="text-data-hero text-t1">{formatPct(resumen.hit.tasa, 0)}</span>
                <span className="text-data-md text-t3">{formatRecord(resumen.hit.aciertos, resumen.hit.total)}</span>
              </p>
            </div>
          }
          datos={
            <>
              <DatoGrafico etiqueta="P90" valor={formatNumero(resumen.p90, 2)} title="Por 90 minutos" />
              <DatoGrafico etiqueta="Media" valor={formatNumero(resumen.promedio, 1)} />
              <DatoGrafico etiqueta="Min." valor={`${formatNumero(resumen.minutosMedios, 0)}'`} title="Minutos medios" />
            </>
          }
          filtros={
            <>
              <Segmented<Ventana>
                etiqueta="Ventana"
                tamano="sm"
                className="shrink-0"
                opciones={VENTANAS_FICHA.map((v) => ({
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
              <Switch
                etiqueta="Solo titular"
                variante="chip"
                descripcion="Excluye los partidos que empezó en el banquillo"
                activo={f.soloTitular}
                onCambio={(soloTitular) => cambiar({ soloTitular })}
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
            <>
              <GraficoPartidos
                puntos={puntos}
                equipos={datos.equipos}
                linea={f.linea}
                lado={f.lado}
                etiquetaMercado={etiqueta}
                lineaMin={LINEA_MIN}
                lineaMax={LINEA_MAX}
                onCambioLinea={(linea) => cambiar({ linea })}
                vacio={anterior ? { titulo: `Sin partidos en ${etiquetaTemporada(temporadaVista)}`, texto: "No hay datos de liga de esa temporada con estos filtros." } : undefined}
              />
              <p id="grafico-jugador-desc" className="sr-only">
                {resumenLargo}
              </p>
            </>
          }
          resumen={resumenCorto}
          pie={
            <>
              <LeyendaGrafico lado={f.lado} />
              <TablaPartidosGrafico
                puntos={puntos}
                equipos={datos.equipos}
                etiquetaMercado={etiqueta}
                descripcion={`${etiqueta} por partido (${ventanaTxt}, ${etiquetaTemporada(temporadaVista)})`}
              />
            </>
          }
        />

        <ColumnaLateral className="lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1">
          <CalculadoraValor
            key={`${f.mercado}|${f.linea}|${f.lado}`}
            id={ID_CALC}
            className="order-2"
            titulo={`${etiqueta} · ${lineaTxt}`}
            estimacion={estimacion}
            factores={factores}
            racha={racha.racha}
            objetivo={{ tipo_objetivo: "jugador", jugador_id: jugador.id, mercado: f.mercado, linea: f.linea, lado: f.lado }}
            partido={partidoCalc}
            contextoTitulo={`${jugador.nombre} · ${etiqueta} · ${lineaTxt}`}
            cuota={cuota}
            onCuota={setCuota}
            avisoTemporada={anterior ? `El gráfico muestra la ${tituloTemp.toLowerCase()}; la estimación usa ${etiquetaTemporada(temporadaActual)}.` : null}
          />
          <ContextoRival
            className="order-4"
            rival={proximo ? { id: proximo.rival.id, nombre: proximo.rival.nombre, escudo_url: proximo.rival.escudo_url } : null}
            esLocal={proximo?.es_local ?? null}
            ranking={ranking}
            arbitro={arbitro}
            arbitroNombre={proximo?.arbitro?.nombre ?? null}
            mercadoEtiqueta={etiqueta.toLowerCase()}
            arbitroRelevante={MERCADOS_ARBITRO.has(f.mercado)}
          />
        </ColumnaLateral>

        <RachaRealidad
          className="order-3 lg:col-span-8 lg:row-start-2"
          racha={racha}
          subtitulo={`${etiqueta} · ${lineaTxt} · ${[condTxt, f.soloTitular ? "solo titular" : null, `temporada ${etiquetaTemporada(temporadaActual)}`].filter(Boolean).join(" · ")}`}
        />
      </div>

      <BarraValorMovil p={estimacion?.p ?? null} pPush={pPush} cuota={cuota} idCalculadora={ID_CALC} contexto={`${etiqueta} · ${lineaTxt}`} />
      {/* Hueco para que la barra fija no tape el final del contenido (móvil). */}
      <div className="h-16 lg:hidden" aria-hidden="true" />
    </div>
  );
}
