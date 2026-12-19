"use client";

/**
 * Calculadora de valor (PLAN §5.2) reutilizable en fichas de jugador y equipo.
 *  - Sin cuota: p («Estimación del modelo»), cuota justa y cuota mínima con valor.
 *  - Con «Tu cuota» (acepta coma): EV, probabilidad implícita, discrepancia, alertas y
 *    stake recomendado en u y € (editable) según tu banca (localStorage).
 *  - «★ Seguir línea»: modo Partido próximo / Radar fijo + nota opcional.
 */
import Link from "next/link";
import { useId, useMemo, useState } from "react";
import { IconoAviso, IconoSeguimiento } from "@/components/ui/Iconos";
import { cx, Insignia, Tarjeta } from "@/components/ui/basicos";
import { valorUnidadEur } from "@/lib/engine/banca";
import type { Muestra } from "@/lib/engine/modelo";
import { calcularValor, probabilidadPush, type Alerta } from "@/lib/engine/valor";
import type { RachaVsRealidad } from "@/lib/engine/ventanas";
import {
  formatCuota,
  formatEur,
  formatEV,
  formatFechaHora,
  formatNumero,
  formatNumeroCompacto,
  formatPct,
  formatPuntos,
  formatU,
  parseCuota,
  parseDecimal,
  parseImporte,
} from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, LIMITES_LINEA, stakeHoyU, type NuevaLinea } from "@/lib/storage/lineas";

/** Tope del stake manual (igual que el editor de Seguimiento). */
const STAKE_MAX_U = 100;
import type { ModoSeguimiento } from "@/lib/types";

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
}

const TONO_ALERTA: Record<Alerta["nivel"], { clase: string; etiqueta: string }> = {
  bloqueo: { clase: "border-rojo/30 bg-rojo/10 text-rojo", etiqueta: "Filtro" },
  aviso: { clase: "border-aviso/30 bg-aviso/10 text-aviso", etiqueta: "Aviso" },
  info: { clase: "border-info/30 bg-info/10 text-info", etiqueta: "Info" },
};

function textoMuestra(m: Muestra): string {
  const partes = [`${m.partidos} ${m.partidos === 1 ? "partido" : "partidos"}`];
  if (m.minutos !== null) partes.push(`${formatNumero(m.minutos, 0)} min`);
  partes.push(etiquetaTemporada(m.temporada));
  let t = partes.join(" · ");
  if (m.usa_temporada_anterior) t += ` (+ temp. anterior en el prior: ${m.partidos_temporada_anterior} partidos)`;
  return t;
}

