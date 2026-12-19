"use client";

/**
 * Edición de una línea seguida en una hoja (Sheet): cuota → EV en vivo, stake (sigue al
 * recomendado hasta que lo tocas) y nota. Guarda con un toast «Línea actualizada».
 */
import { useId, useState } from "react";
import { Boton, NumberField, Sheet, toast } from "@/components/ui";
import { valorUnidadEur, type BancaConfig } from "@/lib/engine/banca";
import { calcularEV, calcularValor } from "@/lib/engine/valor";
import { formatCuota, formatEur, formatEV, formatNumeroCompacto, formatU, parseCuota, parseDecimal } from "@/lib/format";
import { pushLineaGuardada, stakeHoyU, validarLinea, type LineaSeguida } from "@/lib/storage/lineas";

export interface CambiosEditor {
  cuota_manual: number | null;
  ev_calculado: number | null;
  stake_u: number | null;
  stake_eur: number | null;
  nota: string | null;
}

export function HojaEditarLinea({
  linea,
  titulo,
  banca,
  todas,
  onCerrar,
  onGuardar,
}: {
  linea: LineaSeguida | null;
  titulo: string;
  banca: BancaConfig;
  todas: readonly LineaSeguida[];
  onCerrar: () => void;
  onGuardar: (c: CambiosEditor) => void;
}) {
  return (
    <Sheet
      abierta={linea !== null}
      onCerrar={onCerrar}
      titulo="Editar línea"
      descripcion={titulo}
      pie={
        linea ? (
          <div className="flex gap-2">
            <Boton variante="secundario" tamano="lg" className="flex-1" onClick={onCerrar}>
              Cancelar
            </Boton>
            <Boton variante="primario" tamano="lg" className="flex-[2]" type="submit" form={`editor-${linea.client_id}`}>
              Guardar cambios
            </Boton>
          </div>
        ) : null
      }
    >
      {linea ? <Formulario key={linea.client_id} l={linea} banca={banca} todas={todas} onGuardar={onGuardar} /> : null}
    </Sheet>
  );
}

