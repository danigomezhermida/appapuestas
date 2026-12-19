"use client";

/**
 * Hoja única de guardado (DISENO §2.1): toda acción «★ Seguir línea» abre esta hoja.
 * Modo (Partido próximo / Radar fijo), cuota opcional (EV en vivo), stake en u (= €) y nota;
 * al guardar cierra y confirma con el toast «Línea guardada · Ver».
 *
 * Se monta en un portal sobre <body> (puede abrirse desde una fila de tabla o una tarjeta
 * enlazada) y corta la propagación de eventos de React hacia el disparador.
 * Para empezar con el estado limpio en cada apertura, móntala con `key` distinta.
 */
import Link from "next/link";
import { useId, useState, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { Boton, claseBoton, NumberField, Segmented, Sheet, Stepper, toast } from "@/components/ui";
import { cx } from "@/components/ui/basicos";
import { IconoSeguimiento } from "@/components/ui/Iconos";
import { valorUnidadEur } from "@/lib/engine/banca";
import { calcularValor } from "@/lib/engine/valor";
import { formatEur, formatEV, formatFechaHora, formatLineaMercado, formatNumeroCompacto, formatPct, formatU, parseCuota } from "@/lib/format";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, LIMITES_LINEA, stakeHoyU, type NuevaLinea } from "@/lib/storage/lineas";
import type { ModoSeguimiento } from "@/lib/types";
import type { PartidoCalculadora } from "./CalculadoraValor";

/** Tope del stake manual (igual que el editor de Seguimiento). */
export const STAKE_MAX_U = 100;

export interface PropsHojaGuardar {
  abierta: boolean;
  onCerrar: () => void;
  /** Línea base (objetivo, mercado, línea, lado, p del modelo y contexto). `modo` es el preferido. */
  base: NuevaLinea;
  /** Partido para el modo «Partido próximo» (null ⇒ sólo radar). */
  partido: PartidoCalculadora | null;
  /** Texto de cuota con el que abrir (la de la calculadora). */
  cuotaInicial?: string;
  /** Stake elegido en la calculadora (u); null ⇒ el recomendado. */
  stakeInicialU?: number | null;
  /** Línea legible para la cabecera («Remates · Más de 1,5»). */
  etiquetaLinea?: string;
}

function parar(e: SyntheticEvent) {
  e.stopPropagation();
}

export function HojaGuardarLinea(props: PropsHojaGuardar) {
  const hidratado = useHidratado();
  if (!hidratado || typeof document === "undefined") return null;
  return createPortal(
    <div onClick={parar} onPointerDown={parar} onKeyDown={parar}>
      <Formulario {...props} />
    </div>,
    document.body,
  );
}

