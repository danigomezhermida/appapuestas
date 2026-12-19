"use client";

/**
 * Calculadora de valor (DISENO §3.3 · PLAN §5.2), reutilizable en fichas de jugador, equipo y
 * partido. Todo se recalcula en vivo al escribir «Tu cuota» (sin botón calcular):
 *   p del modelo (héroe) · Cuota justa | Interesa desde · Tu cuota · EV (héroe con color) ·
 *   barra Casa vs Modelo con discrepancia · chips de alerta · stake (− u +) = € · Hoy x / y u ·
 *   CTA «★ Guardar en Seguimiento con esta cuota» (o «★ Seguir línea (sin cuota)») que abre la
 *   hoja única de guardado · factores del modelo plegables · nota +18 siempre visible.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Boton, NumberField, Panel, Stepper, Tooltip } from "@/components/ui";
import { cx } from "@/components/ui/basicos";
import { IconoChevronAbajo, IconoInfo, IconoSeguimiento } from "@/components/ui/Iconos";
import { topeDiarioU, valorUnidadEur } from "@/lib/engine/banca";
import type { Muestra } from "@/lib/engine/modelo";
import { calcularValor, probabilidadPush } from "@/lib/engine/valor";
import type { RachaVsRealidad } from "@/lib/engine/ventanas";
import { formatCuota, formatCuotaMinima, formatEur, formatEV, formatNumeroCompacto, formatPct, formatU, parseCuota } from "@/lib/format";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, stakeHoyU, type NuevaLinea } from "@/lib/storage/lineas";
import { etiquetaTemporada } from "@/lib/temporada";
import type { ModoSeguimiento } from "@/lib/types";
import { HojaGuardarLinea, STAKE_MAX_U } from "./HojaGuardarLinea";
import { BarraCasaModelo, ChipsAlerta, textoMuestraCorta } from "./piezas";

export interface FactorModelo {
  etiqueta: string;
  valor: string;
  ayuda?: string;
}

export interface PartidoCalculadora {
  id: number;
  /** "Local – Visitante" */
  titulo: string;
  fecha_utc: string;
  liga_id: number | null;
  /** true si ya empezó (no se puede seguir en modo partido). */
  empezado: boolean;
}

export interface PropsCalculadora {
  /** p. ej. "Remates · Más de 1,5". */
  titulo: string;
  /** p del lado pedido; con p_mas/p_menos se deduce el push de las líneas enteras. */
  estimacion: { p: number; p_mas?: number; p_menos?: number; muestra: Muestra; avisos: string[] } | null;
  factores: FactorModelo[];
  racha?: RachaVsRealidad | null;
  objetivo: Pick<NuevaLinea, "tipo_objetivo" | "jugador_id" | "equipo_id" | "mercado" | "linea" | "lado">;
  partido: PartidoCalculadora | null;
  /** Título que se guarda con la línea (p. ej. "Nombre · Remates Más de 1,5"). */
  contextoTitulo: string;
  /** id del panel (ancla para la barra fija móvil). */
  id?: string;
  /** Texto de «Tu cuota» controlado desde fuera (barra fija móvil). */
  cuota?: string;
  onCuota?: (texto: string) => void;
  /** Aviso ámbar persistente (p. ej. el gráfico muestra la temporada anterior). */
  avisoTemporada?: string | null;
  className?: string;
}

