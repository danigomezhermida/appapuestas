"use client";

/**
 * «★ Seguir» de la tarjeta de Tendencias (DISENO §2.1 · §2.4): abre la hoja de guardado
 * (modo Partido próximo / Radar fijo, cuota opcional con EV en vivo, stake y nota) y
 * confirma con el toast «Línea guardada · Ver». Si la línea ya está seguida, el botón
 * pasa a «Siguiendo» y lleva a Seguimiento.
 */
import Link from "next/link";
import { useMemo, useState } from "react";
import { Boton, claseBoton, cx, NumberField, Segmented, Sheet, Stepper, toast } from "@/components/ui";
import { IconoSeguimiento } from "@/components/ui/Iconos";
import { valorUnidadEur } from "@/lib/engine/banca";
import { calcularValor } from "@/lib/engine/valor";
import { formatCuota, formatCuotaMinima, formatEur, formatEV, formatPct, formatU, parseCuota } from "@/lib/format";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { buscarLineaPendiente, LIMITES_LINEA, stakeHoyU, type NuevaLinea } from "@/lib/storage/lineas";
import type { ModoSeguimiento } from "@/lib/types";

const STAKE_MAX_U = 100;

export function SeguirTendencia({
  linea,
  descripcion,
  partidoTexto,
}: {
  /** Línea base en modo «partido» (con su partido y contexto). */
  linea: NuevaLinea;
  /** «Jonas Haddon · Remates · Más de 1,5». */
  descripcion: string;
  /** «vs Netherfold U. · dom, 20 dic · 15:00». */
  partidoTexto: string;
}) {
  const hidratado = useHidratado();
  const { lineas, agregar } = useLineasSeguidas();
  const { banca } = useBanca();
  const [abierta, setAbierta] = useState(false);
  const [modo, setModo] = useState<ModoSeguimiento>("partido");
  const [cuotaTxt, setCuotaTxt] = useState("");
  const [stake, setStake] = useState<number | null>(null);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Los totales de partido (BTTS) sólo tienen sentido ligados a ese partido.
  const soloPartido = linea.tipo_objetivo === "partido";
  const modoEfectivo: ModoSeguimiento = soloPartido ? "partido" : modo;
  const cuota = parseCuota(cuotaTxt);
  const p = linea.p_modelo ?? null;
  const pPush = linea.contexto?.p_push ?? 0;
  const hoyU = hidratado ? stakeHoyU(lineas) : 0;
  const r = useMemo(
    () => (p !== null ? calcularValor({ p, pPush, cuota, mercado: linea.mercado, config: banca, stakeHoyU: hoyU }) : null),
    [p, pPush, cuota, linea.mercado, banca, hoyU],
  );
  const unidad = valorUnidadEur(banca);
  const stakeU = cuota !== null ? (stake ?? r?.stake?.u ?? 0) : null;
  const stakeEur = stakeU !== null ? Math.round(stakeU * unidad * 100) / 100 : null;

  const nueva: NuevaLinea = {
    ...linea,
    modo: modoEfectivo,
    partido_id: modoEfectivo === "partido" ? (linea.partido_id ?? null) : null,
    cuota_manual: cuota,
    ev_calculado: r?.ev ?? null,
    stake_u: stakeU,
    stake_eur: stakeEur,
    nota: nota.trim() || null,
    contexto: linea.contexto
      ? {
          ...linea.contexto,
          subtitulo: modoEfectivo === "partido" ? linea.contexto.subtitulo : "Radar fijo",
          fecha_utc: modoEfectivo === "partido" ? linea.contexto.fecha_utc : null,
        }
      : null,
  };
  const existente = hidratado ? buscarLineaPendiente(lineas, linea) : null;

  function abrir() {
    setError(null);
    setCuotaTxt("");
    setStake(null);
    setNota("");
    setModo("partido");
    setAbierta(true);
  }

  function guardar() {
    setError(null);
    if (stakeU !== null && (stakeU > STAKE_MAX_U || stakeU * unidad >= LIMITES_LINEA.stake_eur)) {
      setError(`El stake debe estar entre 0 y ${STAKE_MAX_U}u.`);
      return;
    }
    try {
      agregar(nueva);
      setAbierta(false);
      toast({
        mensaje: "Línea guardada",
        detalle: modoEfectivo === "partido" ? descripcion : `${descripcion} · Radar fijo`,
        accion: { etiqueta: "Ver", href: "/seguimiento" },
      });
    } catch (e) {
      setError((e as Error).message || "No se pudo guardar la línea.");
    }
  }

  if (existente) {
    return (
      <Link
        href="/seguimiento"
        title="Ya sigues esta línea. Ver en Seguimiento"
        className={cx(claseBoton("secundario", "sm"), "border-pos/40 text-pos hover:bg-pos-soft")}
      >
        <IconoSeguimiento fill="currentColor" />
        Siguiendo
      </Link>
    );
  }

  const evTono = r?.ev == null ? "text-t1" : r.ev >= banca.ev_minimo ? "text-pos" : r.ev > 0 ? "text-warn" : "text-neg";

  return (
    <>
      <Boton variante="secundario" tamano="sm" icono={<IconoSeguimiento />} onClick={abrir} disabled={!hidratado} aria-label={`Seguir ${descripcion}`}>
        Seguir
      </Boton>
      <Sheet
        abierta={abierta}
        onCerrar={() => setAbierta(false)}
        titulo="Seguir línea"
        descripcion={descripcion}
        pie={
          <div className="space-y-2">
            {error ? (
              <p role="alert" className="text-small text-warn">
                {error}
              </p>
            ) : null}
            <Boton variante="primario" tamano="lg" bloque icono={<IconoSeguimiento />} onClick={guardar}>
              {cuota !== null ? "Guardar en Seguimiento con esta cuota" : "Seguir línea (sin cuota)"}
            </Boton>
          </div>
        }
      >
        <div className="space-y-5">
          <dl className="grid grid-cols-3 gap-3 rounded-panel border border-line bg-s1 p-3">
            <div className="min-w-0">
              <dt className="text-label text-t3">p modelo</dt>
              <dd data-num className="text-data-md text-t1">
                {formatPct(p, 1)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-label text-t3">Justa</dt>
              <dd data-num className="text-data-md text-t1">
                {formatCuota(r?.cuota_justa)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-label text-t3">Desde</dt>
              <dd data-num className="text-data-md text-pos">
                {formatCuotaMinima(r?.cuota_minima_valor)}
              </dd>
            </div>
          </dl>

          {soloPartido ? (
            <p className="text-small text-t2">{partidoTexto}</p>
          ) : (
            <Segmented<ModoSeguimiento>
              etiqueta="Seguir en"
              mostrarEtiqueta
              bloque
              opciones={[
                { clave: "partido", etiqueta: "Partido próximo", title: partidoTexto },
                { clave: "radar", etiqueta: "Radar fijo", title: "Se sigue jornada a jornada" },
              ]}
              valor={modo}
              onCambio={setModo}
            />
          )}

          <div>
            <NumberField
              etiqueta="Tu cuota (opcional)"
              valor={cuotaTxt}
              onCambio={(t) => {
                setCuotaTxt(t);
                setStake(null);
              }}
              parsear={parseCuota}
              mensajeInvalido="Escribe una cuota decimal mayor que 1 (p. ej. 1,85)."
              placeholder="1,85"
              limpiable
              onEnter={guardar}
            />
            {cuota !== null && r ? (
              <p className="mt-2 flex items-baseline justify-between gap-3 text-small text-t3">
                <span>EV con tu cuota</span>
                <span data-num className={cx("text-data-lg", evTono)}>
                  {formatEV(r.ev)}
                </span>
              </p>
            ) : null}
          </div>

          {cuota !== null ? (
            <div className="flex items-end justify-between gap-3">
              <Stepper
                etiqueta="Stake"
                mostrarEtiqueta
                valor={stakeU ?? 0}
                onCambio={setStake}
                min={0}
                max={STAKE_MAX_U}
                paso={0.25}
                redondeo={(v) => Math.round(v * 4) / 4}
                sufijo="u"
                textoValor={`${formatU(stakeU)} (${formatEur(stakeEur)})`}
              />
              <p data-num className="pb-2 text-small text-t2">
                = {formatEur(stakeEur)}
              </p>
            </div>
          ) : null}

          <label className="block">
            <span className="mb-1.5 block text-label text-t3">Nota (opcional)</span>
            <textarea
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              rows={2}
              maxLength={280}
              placeholder="Por qué te interesa esta línea…"
              className="block w-full resize-none rounded-ctl border border-line-2 bg-s1 px-3 py-2 text-body text-t1 placeholder:text-t3 focus-visible:outline-offset-0"
            />
          </label>
          <p className="text-[12px] leading-4 text-t3">Estimación estadística, no garantía · +18</p>
        </div>
      </Sheet>
    </>
  );
}