function Formulario({
  l,
  banca,
  todas,
  onGuardar,
}: {
  l: LineaSeguida;
  banca: BancaConfig;
  todas: readonly LineaSeguida[];
  onGuardar: (c: CambiosEditor) => void;
}) {
  const id = useId();
  const [cuotaTxt, setCuotaTxt] = useState(l.cuota_manual ? formatCuota(l.cuota_manual) : "");
  const [stakeTxt, setStakeTxt] = useState(l.stake_u !== null ? formatNumeroCompacto(l.stake_u, 2) : "");
  // Mientras el usuario no toque el stake, sigue al recomendado al cambiar la cuota.
  const [stakeTocado, setStakeTocado] = useState(false);
  const [nota, setNota] = useState(l.nota ?? "");
  const [error, setError] = useState<string | null>(null);
  const unidad = valorUnidadEur(banca);
  // Push de líneas enteras (se devuelve el stake): EV = p·cuota + q − 1, como la calculadora.
  const pPush = pushLineaGuardada(l);
  const otras = todas.filter((x) => x.client_id !== l.client_id);
  const valorCon = (c: number | null) =>
    c !== null && l.p_modelo !== null
      ? calcularValor({ p: l.p_modelo, pPush, cuota: c, mercado: l.mercado, config: banca, stakeHoyU: stakeHoyU(otras) })
      : null;

  const cuota = cuotaTxt.trim() ? parseCuota(cuotaTxt) : null;
  const cuotaInvalida = cuotaTxt.trim() !== "" && cuota === null;
  const stake = stakeTxt.trim() ? parseDecimal(stakeTxt) : null;
  const stakeInvalido = stakeTxt.trim() !== "" && (stake === null || stake < 0 || stake > 100);
  const ev = cuota !== null && l.p_modelo !== null ? calcularEV(l.p_modelo, cuota, pPush) : null;
  const rec = valorCon(cuota)?.stake ?? null;
  const stakeDesajustado =
    cuota !== null && stake !== null && stake > 0 && rec !== null && (stake > rec.u + 1e-9 || (ev !== null && ev < banca.ev_minimo));

  function cambiarCuota(texto: string) {
    setCuotaTxt(texto);
    setError(null);
    if (stakeTocado) return;
    const nueva = texto.trim() ? parseCuota(texto) : null;
    const r = valorCon(nueva)?.stake;
    if (nueva !== null && r) setStakeTxt(formatNumeroCompacto(r.u, 2));
  }

  function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (cuotaInvalida || stakeInvalido) return;
    const u = cuota !== null ? stake : null;
    const cambios: CambiosEditor = {
      cuota_manual: cuota !== null ? Math.round(cuota * 100) / 100 : null,
      ev_calculado: ev !== null ? Math.round(ev * 10000) / 10000 : null,
      stake_u: u !== null ? Math.round(u * 100) / 100 : null,
      stake_eur: u !== null ? Math.round(u * unidad * 100) / 100 : null,
      nota: nota.trim() || null,
    };
    // Mismos límites que las columnas de la tabla (si no, la sincronización fallaría siempre).
    const errores = validarLinea({ ...l, ...cambios });
    if (errores.length) {
      setError(errores.join(" "));
      return;
    }
    onGuardar(cambios);
    toast({ mensaje: "Línea actualizada", detalle: cambios.cuota_manual ? `Cuota ${formatCuota(cambios.cuota_manual)} · EV ${formatEV(cambios.ev_calculado)}` : undefined });
  }

  const tonoEV = ev === null ? "text-t3" : ev >= banca.ev_minimo ? "text-pos" : ev > 0 ? "text-warn" : "text-neg";

  return (
    <form id={`editor-${l.client_id}`} onSubmit={guardar} className="space-y-5" noValidate>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-4">
        <NumberField
          etiqueta="Tu cuota"
          valor={cuotaTxt}
          onCambio={(t) => cambiarCuota(t)}
          parsear={parseCuota}
          mensajeInvalido="Cuota no válida (entre 1,01 y 1000)."
          placeholder="p. ej. 1,96"
          autoFocus
        />
        <div className="pb-1 text-right" data-num>
          <p className="text-label text-t3">EV</p>
          <p className={`text-data-lg ${tonoEV}`}>{formatEV(ev)}</p>
        </div>
      </div>
      <div>
        <NumberField
          etiqueta="Stake"
          tamano="md"
          sufijo="u"
          valor={stakeTxt}
          onCambio={(t) => {
            setStakeTxt(t);
            setStakeTocado(true);
            setError(null);
          }}
          error={stakeInvalido ? "Stake entre 0 y 100u." : null}
          placeholder={cuota === null ? "Sin cuota no hay stake" : "0,5"}
          ayuda={
            cuota === null ? (
              "Escribe la cuota para calcular el stake."
            ) : (
              <span data-num>
                = {formatEur((stake ?? 0) * unidad)} con 1u = {formatEur(unidad)}
              </span>
            )
          }
        />
        {rec && cuota !== null ? (
          <button
            type="button"
            className="mt-2 inline-flex min-h-11 items-center rounded-ctl text-small font-medium text-pos hover:underline lg:min-h-8"
            onClick={() => {
              setStakeTxt(formatNumeroCompacto(rec.u, 2));
              setStakeTocado(false);
            }}
          >
            Usar recomendado: {formatU(rec.u)}
          </button>
        ) : null}
        {stakeDesajustado ? (
          <p className="mt-1 rounded-ctl bg-warn-soft px-3 py-2 text-small text-warn" data-num>
            {ev !== null && ev < banca.ev_minimo
              ? `Con esta cuota el EV (${formatEV(ev)}) está por debajo de tu mínimo: el recomendado es ${formatU(rec?.u ?? 0)}.`
              : `Stake por encima del recomendado (${formatU(rec?.u ?? 0)}) para esta cuota.`}
          </p>
        ) : null}
      </div>
      <div>
        <label htmlFor={`${id}-nota`} className="mb-1.5 block text-label text-t3">
          Nota
        </label>
        <textarea
          id={`${id}-nota`}
          value={nota}
          maxLength={280}
          rows={3}
          onChange={(e) => setNota(e.target.value)}
          placeholder="Casa de apuestas, motivo…"
          className="w-full resize-none rounded-ctl border border-line-2 bg-s3 px-3 py-2.5 text-body text-t1 placeholder:text-t3/70 focus:border-pos focus:bg-s1 claro:bg-s1"
        />
      </div>
      {error ? (
        <p role="alert" className="text-small text-warn">
          {error}
        </p>
      ) : null}
      <p className="text-small text-t3">El € se recalcula con tu unidad actual. Sin cuota la línea es solo de seguimiento y no cuenta para el yield.</p>
    </form>
  );
}
