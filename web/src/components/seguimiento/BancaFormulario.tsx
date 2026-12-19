"use client";

/**
 * Mi Banca y Reglas (/seguimiento/banca): edita la BancaConfig guardada en localStorage.
 * Cada cambio válido se guarda al momento y lo usan todas las calculadoras (useBanca);
 * mientras haya errores no se guarda nada y se indica qué corregir.
 */
import Link from "next/link";
import { useId, useState } from "react";
import { cx, EsqueletoLista, Tarjeta } from "@/components/ui/basicos";
import { Segmentado } from "@/components/ui/controles";
import {
  PERFILES_UNIDAD,
  topeDiarioEur,
  topeDiarioU,
  validarBanca,
  valorUnidadEur,
  type BancaConfig,
  type ErrorBanca,
  type ModoTopeDiario,
  type ModoUnidad,
} from "@/lib/engine/banca";
import { formatEur, formatNumeroCompacto, formatPct, formatU, parseDecimal, parseImporte } from "@/lib/format";
import {
  ETIQUETAS_MERCADO_EQUIPO,
  ETIQUETAS_MERCADO_JUGADOR,
  ETIQUETAS_MERCADO_PARTIDO,
  MERCADOS_EQUIPO,
  MERCADOS_JUGADOR,
  MERCADOS_PARTIDO,
} from "@/lib/mercados";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { stakeHoyU } from "@/lib/storage/lineas";

/** Mercados para los topes (las claves compartidas jugador/equipo cuentan una vez). */
const OPCIONES_MERCADO: { valor: string; etiqueta: string }[] = (() => {
  const m = new Map<string, string>();
  for (const k of MERCADOS_JUGADOR) m.set(k, ETIQUETAS_MERCADO_JUGADOR[k]);
  for (const k of MERCADOS_EQUIPO) if (!m.has(k)) m.set(k, ETIQUETAS_MERCADO_EQUIPO[k]);
  for (const k of MERCADOS_PARTIDO) m.set(k, ETIQUETAS_MERCADO_PARTIDO[k]);
  return [...m].map(([valor, etiqueta]) => ({ valor, etiqueta }));
})();

export function BancaFormulario() {
  const hidratado = useHidratado();
  const { banca, restablecer } = useBanca();
  const [version, setVersion] = useState(0);
  if (!hidratado)
    return (
      <div aria-busy="true" aria-label="Cargando tu banca">
        <EsqueletoLista filas={5} />
      </div>
    );
  return (
    <Formulario
      key={version}
      inicial={banca}
      onRestablecer={() => {
        restablecer();
        setVersion((v) => v + 1);
      }}
    />
  );
}