export function CalculadoraValor(props: PropsCalculadora) {
  const { titulo, estimacion, factores, racha, objetivo, partido, contextoTitulo, id, avisoTemporada, className } = props;
  const { banca } = useBanca();
  const { lineas } = useLineasSeguidas();
  const hidratado = useHidratado();

  const [cuotaInterna, setCuotaInterna] = useState("");
  const cuotaTxt = props.cuota ?? cuotaInterna;
  const setCuotaTxt = (t: string) => {
    if (props.onCuota) props.onCuota(t);
    else setCuotaInterna(t);
  };
  const [stakeEdit, setStakeEdit] = useState<number | null>(null);
  const [hoja, setHoja] = useState({ abierta: false, n: 0 });

  const cuota = parseCuota(cuotaTxt);
  const hoyU = hidratado ? stakeHoyU(lineas) : 0;
  const pPush =
    estimacion && estimacion.p_mas !== undefined && estimacion.p_menos !== undefined
      ? probabilidadPush(objetivo.linea, estimacion.p_mas, estimacion.p_menos)
      : 0;
  const r = useMemo(
    () =>
      estimacion
        ? calcularValor({ p: estimacion.p, pPush, cuota, mercado: objetivo.mercado, config: banca, racha, stakeHoyU: hoyU })
        : null,
    [estimacion, pPush, cuota, objetivo.mercado, banca, racha, hoyU],
  );
  const unidad = valorUnidadEur(banca);
  const tope = topeDiarioU(banca);
  const stakeU = r?.cuota != null ? (stakeEdit ?? r.stake?.u ?? 0) : null;
  const stakeEur = stakeU !== null ? Math.round(stakeU * unidad * 100) / 100 : null;
  /** EV absurdo (> +100 %): casi siempre una coma decimal olvidada en la cuota. */
  const evSospechoso = r?.ev != null && r.ev > 1;
  const pc = r ? (r.p_push > 0 && r.p_push < 1 ? r.p / (1 - r.p_push) : r.p) : null;

  const soloPartido = objetivo.tipo_objetivo === "partido";
  const modoDefecto: ModoSeguimiento = soloPartido || (partido && !partido.empezado) ? "partido" : "radar";
  const base: NuevaLinea = {
    modo: modoDefecto,
    partido_id: modoDefecto === "partido" ? (partido?.id ?? null) : null,
    tipo_objetivo: objetivo.tipo_objetivo,
    jugador_id: objetivo.jugador_id ?? null,
    equipo_id: objetivo.equipo_id ?? null,
    mercado: objetivo.mercado,
    linea: objetivo.linea,
    lado: objetivo.lado ?? "mas",
    p_modelo: estimacion?.p ?? null,
    contexto: {
      titulo: contextoTitulo,
      subtitulo: modoDefecto === "partido" && partido ? partido.titulo : "Radar fijo",
      fecha_utc: modoDefecto === "partido" && partido ? partido.fecha_utc : null,
      liga_id: partido?.liga_id ?? null,
      p_push: pPush > 0 ? pPush : null,
    },
  };
  const existente = hidratado ? buscarLineaPendiente(lineas, base) : null;
  const bloqueado = soloPartido && (!partido || partido.empezado);

  const evTono = r?.ev == null ? "text-t1" : r.ev >= banca.ev_minimo ? "text-pos" : r.ev > 0 ? "text-warn" : "text-neg";
  const ctaPrimario = r?.cuota != null && r.ev !== null && r.ev >= 0;

  return (
    <Panel
      id={id}
      titulo="Calculadora de valor"
      accion={
        <Link
          href="/seguimiento/banca"
          className="-mr-2 inline-flex min-h-9 items-center rounded-ctl px-2 text-small font-medium text-t2 transition-colors hover:bg-s3 hover:text-t1 lg:min-h-8"
        >
          Mi banca
        </Link>
      }
      className={cx("scroll-mt-[calc(var(--alto-cabecera)+72px)] lg:scroll-mt-8", className)}
    >
      {avisoTemporada ? (
        <p className="mb-4 flex items-start gap-2 rounded-ctl bg-warn-soft px-3 py-2 text-small text-warn">
          <span className="mt-[5px] size-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
          {avisoTemporada}
        </p>
      ) : null}

      {!estimacion || !r ? (
        <div className="rounded-panel border border-dashed border-line-2 px-4 py-6 text-center">
          <p className="text-body font-medium text-t1">Sin datos suficientes para estimar esta línea</p>
          <p className="mt-1 text-small text-t3">Hace falta algún partido con estadísticas esta temporada.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {/* p del modelo */}
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-label text-t3">Estimación del modelo</p>
              <p className="min-w-0 truncate text-small text-t2" title={titulo}>
                {titulo}
              </p>
            </div>
            <div className="mt-1 flex flex-wrap items-end justify-between gap-x-3 gap-y-1">
              <p className="text-data-hero whitespace-nowrap text-t1">{formatPct(r.p)}</p>
              <p className="mb-0.5 flex items-center gap-1 text-small whitespace-nowrap text-t3">
                <span className="tabular-nums">muestra {textoMuestraCorta(estimacion.muestra)}</span>
                <Tooltip
                  lado="izquierda"
                  texto={
                    <span className="block max-w-60 text-left">
                      Probabilidad estimada de que se cumpla la línea
                      {estimacion.muestra.usa_temporada_anterior
                        ? `. Con muestra corta, el prior incluye ${estimacion.muestra.partidos_temporada_anterior} partidos de la temporada anterior`
                        : ""}
                      {r.p_push > 0.0005 ? `. Línea entera: ${formatPct(r.p_push)} de push (se devuelve el stake); las cuotas ya lo descuentan` : ""}.
                    </span>
                  }
                >
                  <button
                    type="button"
                    aria-label="Sobre la estimación"
                    className="tactil -m-1.5 inline-flex size-8 items-center justify-center rounded-full text-t3 transition-colors hover:text-t1"
                  >
                    <IconoInfo width={15} height={15} />
                  </button>
                </Tooltip>
              </p>
            </div>
            {r.p_push > 0.0005 ? (
              <p className="mt-1 text-small text-t3">
                Push {formatPct(r.p_push)} (línea entera: se devuelve el stake).
              </p>
            ) : null}
          </div>

          {/* Cuota justa | Interesa desde */}
          <dl className="grid grid-cols-2 divide-x divide-line overflow-hidden rounded-panel border border-line">
            <div className="px-3.5 py-3">
              <dt className="text-label text-t3">Cuota justa</dt>
              <dd className="mt-1 text-data-lg text-t1">{formatCuota(r.cuota_justa)}</dd>
            </div>
            <div className="px-3.5 py-3">
              <dt className="text-label text-t3" title={`Cuota mínima con valor: max(${formatCuota(banca.cuota_minima)}; (1 + ${formatEV(banca.ev_minimo, 0)}) / p)`}>
                Interesa desde
              </dt>
              <dd className="mt-1 text-data-lg text-pos">{formatCuotaMinima(r.cuota_minima_valor)}</dd>
            </div>
          </dl>

          {/* Tu cuota */}
          <div data-tu-cuota>
            <NumberField
              etiqueta="Tu cuota"
              valor={cuotaTxt}
              onCambio={(t) => {
                setCuotaTxt(t);
                setStakeEdit(null);
              }}
              parsear={parseCuota}
              placeholder="p. ej. 1,96"
              mensajeInvalido="Escribe una cuota decimal entre 1 y 1000 (p. ej. 1,96)."
              ayuda={r.cuota === null ? "La que ves en tu casa de apuestas. Acepta coma o punto." : undefined}
            />
            {evSospechoso ? (
              <p className="mt-1.5 text-small text-warn">EV por encima del +100 %: ¿has escrito bien la cuota? Usa coma decimal (1,96, no 196).</p>
            ) : null}
          </div>

          {/* EV + Casa vs Modelo */}
          {r.cuota !== null && r.implicita !== null && pc !== null && r.discrepancia !== null ? (
            <div className="space-y-4" aria-live="polite">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <p className="text-label text-t3">EV</p>
                  <p className={cx("mt-1 text-data-hero transition-colors duration-180", evTono)}>{formatEV(r.ev)}</p>
                </div>
                <p className="mb-1 text-right text-small text-t3">
                  {r.ev !== null && r.ev >= banca.ev_minimo
                    ? `Supera tu EV mínimo (${formatEV(banca.ev_minimo, 0)})`
                    : r.ev !== null && r.ev > 0
                      ? `Por debajo de tu mínimo (${formatEV(banca.ev_minimo, 0)})`
                      : "Sin valor a esta cuota"}
                </p>
              </div>
              <BarraCasaModelo casa={r.implicita} modelo={pc} discrepancia={r.discrepancia} maxPt={banca.discrepancia_max_pt} />
            </div>
          ) : null}

          <ChipsAlerta alertas={r.alertas} banca={banca} />

          {/* Stake */}
          {r.cuota !== null && stakeU !== null ? (
            <div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <span className="text-label text-t3" id={id ? `${id}-stake` : undefined}>
                  Stake
                </span>
                <Stepper
                  etiqueta="Stake"
                  valor={stakeU}
                  onCambio={setStakeEdit}
                  min={0}
                  max={STAKE_MAX_U}
                  paso={0.25}
                  sufijo="u"
                  tamano="sm"
                  textoValor={`${formatNumeroCompacto(stakeU, 2)} unidades, ${formatEur(stakeEur)}`}
                />
                <span className="text-small text-t2">
                  = <span className="text-data-md text-t1">{formatEur(stakeEur)}</span>
                </span>

              </div>
              <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-small text-t3">
                <span className="min-w-0">
                {stakeEdit !== null && r.stake && Math.abs(stakeEdit - r.stake.u) > 1e-9 ? (
                  <button
                    type="button"
                    onClick={() => setStakeEdit(null)}
                    className="-mx-1 inline-flex min-h-9 items-center rounded-ctl px-1 font-medium text-t2 underline-offset-2 hover:text-t1 hover:underline lg:min-h-0"
                  >
                    Volver al recomendado ({formatU(r.stake.u)})
                  </button>
                ) : r.stake?.tramo ? (
                  `Recomendado por tu tramo EV ≥ ${formatEV(r.stake.tramo.ev_min, 0)} · 1u = ${formatEur(unidad)}`
                ) : r.pasa_filtros ? (
                  `EV por debajo del primer tramo · 1u = ${formatEur(unidad)}`
                ) : (
                  `No pasa tus filtros: stake recomendado 0 · 1u = ${formatEur(unidad)}`
                )}
                </span>
                <span className="shrink-0 tabular-nums" title="Stake de hoy frente a tu tope diario">
                  Hoy {formatNumeroCompacto(hoyU, 2)} / {formatU(tope)}
                </span>
              </div>
            </div>
          ) : null}

          {/* CTA */}
          {existente ? (
            <Link
              href="/seguimiento"
              className="flex h-12 w-full items-center justify-center gap-2 rounded-ctl bg-pos-soft text-[15px] font-semibold text-pos transition-colors duration-120 hover:bg-pos-soft/70"
            >
              <IconoSeguimiento width={18} height={18} fill="currentColor" />
              Siguiendo · Ver en Seguimiento
            </Link>
          ) : (
            <Boton
              variante={ctaPrimario ? "primario" : "secundario"}
              tamano="lg"
              bloque
              disabled={!hidratado || bloqueado}
              aria-haspopup="dialog"
              icono={<IconoSeguimiento className="shrink-0" />}
              onClick={() => setHoja((h) => ({ abierta: true, n: h.n + 1 }))}
            >
              {r.cuota !== null ? (
                <>
                  <span className="min-[400px]:hidden">Guardar con esta cuota</span>
                  <span className="hidden min-[400px]:inline">Guardar en Seguimiento con esta cuota</span>
                </>
              ) : (
                "Seguir línea (sin cuota)"
              )}
            </Boton>
          )}
          {bloqueado ? <p className="-mt-3 text-small text-t3">El partido ya ha empezado: este total solo se podía seguir antes del inicio.</p> : null}

          {/* Factores del modelo */}
          {factores.length ? (
            <details className="group -mx-4 border-t border-line px-4 pt-1 lg:-mx-5 lg:px-5">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-small font-medium text-t2 transition-colors hover:text-t1 lg:min-h-9 [&::-webkit-details-marker]:hidden">
                Factores del modelo
                <IconoChevronAbajo width={16} height={16} className="transition-transform duration-180 group-open:rotate-180" aria-hidden="true" />
              </summary>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 pb-1 text-small">
                {factores.map((f) => (
                  <div key={f.etiqueta} className="contents">
                    <dt className="text-t3">
                      {f.etiqueta}
                      {f.ayuda ? <span className="block text-[12px] leading-4 text-t3/80">{f.ayuda}</span> : null}
                    </dt>
                    <dd className="text-right text-t1 tabular-nums">{f.valor}</dd>
                  </div>
                ))}
              </dl>
              {estimacion.avisos.length ? (
                <ul className="mt-2 space-y-1 text-small text-t3">
                  {estimacion.avisos.map((a) => (
                    <li key={a}>· {a}</li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-2 text-small text-t3">Temporada del modelo: {etiquetaTemporada(estimacion.muestra.temporada)}.</p>
            </details>
          ) : null}
        </div>
      )}

      <p className="mt-4 text-small text-t3">Estimación estadística, no garantía · +18 · Juega con responsabilidad.</p>

      {hoja.n > 0 ? (
        <HojaGuardarLinea
          key={hoja.n}
          abierta={hoja.abierta}
          onCerrar={() => setHoja((h) => ({ ...h, abierta: false }))}
          base={base}
          partido={partido}
          cuotaInicial={cuotaTxt}
          stakeInicialU={stakeEdit}
          etiquetaLinea={titulo}
        />
      ) : null}
    </Panel>
  );
}