function Formulario({ abierta, onCerrar, base, partido, cuotaInicial = "", stakeInicialU = null, etiquetaLinea }: PropsHojaGuardar) {
  const uid = useId();
  const { banca } = useBanca();
  const { lineas, agregar } = useLineasSeguidas();
  const soloPartido = base.tipo_objetivo === "partido";
  const partidoDisponible = !!partido && !partido.empezado;
  const [modo, setModo] = useState<ModoSeguimiento>(soloPartido || (base.modo === "partido" && partidoDisponible) ? "partido" : "radar");
  const [cuotaTxt, setCuotaTxt] = useState(cuotaInicial);
  const [stakeEdit, setStakeEdit] = useState<number | null>(stakeInicialU);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);

  const p = base.p_modelo ?? null;
  const pPush = base.contexto?.p_push ?? 0;
  const cuota = parseCuota(cuotaTxt);
  const hoyU = stakeHoyU(lineas);
  const r = p !== null ? calcularValor({ p, pPush, cuota, mercado: base.mercado, config: banca, stakeHoyU: hoyU }) : null;
  const unidad = valorUnidadEur(banca);
  const stakeU = cuota !== null ? (stakeEdit ?? r?.stake?.u ?? 0) : null;
  const stakeEur = stakeU !== null ? Math.round(stakeU * unidad * 100) / 100 : null;

  const modoEfectivo: ModoSeguimiento = soloPartido ? "partido" : modo === "partido" && !partidoDisponible ? "radar" : modo;
  const bloqueado = soloPartido && !partidoDisponible;
  const nueva: NuevaLinea = {
    ...base,
    modo: modoEfectivo,
    partido_id: modoEfectivo === "partido" ? (partido?.id ?? null) : null,
    lado: base.lado ?? "mas",
    cuota_manual: cuota,
    ev_calculado: cuota !== null ? (r?.ev ?? null) : null,
    stake_u: stakeU,
    stake_eur: stakeU !== null && stakeEur !== null && stakeEur < LIMITES_LINEA.stake_eur ? stakeEur : null,
    nota: nota.trim() || null,
    contexto: {
      titulo: base.contexto?.titulo ?? etiquetaLinea ?? "Línea",
      subtitulo: modoEfectivo === "partido" && partido ? partido.titulo : "Radar fijo",
      fecha_utc: modoEfectivo === "partido" && partido ? partido.fecha_utc : null,
      liga_id: partido?.liga_id ?? base.contexto?.liga_id ?? null,
      p_push: pPush > 0 ? pPush : null,
    },
  };
  const existente = buscarLineaPendiente(lineas, nueva);

  function guardar() {
    setError(null);
    try {
      agregar(nueva);
      onCerrar();
      toast({
        mensaje: "Línea guardada",
        detalle: `${nueva.contexto?.titulo ?? ""}${modoEfectivo === "radar" ? " · Radar fijo" : ""}`,
        accion: { etiqueta: "Ver", href: "/seguimiento" },
      });
    } catch (e) {
      setError((e as Error).message || "No se pudo guardar la línea.");
    }
  }

  const evTono = r?.ev == null ? "text-t1" : r.ev >= banca.ev_minimo ? "text-pos" : r.ev > 0 ? "text-warn" : "text-neg";
  const lineaTxt = etiquetaLinea ?? formatLineaMercado(base.mercado, base.linea, base.lado ?? "mas");

  return (
    <Sheet
      abierta={abierta}
      onCerrar={onCerrar}
      titulo="Seguir línea"
      descripcion={base.contexto?.titulo ?? lineaTxt}
      pie={
        existente ? (
          <div className="flex items-center justify-between gap-3">
            <p className="text-small text-t2">Ya sigues esta línea{existente.modo === "radar" ? " en tu radar" : " para este partido"}.</p>
            <Link href="/seguimiento" className={claseBoton("secundario", "md")} onClick={onCerrar}>
              Ver en Seguimiento
            </Link>
          </div>
        ) : (
          <div className="flex gap-2">
            <Boton variante="fantasma" onClick={onCerrar} className="max-lg:hidden">
              Cancelar
            </Boton>
            <Boton
              variante="primario"
              tamano="lg"
              className="flex-1 lg:h-10"
              disabled={bloqueado}
              icono={<IconoSeguimiento className="shrink-0" />}
              onClick={guardar}
            >
              {cuota !== null ? "Guardar con esta cuota" : "Guardar línea"}
            </Boton>
          </div>
        )
      }
    >
      <form
        id={`${uid}-form`}
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!existente && !bloqueado) guardar();
        }}
      >
        {/* Resumen */}
        <div className="flex items-end justify-between gap-3 rounded-panel border border-line bg-s1 px-3.5 py-3">
          <div className="min-w-0">
            <p className="text-label text-t3">Línea</p>
            <p className="mt-1 truncate text-body font-medium text-t1">{lineaTxt}</p>
          </div>
          {p !== null ? (
            <div className="text-right">
              <p className="text-label text-t3">p modelo</p>
              <p className="mt-0.5 text-data-lg text-t1">{formatPct(p)}</p>
            </div>
          ) : null}
        </div>

        {/* Modo */}
        <div>
          <Segmented<ModoSeguimiento>
            etiqueta="Modo de seguimiento"
            mostrarEtiqueta
            bloque
            opciones={[
              { clave: "partido", etiqueta: "Partido próximo", disabled: !partidoDisponible },
              { clave: "radar", etiqueta: "Radar fijo", disabled: soloPartido },
            ]}
            valor={modoEfectivo}
            onCambio={setModo}
          />
          <p className="mt-2 text-small text-t3">
            {bloqueado
              ? "El partido ya ha empezado: los totales de partido solo se pueden seguir antes del inicio."
              : modoEfectivo === "partido" && partido
                ? `Se resuelve sola al terminar ${partido.titulo} (${formatFechaHora(partido.fecha_utc)}).`
                : "Seguimiento continuo jornada a jornada, sin partido concreto."}
          </p>
        </div>

        {/* Cuota */}
        <div>
          <NumberField
            etiqueta="Tu cuota (opcional)"
            valor={cuotaTxt}
            onCambio={(t) => {
              setCuotaTxt(t);
              setStakeEdit(null);
            }}
            parsear={parseCuota}
            tamano="md"
            placeholder="p. ej. 1,96"
            mensajeInvalido="Escribe una cuota decimal entre 1 y 1000 (p. ej. 1,96)."
            ayuda={
              cuota !== null && r ? (
                <>
                  EV <span className={cx("font-semibold tabular-nums", evTono)}>{formatEV(r.ev)}</span>
                  {r.stake ? (
                    <>
                      {" "}· recomendado <span className="tabular-nums">{formatU(r.stake.u)}</span>
                    </>
                  ) : null}
                </>
              ) : (
                "Sin cuota se guarda solo para seguirla (sin stake ni EV)."
              )
            }
          />
        </div>

        {/* Stake */}
        {cuota !== null && stakeU !== null ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Stepper
                etiqueta="Stake"
                mostrarEtiqueta
                valor={stakeU}
                onCambio={setStakeEdit}
                min={0}
                max={STAKE_MAX_U}
                paso={0.25}
                sufijo="u"
                textoValor={`${formatNumeroCompacto(stakeU, 2)} unidades, ${formatEur(stakeEur)}`}
              />
              <p className="text-right text-small text-t2">
                = <span className="text-data-md text-t1">{formatEur(stakeEur)}</span>
                <span className="block text-t3">1u = {formatEur(unidad)}</span>
              </p>
            </div>
            {stakeEdit !== null && r?.stake && Math.abs(stakeEdit - r.stake.u) > 1e-9 ? (
              <button
                type="button"
                onClick={() => setStakeEdit(null)}
                className="mt-1 -ml-1 inline-flex min-h-9 items-center rounded-ctl px-1 text-small font-medium text-t2 hover:text-t1"
              >
                Volver al recomendado ({formatU(r.stake.u)})
              </button>
            ) : null}
          </div>
        ) : null}

        {/* Nota */}
        <div>
          <label htmlFor={`${uid}-nota`} className="mb-1.5 block text-label text-t3">
            Nota (opcional)
          </label>
          <textarea
            id={`${uid}-nota`}
            rows={2}
            maxLength={200}
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="p. ej. rotaciones, clima…"
            className="block w-full resize-none rounded-ctl border border-line-2 bg-s3 px-3 py-2.5 text-body text-t1 placeholder:text-t3/70 focus:border-pos focus:bg-s1 claro:bg-s1 focus:outline-2 focus:outline-offset-2 focus:outline-focus"
          />
        </div>

        {error ? (
          <p role="alert" className="text-small text-neg">
            {error}
          </p>
        ) : null}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  );
}