function Formulario({ inicial, onRestablecer }: { inicial: BancaConfig; onRestablecer: () => void }) {
  const { guardar } = useBanca();
  const { lineas } = useLineasSeguidas();
  const [cfg, setCfg] = useState<BancaConfig>(inicial);
  const [guardadoEn, setGuardadoEn] = useState<number | null>(null);
  const [confirmarReset, setConfirmarReset] = useState(false);
  // Al elegir un perfil se rehace el campo de % para mostrar el nuevo valor.
  const [versionPreset, setVersionPreset] = useState(0);
  const errores = validarBanca(cfg);
  const valida = errores.length === 0;

  function cambiar(next: BancaConfig) {
    setCfg(next);
    if (validarBanca(next).length === 0) {
      guardar(next);
      setGuardadoEn((n) => (n ?? 0) + 1);
    }
  }
  const set = <K extends keyof BancaConfig>(k: K, v: BancaConfig[K]) => cambiar({ ...cfg, [k]: v });
  const err = (campo: string) => errores.filter((e) => e.campo === campo).map((e) => e.mensaje);

  const unidad = valida || cfg.bank_eur > 0 ? valorUnidadEur(cfg) : 0;
  const tope = topeDiarioU(cfg);
  const hoy = stakeHoyU(lineas);
  const uso = tope > 0 ? Math.min(1, hoy / tope) : 0;
  const perfil = PERFILES_UNIDAD.find((p) => p.pct === cfg.unidad_pct);

  return (
    <div className="space-y-4">
      <Estado errores={errores} guardado={guardadoEn !== null} />

      <div className="grid items-start gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        {/* Bank y unidad */}
        <Seccion titulo="Bank y unidad" descripcion="La unidad (u) es la medida de todos los stakes.">
          <CampoNumero
            etiqueta="Bank"
            sufijo="€"
            importe
            valor={cfg.bank_eur}
            decimales={2}
            onCambio={(v) => set("bank_eur", v)}
            errores={err("bank_eur")}
          />
          <Segmentado<ModoUnidad>
            etiqueta="Modo de unidad"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "auto_pct", etiqueta: "Automática (% del bank)" },
              { clave: "manual_eur", etiqueta: "Manual (€)" },
            ]}
            valor={cfg.unidad_modo}
            onCambio={(v) => set("unidad_modo", v)}
          />
          {cfg.unidad_modo === "auto_pct" ? (
            <div className="space-y-3">
              <fieldset>
                <legend className="mb-1.5 text-xs font-medium text-texto-3">Perfil</legend>
                <div className="grid grid-cols-3 gap-2">
                  {PERFILES_UNIDAD.map((p) => {
                    const activo = cfg.unidad_pct === p.pct;
                    return (
                      <button
                        key={p.pct}
                        type="button"
                        aria-pressed={activo}
                        onClick={() => {
                          set("unidad_pct", p.pct);
                          setVersionPreset((v) => v + 1);
                        }}
                        className={cx(
                          "rounded-lg border px-2 py-2 text-left transition-colors",
                          activo ? "border-acento/50 bg-acento-suave" : "border-borde bg-superficie hover:border-borde-fuerte",
                        )}
                      >
                        <span className={cx("block text-sm font-semibold", activo ? "text-acento" : "text-texto")}>{p.etiqueta}</span>
                        <span className={cx("num block text-[11px]", activo ? "text-texto-2" : "text-texto-3")}>{formatNumeroCompacto(p.pct, 1)} % del bank</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              <CampoNumero
                key={`pct-${versionPreset}`}
                etiqueta="% del bank por unidad"
                sufijo="%"
                valor={cfg.unidad_pct}
                decimales={2}
                onCambio={(v) => set("unidad_pct", v)}
                errores={err("unidad_pct")}
                ayuda={perfil ? `Perfil ${perfil.etiqueta.toLowerCase()}.` : "Valor personalizado."}
              />
            </div>
          ) : (
            <CampoNumero
              etiqueta="Valor de 1u"
              sufijo="€"
              importe
              valor={cfg.unidad_eur_manual}
              decimales={2}
              onCambio={(v) => set("unidad_eur_manual", v)}
              errores={err("unidad_eur_manual")}
            />
          )}
          <p className="rounded-lg bg-superficie-2 px-3 py-2.5 text-sm text-texto-2" aria-live="polite">
            <span className="num text-lg font-semibold text-texto">1u = {formatEur(unidad)}</span>
            {cfg.unidad_modo === "auto_pct" && cfg.bank_eur > 0 ? (
              <span className="num ml-2 text-xs text-texto-3">
                ({formatNumeroCompacto(cfg.unidad_pct, 2)} % de {formatEur(cfg.bank_eur)})
              </span>
            ) : null}
          </p>
        </Seccion>

        {/* Tope diario */}
        <Seccion
          titulo="Tope diario"
          descripcion="Máximo a apostar en un día (hora de Madrid). Las calculadoras recortan el stake al llegar."
        >
          <Segmentado<ModoTopeDiario>
            etiqueta="Tope expresado en"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "unidades", etiqueta: "Unidades" },
              { clave: "pct_bank", etiqueta: "% del bank" },
            ]}
            valor={cfg.tope_diario_modo}
            onCambio={(v) => set("tope_diario_modo", v)}
          />
          {cfg.tope_diario_modo === "unidades" ? (
            <CampoNumero
              etiqueta="Tope diario"
              sufijo="u"
              valor={cfg.tope_diario_u}
              decimales={2}
              onCambio={(v) => set("tope_diario_u", v)}
              errores={err("tope_diario_u")}
            />
          ) : (
            <CampoNumero
              etiqueta="Tope diario"
              sufijo="% del bank"
              valor={cfg.tope_diario_pct}
              decimales={2}
              onCambio={(v) => set("tope_diario_pct", v)}
              errores={err("tope_diario_pct")}
            />
          )}
          <p className="num text-xs text-texto-3">
            = {formatU(tope)} · {formatEur(topeDiarioEur(cfg))}
          </p>
          <div className="rounded-lg bg-superficie-2 p-3">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="text-texto-2">Usado hoy</span>
              <span className="num font-semibold text-texto">
                {formatU(hoy)} <span className="font-normal text-texto-3">de {formatU(tope)}</span>
              </span>
            </div>
            <div
              className="mt-2 h-2 overflow-hidden rounded-full bg-superficie-3"
              role="meter"
              aria-label="Stake usado hoy frente al tope diario"
              aria-valuemin={0}
              aria-valuemax={tope}
              aria-valuenow={hoy}
            >
              <div
                className={cx("h-full rounded-full", uso >= 1 ? "bg-rojo" : uso >= 0.8 ? "bg-aviso" : "bg-acento")}
                style={{ width: `${uso * 100}%` }}
              />
            </div>
            <p className="num mt-1.5 text-[11px] text-texto-3">
              {uso >= 1
                ? "Tope alcanzado: las calculadoras recomendarán 0u hasta mañana."
                : `Quedan ${formatU(Math.max(0, Math.round((tope - hoy) * 100) / 100))} (${formatEur(Math.max(0, tope - hoy) * unidad)}). `}
              <Link href="/seguimiento" className="font-medium text-texto-2 hover:text-acento">
                Ver líneas
              </Link>
            </p>
          </div>
        </Seccion>

        {/* Tramos */}
        <Seccion
          titulo="Stake por tramos de EV"
          descripcion="Se aplica el tramo con mayor EV mínimo que cumpla la apuesta. EV mínimos crecientes."
        >
          <Tramos cfg={cfg} onCambio={cambiar} errores={errores} />
        </Seccion>

        {/* Topes por mercado */}
        <Seccion titulo="Topes por mercado" descripcion="Stake máximo para mercados más volátiles (p. ej. faltas recibidas).">
          <TopesMercado cfg={cfg} onCambio={cambiar} errores={errores} />
        </Seccion>

        {/* Filtros */}
        <Seccion
          titulo="Filtros anti-sesgo"
          descripcion="Por debajo de la cuota o del EV mínimos el stake recomendado es 0u. El resto son avisos."
          className="lg:col-span-2"
        >
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <CampoNumero
              etiqueta="Cuota mínima"
              valor={cfg.cuota_minima}
              decimales={2}
              onCambio={(v) => set("cuota_minima", v)}
              errores={err("cuota_minima")}
            />
            <CampoNumero
              etiqueta="EV mínimo"
              sufijo="%"
              escala={100}
              valor={cfg.ev_minimo}
              decimales={1}
              onCambio={(v) => set("ev_minimo", v)}
              errores={err("ev_minimo")}
            />
            <CampoNumero
              etiqueta="Discrepancia máx."
              sufijo="pt"
              valor={cfg.discrepancia_max_pt}
              decimales={1}
              onCambio={(v) => set("discrepancia_max_pt", v)}
              errores={err("discrepancia_max_pt")}
              ayuda="Diferencia entre tu p y la implícita de la casa."
            />
            <CampoNumero
              etiqueta="Tramo bajo: desde"
              sufijo="%"
              escala={100}
              valor={cfg.tramo_bajo_min}
              decimales={0}
              onCambio={(v) => set("tramo_bajo_min", v)}
              errores={err("tramo_bajo_min")}
            />
            <CampoNumero
              etiqueta="Tramo bajo: hasta"
              sufijo="%"
              escala={100}
              valor={cfg.tramo_bajo_max}
              decimales={0}
              onCambio={(v) => set("tramo_bajo_max", v)}
              ayuda="Probabilidades poco fiables (avisa)."
            />
          </div>
        </Seccion>
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-borde pt-4">
        {confirmarReset ? (
          <>
            <span className="text-sm text-texto-2">¿Volver a los valores recomendados? Se perderán tus ajustes.</span>
            <button
              type="button"
              onClick={onRestablecer}
              className="h-10 lg:h-9 rounded-lg bg-aviso/15 px-3 text-sm font-semibold text-aviso ring-1 ring-aviso/40 ring-inset hover:bg-aviso/25"
            >
              Sí, restablecer
            </button>
            <button
              type="button"
              onClick={() => setConfirmarReset(false)}
              className="h-10 lg:h-9 rounded-lg px-3 text-sm font-medium text-texto-2 hover:text-texto"
            >
              Cancelar
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmarReset(true)}
            className="h-10 lg:h-9 rounded-lg border border-borde-fuerte px-3 text-sm font-medium text-texto-2 hover:border-aviso/60 hover:text-aviso"
          >
            Restablecer valores recomendados
          </button>
        )}
        <p className="text-xs text-texto-3">Recomendados: bank 500 €, 1u = 2 % (10 €), tope 5u/día, cuota mín. 1,55, EV mín. +5 %.</p>
      </div>
    </div>
  );
}