export function CalculadoraValor(props: PropsCalculadora) {
  const { titulo, estimacion, factores, racha, objetivo, partido, contextoTitulo } = props;
  const uid = useId();
  const { banca } = useBanca();
  const { lineas, agregar } = useLineasSeguidas();
  const hidratado = useHidratado();

  const [cuotaTxt, setCuotaTxt] = useState("");
  const [stakeEdit, setStakeEdit] = useState<{ campo: "u" | "eur"; texto: string } | null>(null);
  // Los totales de partido sólo tienen sentido ligados a ESE partido (sin radar).
  const soloPartido = objetivo.tipo_objetivo === "partido";
  const modoDefecto: ModoSeguimiento = soloPartido || (partido && !partido.empezado) ? "partido" : "radar";
  const [modo, setModo] = useState<ModoSeguimiento>(modoDefecto);
  const [nota, setNota] = useState("");
  const [mensaje, setMensaje] = useState<{ tipo: "ok" | "error"; texto: string } | null>(null);

  const cuota = parseCuota(cuotaTxt);
  const cuotaInvalida = cuotaTxt.trim() !== "" && cuota === null;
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

  // Stake efectivo (recomendado o editado por el usuario)
  let stakeU: number | null = r?.stake?.u ?? null;
  let stakeInvalido = false;
  if (stakeEdit) {
    // En euros el punto es separador de miles ('1.000' = 1000 €); en unidades, decimal.
    const n = stakeEdit.campo === "eur" ? parseImporte(stakeEdit.texto) : parseDecimal(stakeEdit.texto);
    if (n === null || n < 0) stakeInvalido = stakeEdit.texto.trim() !== "";
    stakeU = n === null || n < 0 ? null : stakeEdit.campo === "u" ? n : unidad > 0 ? n / unidad : null;
    if (stakeU !== null && (stakeU > STAKE_MAX_U || stakeU * unidad >= LIMITES_LINEA.stake_eur)) {
      stakeInvalido = true;
      stakeU = null;
    }
  }
  /** EV absurdo (> +100 %): casi siempre una coma decimal olvidada en la cuota. */
  const evSospechoso = r?.ev !== null && r?.ev !== undefined && r.ev > 1;
  const stakeEur = stakeU !== null ? Math.round(stakeU * unidad * 100) / 100 : null;

  const modoEfectivo: ModoSeguimiento = soloPartido ? "partido" : modo === "partido" && (!partido || partido.empezado) ? "radar" : modo;
  /** No se puede seguir: total de partido cuyo partido ya empezó (o no existe). */
  const bloqueado = soloPartido && (!partido || partido.empezado);
  const nueva: NuevaLinea = {
    modo: modoEfectivo,
    partido_id: modoEfectivo === "partido" ? (partido?.id ?? null) : null,
    tipo_objetivo: objetivo.tipo_objetivo,
    jugador_id: objetivo.jugador_id ?? null,
    equipo_id: objetivo.equipo_id ?? null,
    mercado: objetivo.mercado,
    linea: objetivo.linea,
    lado: objetivo.lado ?? "mas",
    p_modelo: estimacion?.p ?? null,
    cuota_manual: cuota,
    ev_calculado: r?.ev ?? null,
    stake_u: cuota !== null ? stakeU : null,
    stake_eur: cuota !== null ? stakeEur : null,
    nota: nota.trim() || null,
    contexto: {
      titulo: contextoTitulo,
      subtitulo: modoEfectivo === "partido" && partido ? partido.titulo : "Radar fijo",
      fecha_utc: modoEfectivo === "partido" && partido ? partido.fecha_utc : null,
      liga_id: partido?.liga_id ?? null,
      p_push: pPush > 0 ? pPush : null,
    },
  };
  const existente = hidratado ? buscarLineaPendiente(lineas, nueva) : null;

  function guardar() {
    setMensaje(null);
    if (stakeInvalido) {
      setMensaje({ tipo: "error", texto: `Revisa el stake: debe ser un número entre 0 y ${STAKE_MAX_U}u.` });
      return;
    }
    try {
      agregar(nueva);
      setMensaje({
        tipo: "ok",
        texto: modoEfectivo === "partido" ? "Línea guardada para el próximo partido." : "Línea guardada en tu radar fijo.",
      });
      setNota("");
    } catch (e) {
      setMensaje({ tipo: "error", texto: (e as Error).message || "No se pudo guardar la línea." });
    }
  }

  const evTono = r?.ev === null || r?.ev === undefined ? "text-texto" : r.ev >= banca.ev_minimo ? "text-verde" : r.ev > 0 ? "text-aviso" : "text-rojo";

  return (
    <Tarjeta className="p-4" as="section">
      <header className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-texto">Calculadora de valor</h2>
          <p className="truncate text-xs text-texto-3">{titulo}</p>
        </div>
        <Link
          href="/seguimiento/banca"
          className="-my-2 inline-flex min-h-10 shrink-0 items-center text-xs font-medium text-texto-2 underline-offset-2 hover:text-acento hover:underline lg:my-0 lg:min-h-0"
        >
          Mi banca
        </Link>
      </header>

      {!estimacion || !r ? (
        <p className="text-sm text-texto-2">Sin datos suficientes para estimar esta línea.</p>
      ) : (
        <>
          {/* p del modelo */}
          <div className="rounded-lg bg-superficie-2 p-3">
            <p className="text-xs font-medium text-texto-3">Estimación del modelo</p>
            <p className="num mt-0.5 text-3xl font-semibold tracking-tight text-texto">{formatPct(r.p)}</p>
            <p className="mt-0.5 text-xs text-texto-3">Muestra: {textoMuestra(estimacion.muestra)}</p>
            {r.p_push > 0.0005 ? (
              <p className="mt-0.5 text-xs text-texto-3">
                Línea entera: {formatPct(r.p_push)} de empate con la línea (push, se devuelve el stake). EV y cuotas ya lo tienen en cuenta.
              </p>
            ) : null}
            <details className="group mt-2">
              <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 text-xs font-medium text-texto-2 hover:text-texto lg:min-h-0 [&::-webkit-details-marker]:hidden">
                <span className="inline-block transition-transform group-open:rotate-90" aria-hidden="true">
                  ›
                </span>{" "}
                Factores del modelo
              </summary>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-xs">
                {factores.map((f) => (
                  <div key={f.etiqueta} className="contents">
                    <dt className="text-texto-3" title={f.ayuda}>
                      {f.etiqueta}
                    </dt>
                    <dd className="num text-right text-texto-2">{f.valor}</dd>
                  </div>
                ))}
              </dl>
              {estimacion.avisos.length ? (
                <ul className="mt-2 space-y-1 text-xs text-texto-3">
                  {estimacion.avisos.map((a) => (
                    <li key={a}>· {a}</li>
                  ))}
                </ul>
              ) : null}
            </details>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-lg border border-borde p-2.5">
              <dt className="text-xs text-texto-3">Cuota justa</dt>
              <dd className="num text-lg font-semibold text-texto">{formatCuota(r.cuota_justa)}</dd>
            </div>
            <div className="rounded-lg border border-borde p-2.5">
              <dt className="text-xs text-texto-3" title={`max(${formatCuota(banca.cuota_minima)}; (1 + ${formatEV(banca.ev_minimo, 0)}) / p)`}>
                Cuota mín. con valor
              </dt>
              <dd className="num text-lg font-semibold text-acento">{formatCuota(r.cuota_minima_valor)}</dd>
            </div>
          </dl>

          {/* Tu cuota */}
          <div className="mt-3">
            <label htmlFor={`${uid}-cuota`} className="mb-1 block text-xs font-medium text-texto-2">
              Tu cuota
            </label>
            <input
              id={`${uid}-cuota`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="p. ej. 1,96"
              value={cuotaTxt}
              onChange={(e) => {
                setCuotaTxt(e.target.value);
                setStakeEdit(null);
                setMensaje(null);
              }}
              aria-invalid={cuotaInvalida}
              aria-describedby={`${uid}-cuota-ayuda`}
              className={cx(
                "num h-10 w-full rounded-lg border bg-superficie-2 px-3 text-base font-semibold text-texto placeholder:font-normal placeholder:text-texto-3",
                cuotaInvalida ? "border-rojo/60" : "border-borde-fuerte",
              )}
            />
            <p id={`${uid}-cuota-ayuda`} className={cx("mt-1 text-xs", cuotaInvalida ? "text-rojo" : evSospechoso ? "text-aviso" : "text-texto-3")}>
              {cuotaInvalida
                ? "Escribe una cuota decimal entre 1 y 1000 (p. ej. 1,96)."
                : evSospechoso
                  ? "EV por encima del +100 %: ¿has escrito bien la cuota? Usa coma decimal (1,96, no 196)."
                  : "La que ves en tu casa de apuestas. Acepta coma decimal."}
            </p>
          </div>

          {r.cuota !== null ? (
            <div aria-live="polite">
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">EV</dt>
                  <dd className={cx("num text-base font-semibold", evTono)}>{formatEV(r.ev)}</dd>
                </div>
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">Implícita</dt>
                  <dd className="num text-base font-semibold text-texto">{formatPct(r.implicita)}</dd>
                </div>
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">Discrepancia</dt>
                  <dd className="num text-base font-semibold text-texto">{formatPuntos(r.discrepancia)}</dd>
                </div>
              </dl>
            </div>
          ) : null}

          {r.alertas.length ? (
            <ul className="mt-3 space-y-1.5" aria-label="Alertas">
              {r.alertas.map((a) => (
                <li key={a.tipo} className={cx("flex gap-2 rounded-lg border px-2.5 py-1.5 text-xs leading-snug", TONO_ALERTA[a.nivel].clase)}>
                  <IconoAviso width={14} height={14} className="mt-px shrink-0" />
                  <span>
                    <strong className="font-semibold">{TONO_ALERTA[a.nivel].etiqueta}: </strong>
                    <span className="text-texto-2">{a.mensaje}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : null}

          {r.cuota !== null && r.stake ? (
            <fieldset className="mt-3 rounded-lg border border-borde p-3">
              <legend className="px-1 text-xs font-medium text-texto-2">Stake</legend>
              <p className="mb-2 text-xs text-texto-3">
                Recomendado: <span className="num font-semibold text-texto">{formatU(r.stake.u)}</span> ={" "}
                <span className="num font-semibold text-texto">{formatEur(r.stake.eur)}</span>
                {r.stake.tramo ? ` (tramo EV ≥ ${formatEV(r.stake.tramo.ev_min, 0)})` : r.pasa_filtros ? " (EV por debajo del primer tramo)" : " (no pasa tus filtros)"}
                {" · "}1u = {formatEur(unidad)}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor={`${uid}-u`} className="mb-1 block text-[11px] text-texto-3">
                    Unidades (u)
                  </label>
                  <input
                    id={`${uid}-u`}
                    type="text"
                    inputMode="decimal"
                    value={stakeEdit?.campo === "u" ? stakeEdit.texto : stakeU !== null ? formatNumeroCompacto(stakeU, 2) : ""}
                    onChange={(e) => setStakeEdit({ campo: "u", texto: e.target.value })}
                    aria-invalid={stakeInvalido && stakeEdit?.campo === "u"}
                    aria-describedby={`${uid}-stake-ayuda`}
                    className="num h-10 lg:h-9 w-full rounded-lg border border-borde-fuerte bg-superficie-2 px-2.5 text-base lg:text-sm text-texto"
                  />
                </div>
                <div>
                  <label htmlFor={`${uid}-eur`} className="mb-1 block text-[11px] text-texto-3">
                    Euros (€)
                  </label>
                  <input
                    id={`${uid}-eur`}
                    type="text"
                    inputMode="decimal"
                    value={stakeEdit?.campo === "eur" ? stakeEdit.texto : stakeEur !== null ? formatNumero(stakeEur, 2) : ""}
                    onChange={(e) => setStakeEdit({ campo: "eur", texto: e.target.value })}
                    aria-invalid={stakeInvalido && stakeEdit?.campo === "eur"}
                    aria-describedby={`${uid}-stake-ayuda`}
                    className="num h-10 lg:h-9 w-full rounded-lg border border-borde-fuerte bg-superficie-2 px-2.5 text-base lg:text-sm text-texto"
                  />
                </div>
              </div>
              <p id={`${uid}-stake-ayuda`} className={cx("mt-1 text-[11px]", stakeInvalido ? "text-rojo" : "text-texto-3")}>
                {stakeInvalido
                  ? `Stake entre 0 y ${STAKE_MAX_U}u (euros con coma decimal; el punto separa miles: 1.000 = mil €).`
                  : null}
              </p>
              {stakeEdit ? (
                <button
                  type="button"
                  onClick={() => setStakeEdit(null)}
                  className="-my-1 inline-flex min-h-10 items-center text-xs font-medium text-texto-2 hover:text-acento lg:my-0 lg:min-h-0"
                >
                  Volver al recomendado
                </button>
              ) : null}
              <p className="mt-2 text-[11px] text-texto-3">
                Hoy llevas {formatU(hoyU)} de un tope diario de {formatU(r.stake.tope_diario_u)}.
              </p>
            </fieldset>
          ) : null}

          {/* Seguir línea */}
          <fieldset className="mt-3 border-t border-borde pt-3">
            <legend className="sr-only">Seguir línea</legend>
            <div role="radiogroup" aria-label="Modo de seguimiento" className="grid grid-cols-2 gap-1 rounded-lg border border-borde bg-superficie p-0.5">
              {(
                [
                  { m: "partido" as const, t: "Partido próximo", off: !partido || partido.empezado },
                  { m: "radar" as const, t: "Radar fijo", off: soloPartido },
                ]
              ).map((o) => (
                <label
                  key={o.m}
                  className={cx(
                    "relative flex h-10 lg:h-8 cursor-pointer items-center justify-center rounded-md text-xs font-medium transition-colors has-focus-visible:outline-2 has-focus-visible:outline-acento",
                    modoEfectivo === o.m ? "bg-superficie-3 text-texto" : "text-texto-2 hover:text-texto",
                    o.off && "cursor-not-allowed opacity-40",
                  )}
                >
                  <input
                    type="radio"
                    name={`${uid}-modo`}
                    value={o.m}
                    checked={modoEfectivo === o.m}
                    disabled={o.off}
                    onChange={() => setModo(o.m)}
                    className="sr-only"
                  />
                  {o.t}
                </label>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-texto-3">
              {bloqueado
                ? "El partido ya ha empezado: los totales de partido solo se pueden seguir antes del inicio."
                : modoEfectivo === "partido" && partido
                  ? `Se resuelve sola al terminar ${partido.titulo} (${formatFechaHora(partido.fecha_utc)}).`
                  : "Seguimiento continuo jornada a jornada, sin partido concreto."}
            </p>
            <label htmlFor={`${uid}-nota`} className="mt-2 mb-1 block text-[11px] text-texto-3">
              Nota (opcional)
            </label>
            <input
              id={`${uid}-nota`}
              type="text"
              maxLength={200}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              placeholder="p. ej. rotaciones, clima…"
              className="h-10 lg:h-9 w-full rounded-lg border border-borde bg-superficie-2 px-2.5 text-base lg:text-sm text-texto placeholder:text-texto-3"
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {existente ? (
                <Link
                  href="/seguimiento"
                  className="inline-flex h-10 lg:h-9 items-center gap-1.5 rounded-lg border border-acento/40 bg-acento-suave px-3 text-sm font-semibold text-acento hover:bg-acento/20"
                >
                  <IconoSeguimiento width={16} height={16} fill="currentColor" />
                  Siguiendo · ver
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={guardar}
                  disabled={!hidratado || bloqueado}
                  className="inline-flex h-10 lg:h-9 items-center gap-1.5 rounded-lg bg-acento px-3 text-sm font-semibold text-fondo transition-colors hover:bg-acento-fuerte disabled:opacity-60"
                >
                  <IconoSeguimiento width={16} height={16} />
                  Seguir línea
                </button>
              )}
              {cuota === null ? <Insignia>Sin cuota: solo seguimiento</Insignia> : null}
            </div>
            <p role="status" aria-live="polite" className="mt-2 min-h-4 text-xs">
              {mensaje ? (
                <span className={mensaje.tipo === "ok" ? "text-acento" : "text-rojo"}>
                  {mensaje.texto}{" "}
                  {mensaje.tipo === "ok" ? (
                    <Link href="/seguimiento" className="underline underline-offset-2">
                      Ver Seguimiento
                    </Link>
                  ) : null}
                </span>
              ) : null}
            </p>
          </fieldset>
        </>
      )}
      <p className="mt-2 text-[11px] leading-relaxed text-texto-3">
        Estimación estadística del modelo, no una garantía. +18 · Juega con responsabilidad.
      </p>
    </Tarjeta>
  );
}