function Estado({ errores, guardado }: { errores: ErrorBanca[]; guardado: boolean }) {
  if (errores.length)
    return (
      <div role="alert" className="rounded-lg border border-rojo/40 bg-rojo/10 px-3 py-2.5 text-sm text-rojo">
        <p className="font-semibold">
          {errores.length === 1 ? "Hay 1 error" : `Hay ${errores.length} errores`}: los cambios no se guardan hasta corregirlos.
        </p>
        <ul className="mt-1 list-disc pl-5 text-xs">
          {errores.map((e, i) => (
            <li key={i}>{e.mensaje}</li>
          ))}
        </ul>
      </div>
    );
  return (
    <p role="status" className="flex items-center gap-2 text-xs text-texto-3">
      <span className="inline-block size-2 rounded-full bg-verde" aria-hidden="true" />
      {guardado
        ? "Guardado en este dispositivo. Las calculadoras ya usan estos valores."
        : "Se guarda automáticamente en este dispositivo al editar."}
    </p>
  );
}

function Seccion({
  titulo,
  descripcion,
  children,
  className,
}: {
  titulo: string;
  descripcion?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Tarjeta className={cx("space-y-3 p-4", className)}>
      <header>
        <h2 className="text-base font-semibold text-texto">{titulo}</h2>
        {descripcion ? <p className="mt-0.5 text-xs text-texto-3">{descripcion}</p> : null}
      </header>
      {children}
    </Tarjeta>
  );
}

// ---------- Campo numérico (coma decimal) --------------------------------------------------

function CampoNumero({
  etiqueta,
  valor,
  onCambio,
  sufijo,
  decimales = 2,
  escala = 1,
  errores = [],
  ayuda,
  ocultarEtiqueta = false,
  importe = false,
}: {
  etiqueta: string;
  valor: number;
  /** Recibe NaN si el texto no es un número. */
  onCambio: (v: number) => void;
  sufijo?: string;
  decimales?: number;
  /** 100 para mostrar fracciones como % (0,05 → 5). */
  escala?: number;
  errores?: string[];
  ayuda?: string;
  ocultarEtiqueta?: boolean;
  /** Importe en €: el punto es separador de miles es-ES ('1.500' = 1500 €). */
  importe?: boolean;
}) {
  const id = useId();
  const parsear = importe ? parseImporte : parseDecimal;
  const [texto, setTexto] = useState(() => (Number.isFinite(valor) ? formatNumeroCompacto(valor * escala, decimales) : ""));
  const n = parsear(texto);
  const malFormado = texto.trim() !== "" && n === null;
  const hayError = malFormado || errores.length > 0 || texto.trim() === "";
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={ocultarEtiqueta ? "sr-only" : "mb-1.5 block text-xs font-medium text-texto-3"}>
        {etiqueta}
      </label>
      <div
        className={cx(
          "flex h-11 lg:h-9 items-center rounded-lg border bg-superficie pr-2.5 focus-within:border-acento focus-within:ring-1 focus-within:ring-acento",
          hayError ? "border-rojo/70" : "border-borde hover:border-borde-fuerte",
        )}
      >
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={texto}
          aria-invalid={hayError}
          aria-describedby={`${id}-info`}
          onChange={(e) => {
            setTexto(e.target.value);
            const v = parsear(e.target.value);
            onCambio(v === null ? Number.NaN : Math.round((v / escala) * 1e6) / 1e6);
          }}
          className="num h-full w-full min-w-0 bg-transparent px-2.5 text-base lg:text-sm text-texto outline-none"
        />
        {sufijo ? <span className="shrink-0 text-xs text-texto-3">{sufijo}</span> : null}
      </div>
      <p id={`${id}-info`} className={cx("mt-1 text-[11px]", hayError ? "text-rojo" : "text-texto-3")}>
        {malFormado || texto.trim() === ""
          ? importe
            ? "Escribe un importe (coma decimal; el punto separa miles: 1.500 = mil quinientos)."
            : "Escribe un número (usa coma decimal)."
          : errores.length ? errores.join(" ") : (ayuda ?? "")}
      </p>
    </div>
  );
}

// ---------- Tramos y topes -----------------------------------------------------------------

function Tramos({ cfg, onCambio, errores }: { cfg: BancaConfig; onCambio: (c: BancaConfig) => void; errores: ErrorBanca[] }) {
  // Claves estables por fila para no perder el texto al borrar filas intermedias.
  const [ids, setIds] = useState(() => cfg.tramos.map((_, i) => i));
  const [sig, setSig] = useState(cfg.tramos.length);
  const unidad = valorUnidadEur(cfg);
  const cambiarFila = (i: number, c: Partial<BancaConfig["tramos"][number]>) =>
    onCambio({ ...cfg, tramos: cfg.tramos.map((t, j) => (j === i ? { ...t, ...c } : t)) });
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] gap-2 text-xs font-medium text-texto-3" aria-hidden="true">
        <span>EV desde</span>
        <span>Stake</span>
        <span />
      </div>
      <ul className="space-y-2">
        {cfg.tramos.map((t, i) => {
          const errs = errores.filter((e) => e.campo === `tramos.${i}`).map((e) => e.mensaje);
          return (
            <li key={ids[i]} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-start gap-2">
              <CampoNumero
                etiqueta={`Tramo ${i + 1}: EV mínimo`}
                ocultarEtiqueta
                sufijo="%"
                escala={100}
                decimales={1}
                valor={t.ev_min}
                onCambio={(v) => cambiarFila(i, { ev_min: v })}
                errores={errs.filter((m) => m.includes("EV"))}
              />
              <CampoNumero
                etiqueta={`Tramo ${i + 1}: stake`}
                ocultarEtiqueta
                sufijo={Number.isFinite(t.stake_u) ? `u · ${formatEur(t.stake_u * unidad)}` : "u"}
                decimales={2}
                valor={t.stake_u}
                onCambio={(v) => cambiarFila(i, { stake_u: v })}
                errores={errs.filter((m) => m.includes("stake"))}
              />
              <button
                type="button"
                aria-label={`Quitar tramo ${i + 1}`}
                disabled={cfg.tramos.length <= 1}
                onClick={() => {
                  setIds((x) => x.filter((_, j) => j !== i));
                  onCambio({ ...cfg, tramos: cfg.tramos.filter((_, j) => j !== i) });
                }}
                className="h-10 lg:h-9 rounded-lg border border-borde text-texto-3 hover:border-rojo/50 hover:text-rojo disabled:opacity-40 disabled:hover:border-borde disabled:hover:text-texto-3"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => {
          const ult = cfg.tramos[cfg.tramos.length - 1];
          const ev = ult && Number.isFinite(ult.ev_min) ? Math.round((ult.ev_min + 0.03) * 1000) / 1000 : 0.05;
          const st = ult && Number.isFinite(ult.stake_u) ? Math.min(20, ult.stake_u + 0.25) : 0.25;
          setIds((x) => [...x, sig]);
          setSig((s) => s + 1);
          onCambio({ ...cfg, tramos: [...cfg.tramos, { ev_min: ev, stake_u: st }] });
        }}
        className="h-10 lg:h-8 rounded-lg border border-dashed border-borde-fuerte px-3 text-sm font-medium text-texto-2 hover:border-acento hover:text-acento"
      >
        + Añadir tramo
      </button>
      <p className="text-[11px] text-texto-3">
        Ejemplo: con EV {formatPct(cfg.tramos[0]?.ev_min ?? 0, 0)} o más se apuestan {formatU(cfg.tramos[0]?.stake_u ?? 0)}.
      </p>
    </div>
  );
}

function TopesMercado({ cfg, onCambio, errores }: { cfg: BancaConfig; onCambio: (c: BancaConfig) => void; errores: ErrorBanca[] }) {
  const [ids, setIds] = useState(() => cfg.topes_mercado.map((_, i) => i));
  const [sig, setSig] = useState(cfg.topes_mercado.length);
  const usados = new Set(cfg.topes_mercado.map((t) => t.mercado));
  const cambiarFila = (i: number, c: Partial<BancaConfig["topes_mercado"][number]>) =>
    onCambio({ ...cfg, topes_mercado: cfg.topes_mercado.map((t, j) => (j === i ? { ...t, ...c } : t)) });
  return (
    <div className="space-y-2">
      {cfg.topes_mercado.length === 0 ? <p className="text-sm text-texto-3">Sin topes por mercado.</p> : null}
      <ul className="space-y-2">
        {cfg.topes_mercado.map((t, i) => {
          const errs = errores.filter((e) => e.campo === `topes_mercado.${i}`).map((e) => e.mensaje);
          return (
            <li key={ids[i]} className="grid grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_2.5rem] items-start gap-2">
              <div className="min-w-0">
                <label htmlFor={`tope-${ids[i]}`} className="sr-only">
                  Tope {i + 1}: mercado
                </label>
                <select
                  id={`tope-${ids[i]}`}
                  value={t.mercado}
                  onChange={(e) => cambiarFila(i, { mercado: e.target.value })}
                  className="h-10 lg:h-9 w-full min-w-0 rounded-lg border border-borde bg-superficie px-2 text-base lg:text-sm text-texto [color-scheme:dark] hover:border-borde-fuerte"
                >
                  {OPCIONES_MERCADO.filter((o) => o.valor === t.mercado || !usados.has(o.valor)).map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.etiqueta}
                    </option>
                  ))}
                </select>
              </div>
              <CampoNumero
                etiqueta={`Tope ${i + 1}: máximo`}
                ocultarEtiqueta
                sufijo="u máx."
                decimales={2}
                valor={t.max_u}
                onCambio={(v) => cambiarFila(i, { max_u: v })}
                errores={errs}
              />
              <button
                type="button"
                aria-label={`Quitar tope ${i + 1}`}
                onClick={() => {
                  setIds((x) => x.filter((_, j) => j !== i));
                  onCambio({ ...cfg, topes_mercado: cfg.topes_mercado.filter((_, j) => j !== i) });
                }}
                className="h-10 lg:h-9 rounded-lg border border-borde text-texto-3 hover:border-rojo/50 hover:text-rojo"
              >
                ×
              </button>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        disabled={usados.size >= OPCIONES_MERCADO.length}
        onClick={() => {
          const libre = OPCIONES_MERCADO.find((o) => !usados.has(o.valor));
          if (!libre) return;
          setIds((x) => [...x, sig]);
          setSig((s) => s + 1);
          onCambio({ ...cfg, topes_mercado: [...cfg.topes_mercado, { mercado: libre.valor, max_u: 0.5 }] });
        }}
        className="h-10 lg:h-8 rounded-lg border border-dashed border-borde-fuerte px-3 text-sm font-medium text-texto-2 hover:border-acento hover:text-acento disabled:opacity-40"
      >
        + Añadir tope
      </button>
    </div>
  );
}
