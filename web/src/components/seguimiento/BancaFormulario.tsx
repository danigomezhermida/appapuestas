"use client";

/**
 * Mi Banca y Reglas (/seguimiento/banca, DISENO §3.6): edita la BancaConfig guardada en
 * localStorage. Panel único con secciones (Bank · Unidad · Tope diario · Tramos de stake por EV ·
 * Topes por mercado · Filtros) y un ejemplo vivo fijo arriba. Cada cambio válido se guarda al
 * momento (toast «Guardado»); mientras haya errores no se guarda nada y se indica qué corregir.
 * «Restablecer recomendados» pide confirmación.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Boton, NumberField, Segmented, Sheet, Skeleton, Stepper, cerrarToast, cx, toast } from "@/components/ui";
import { IconoAviso, IconoCheck, IconoMas } from "@/components/ui/Iconos";
import {
  BANCA_POR_DEFECTO,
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
import { formatEur, formatNumeroCompacto, formatU, parseDecimal, parseImporte } from "@/lib/format";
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
import { IconoPapelera, IconoRestablecer } from "@/components/ui/Iconos";

/** Mercados para los topes (las claves compartidas jugador/equipo cuentan una vez). */
const OPCIONES_MERCADO: { valor: string; etiqueta: string }[] = (() => {
  const m = new Map<string, string>();
  for (const k of MERCADOS_JUGADOR) m.set(k, ETIQUETAS_MERCADO_JUGADOR[k]);
  for (const k of MERCADOS_EQUIPO) if (!m.has(k)) m.set(k, ETIQUETAS_MERCADO_EQUIPO[k]);
  for (const k of MERCADOS_PARTIDO) m.set(k, ETIQUETAS_MERCADO_PARTIDO[k]);
  return [...m].map(([valor, etiqueta]) => ({ valor, etiqueta }));
})();

const pct = (n: number, dec = 1) => `${formatNumeroCompacto(n * 100, dec)} %`;

export function BancaFormulario() {
  const hidratado = useHidratado();
  const { banca, restablecer } = useBanca();
  const [version, setVersion] = useState(0);
  if (!hidratado) return <EsqueletoBanca />;
  return (
    <Formulario
      key={version}
      inicial={banca}
      onRestablecer={() => {
        restablecer();
        setVersion((v) => v + 1);
        toast({ mensaje: "Valores recomendados restablecidos", detalle: "Bank 500 € · 1u = 2 % · tope 5u/día" });
      }}
    />
  );
}

function EsqueletoBanca() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando tu banca">
      <Skeleton className="h-16 w-full rounded-panel" />
      <div className="space-y-6 rounded-panel border border-line bg-s1 p-4 lg:p-5">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-3 lg:grid-cols-[15rem_1fr]">
            <div className="space-y-2">
              <Skeleton forma="linea" className="w-24" />
              <Skeleton forma="linea" className="h-2.5 w-40" />
            </div>
            <Skeleton className="h-11 w-full max-w-sm lg:h-9" />
          </div>
        ))}
      </div>
    </div>
  );
}

function Formulario({ inicial, onRestablecer }: { inicial: BancaConfig; onRestablecer: () => void }) {
  const { guardar } = useBanca();
  const { lineas } = useLineasSeguidas();
  const [cfg, setCfg] = useState<BancaConfig>(inicial);
  const [confirmarReset, setConfirmarReset] = useState(false);
  // Al elegir un perfil se rehace el campo de % para mostrar el nuevo valor.
  const [versionPreset, setVersionPreset] = useState(0);
  const avisoGuardado = useRef<{ timer?: ReturnType<typeof setTimeout>; id?: number }>({});
  const errores = validarBanca(cfg);
  const valida = errores.length === 0;

  useEffect(() => {
    const a = avisoGuardado.current;
    return () => clearTimeout(a.timer);
  }, []);

  function cambiar(next: BancaConfig) {
    setCfg(next);
    if (validarBanca(next).length === 0) {
      guardar(next);
      // Guardado instantáneo; el toast se agrupa (no uno por pulsación).
      const a = avisoGuardado.current;
      clearTimeout(a.timer);
      a.timer = setTimeout(() => {
        if (a.id) cerrarToast(a.id);
        a.id = toast({ mensaje: "Guardado", detalle: "Las calculadoras ya usan estos valores.", duracion: 2200 });
      }, 700);
    }
  }
  const set = <K extends keyof BancaConfig>(k: K, v: BancaConfig[K]) => cambiar({ ...cfg, [k]: v });
  const err = (campo: string) => errores.filter((e) => e.campo === campo).map((e) => e.mensaje);

  const unidad = valida || cfg.bank_eur > 0 ? valorUnidadEur(cfg) : 0;
  const tope = topeDiarioU(cfg);
  const hoy = stakeHoyU(lineas);
  const perfil = cfg.unidad_modo === "auto_pct" ? PERFILES_UNIDAD.find((p) => p.pct === cfg.unidad_pct) : undefined;
  const perfilClave = perfil ? String(perfil.pct) : "otro";

  return (
    <div className="space-y-4 lg:space-y-5">
      <EjemploVivo cfg={cfg} unidad={unidad} tope={tope} hoy={hoy} perfil={perfil?.etiqueta ?? null} errores={errores} />

      <section className="rounded-panel border border-line bg-s1 shadow-xs" aria-label="Ajustes de banca">
        <Seccion titulo="Bank" descripcion="Dinero que dedicas a apostar. Base de la unidad y de los topes.">
          <CampoBanca
            etiqueta="Bank"
            sufijo="€"
            importe
            valor={cfg.bank_eur}
            decimales={2}
            onCambio={(v) => set("bank_eur", v)}
            errores={err("bank_eur")}
            className="max-w-xs"
          />
        </Seccion>

        <Seccion titulo="Unidad" descripcion="La unidad (u) es la medida de todos los stakes.">
          <div className="max-w-md space-y-3">
            <Segmented<ModoUnidad>
              etiqueta="Modo de unidad"
              bloque
              opciones={[
                { clave: "auto_pct", etiqueta: "Automática %" },
                { clave: "manual_eur", etiqueta: "Manual €" },
              ]}
              valor={cfg.unidad_modo}
              onCambio={(v) => set("unidad_modo", v)}
            />
            {cfg.unidad_modo === "auto_pct" ? (
              <>
                <Segmented<string>
                  etiqueta="Perfil"
                  mostrarEtiqueta
                  bloque
                  opciones={PERFILES_UNIDAD.map((p) => ({
                    clave: String(p.pct),
                    etiqueta: (
                      <span className="flex flex-col items-center leading-tight">
                        <span>{p.etiqueta}</span>
                        <span className="text-[11px] font-normal text-t3" data-num>
                          {formatNumeroCompacto(p.pct, 1)} %
                        </span>
                      </span>
                    ),
                    ariaLabel: `${p.etiqueta}: ${formatNumeroCompacto(p.pct, 1)} % del bank`,
                  }))}
                  valor={perfilClave}
                  onCambio={(v) => {
                    set("unidad_pct", Number(v));
                    setVersionPreset((n) => n + 1);
                  }}
                  className="[&_[role=radio]]:h-14 lg:[&_[role=radio]]:h-12"
                />
                <CampoBanca
                  key={`pct-${versionPreset}`}
                  etiqueta="Personalizado (% del bank)"
                  sufijo="%"
                  valor={cfg.unidad_pct}
                  decimales={2}
                  onCambio={(v) => set("unidad_pct", v)}
                  errores={err("unidad_pct")}
                  ayuda={perfil ? `Perfil ${perfil.etiqueta.toLowerCase()}.` : "Valor personalizado."}
                    className="max-w-[12rem]"
                />
              </>
            ) : (
              <CampoBanca
                etiqueta="Valor de 1u"
                sufijo="€"
                importe
                valor={cfg.unidad_eur_manual}
                decimales={2}
                onCambio={(v) => set("unidad_eur_manual", v)}
                errores={err("unidad_eur_manual")}
                className="max-w-[14rem]"
              />
            )}
            <p className="flex items-baseline gap-2 text-small text-t2" aria-live="polite" data-num>
              <span className="text-data-lg text-t1">1u = {formatEur(unidad)}</span>
              {cfg.unidad_modo === "auto_pct" && cfg.bank_eur > 0 ? (
                <span className="text-t3">
                  {formatNumeroCompacto(cfg.unidad_pct, 2)} % de {formatEur(cfg.bank_eur)}
                </span>
              ) : null}
            </p>
          </div>
        </Seccion>

        <Seccion titulo="Tope diario" descripcion="Máximo a apostar en un día (hora de Madrid). Al llegar, las calculadoras recomiendan 0u.">
          <div className="max-w-md space-y-3">
            <Segmented<ModoTopeDiario>
              etiqueta="Tope expresado en"
              bloque
              opciones={[
                { clave: "unidades", etiqueta: "Unidades" },
                { clave: "pct_bank", etiqueta: "% del bank" },
              ]}
              valor={cfg.tope_diario_modo}
              onCambio={(v) => set("tope_diario_modo", v)}
            />
            <div className="flex flex-wrap items-end gap-3">
              {cfg.tope_diario_modo === "unidades" ? (
                <CampoBanca
                  etiqueta="Tope diario"
                  sufijo="u"
                  valor={cfg.tope_diario_u}
                  decimales={2}
                  onCambio={(v) => set("tope_diario_u", v)}
                  errores={err("tope_diario_u")}
                  className="w-40"
                />
              ) : (
                <CampoBanca
                  etiqueta="Tope diario (% del bank)"
                  sufijo="%"
                  valor={cfg.tope_diario_pct}
                  decimales={2}
                  onCambio={(v) => set("tope_diario_pct", v)}
                  errores={err("tope_diario_pct")}
                  className="w-48"
                />
              )}
              <p className="pb-2.5 text-small text-t2 lg:pb-2" data-num>
                = <span className="font-medium text-t1">{formatU(tope)}</span> · {formatEur(topeDiarioEur(cfg))}
              </p>
            </div>
          </div>
        </Seccion>

        <Seccion
          titulo="Tramos de stake por EV"
          descripcion="Se aplica el tramo con mayor «EV desde» que cumpla la apuesta. Los EV deben ser crecientes."
        >
          <Tramos cfg={cfg} onCambio={cambiar} errores={errores} unidad={unidad} />
        </Seccion>

        <Seccion titulo="Topes por mercado" descripcion="Stake máximo en mercados más volátiles (p. ej. faltas recibidas).">
          <TopesMercado cfg={cfg} onCambio={cambiar} errores={errores} />
        </Seccion>

        <Seccion titulo="Filtros" descripcion="Por debajo de la cuota o el EV mínimos el stake recomendado es 0u. El resto son avisos.">
          <div className="grid max-w-2xl grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-3 lg:gap-x-4">
            <CampoBanca etiqueta="Cuota mínima" valor={cfg.cuota_minima} decimales={2} onCambio={(v) => set("cuota_minima", v)} errores={err("cuota_minima")} />
            <CampoBanca
              etiqueta="EV mínimo"
              sufijo="%"
              escala={100}
              valor={cfg.ev_minimo}
              decimales={1}
              onCambio={(v) => set("ev_minimo", v)}
              errores={err("ev_minimo")}
            />
            <CampoBanca
              etiqueta="Discrepancia máx."
              sufijo="pt"
              valor={cfg.discrepancia_max_pt}
              decimales={1}
              onCambio={(v) => set("discrepancia_max_pt", v)}
              errores={err("discrepancia_max_pt")}
              ayuda="Tu p frente a la implícita de la casa."
            />
            <CampoBanca
              etiqueta="Tramo bajo: desde"
              sufijo="%"
              escala={100}
              valor={cfg.tramo_bajo_min}
              decimales={0}
              onCambio={(v) => set("tramo_bajo_min", v)}
              errores={err("tramo_bajo_min")}
            />
            <CampoBanca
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

        <div className="flex flex-col gap-3 border-t border-line px-4 py-4 sm:flex-row sm:items-center lg:px-5">
          <Boton variante="secundario" icono={<IconoRestablecer />} onClick={() => setConfirmarReset(true)}>
            Restablecer recomendados
          </Boton>
          <p className="text-small text-t3" data-num>
            Bank {formatEur(BANCA_POR_DEFECTO.bank_eur, 0)} · 1u = {formatNumeroCompacto(BANCA_POR_DEFECTO.unidad_pct, 1)} % · tope{" "}
            {formatU(BANCA_POR_DEFECTO.tope_diario_u)}/día · cuota mín. {formatNumeroCompacto(BANCA_POR_DEFECTO.cuota_minima, 2)} · EV mín.{" "}
            {pct(BANCA_POR_DEFECTO.ev_minimo, 0)}
          </p>
        </div>
      </section>

      <Sheet
        abierta={confirmarReset}
        onCerrar={() => setConfirmarReset(false)}
        lado="centro"
        titulo="¿Restablecer los valores recomendados?"
        descripcion="Se perderán tus ajustes de bank, unidad, tope, tramos, topes y filtros. Tus líneas no cambian."
        pie={
          <div className="flex gap-2">
            <Boton variante="secundario" tamano="lg" className="flex-1" onClick={() => setConfirmarReset(false)}>
              Cancelar
            </Boton>
            <Boton
              variante="peligro"
              tamano="lg"
              className="flex-1"
              onClick={() => {
                setConfirmarReset(false);
                onRestablecer();
              }}
            >
              Restablecer
            </Boton>
          </div>
        }
      >
        <p className="text-body text-t2" data-num>
          Recomendados: bank {formatEur(BANCA_POR_DEFECTO.bank_eur, 0)}, unidad estándar ({formatNumeroCompacto(BANCA_POR_DEFECTO.unidad_pct, 1)} %),
          tope {formatU(BANCA_POR_DEFECTO.tope_diario_u)} al día y {BANCA_POR_DEFECTO.tramos.length} tramos de EV.
        </p>
      </Sheet>
    </div>
  );
}

/** Ejemplo vivo (sticky en móvil): «Con 500 € y unidad Estándar: 1u = 10 € · tope diario 5u = 50 € · hoy llevas 1,5u». */
function EjemploVivo({
  cfg,
  unidad,
  tope,
  hoy,
  perfil,
  errores,
}: {
  cfg: BancaConfig;
  unidad: number;
  tope: number;
  hoy: number;
  perfil: string | null;
  errores: ErrorBanca[];
}) {
  const uso = tope > 0 ? Math.min(1, hoy / tope) : 0;
  const nombreUnidad = cfg.unidad_modo === "manual_eur" ? "manual" : perfil ?? `${formatNumeroCompacto(cfg.unidad_pct, 2)} %`;
  return (
    <div className="sticky top-[var(--alto-cabecera)] z-10 -mx-4 border-b border-line bg-bg px-4 py-3 lg:static lg:mx-0 lg:rounded-panel lg:border lg:bg-s1 lg:px-5 lg:py-4 lg:shadow-xs">
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-body text-t2" aria-live="polite" data-num>
          Con <strong className="font-semibold text-t1">{Number.isFinite(cfg.bank_eur) ? formatEur(cfg.bank_eur, 0) : "—"}</strong> y unidad{" "}
          <strong className="font-semibold text-t1">{nombreUnidad}</strong>: <strong className="font-semibold text-t1">1u = {formatEur(unidad)}</strong> · tope diario{" "}
          <strong className="font-semibold text-t1">
            {formatU(tope)} = {formatEur(topeDiarioEur(cfg))}
          </strong>{" "}
          · hoy llevas <strong className={cx("font-semibold", uso >= 1 ? "text-neg" : "text-t1")}>{formatU(hoy)}</strong>
        </p>
        {errores.length ? (
          <span role="alert" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-warn-soft px-2 py-0.5 text-[11px] font-[550] text-warn">
            <IconoAviso width={12} height={12} />
            {errores.length === 1 ? "1 error" : `${errores.length} errores`}
          </span>
        ) : (
          <span role="status" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-pos-soft px-2 py-0.5 text-[11px] font-[550] text-pos">
            <IconoCheck width={12} height={12} strokeWidth={2.25} />
            Guardado
          </span>
        )}
      </div>
      <div
        className="mt-2.5 h-1 overflow-hidden rounded-full bg-s3"
        role="meter"
        aria-label="Stake de hoy frente al tope diario"
        aria-valuemin={0}
        aria-valuemax={tope}
        aria-valuenow={hoy}
      >
        <div
          className={cx("h-full rounded-full transition-[width] duration-180", uso >= 1 ? "bg-neg-fill" : uso >= 0.8 ? "bg-warn" : "bg-pos-fill")}
          style={{ width: `${uso * 100}%` }}
        />
      </div>
      {errores.length ? (
        <p className="mt-2 text-small text-warn">Los cambios no se guardan hasta corregir: {errores.map((e) => e.mensaje).join(" ")}</p>
      ) : uso >= 1 ? (
        <p className="mt-2 text-small text-t2">
          Tope alcanzado: las calculadoras recomiendan 0u hasta mañana.{" "}
          <Link href="/seguimiento" className="font-medium text-t1 underline decoration-line-2 underline-offset-4">
            Ver líneas
          </Link>
        </p>
      ) : null}
    </div>
  );
}

function Seccion({ titulo, descripcion, children }: { titulo: string; descripcion?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid gap-3 border-b border-line px-4 py-5 last-of-type:border-b-0 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8 lg:px-5 lg:py-6">
      <header>
        <h2 id={id} className="text-heading text-t1">
          {titulo}
        </h2>
        {descripcion ? <p className="mt-1 text-small text-t3">{descripcion}</p> : null}
      </header>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// ---------- Campo numérico (coma decimal) --------------------------------------------------

function CampoBanca({
  etiqueta,
  valor,
  onCambio,
  sufijo,
  decimales = 2,
  escala = 1,
  errores = [],
  ayuda,
  mostrarEtiqueta = true,
  importe = false,
  className,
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
  mostrarEtiqueta?: boolean;
  /** Importe en €: el punto es separador de miles es-ES ('1.500' = 1500 €). */
  importe?: boolean;
  className?: string;
}) {
  const parsear = importe ? parseImporte : parseDecimal;
  const [texto, setTexto] = useState(() => (Number.isFinite(valor) ? formatNumeroCompacto(valor * escala, decimales) : ""));
  const vacio = texto.trim() === "";
  const error = vacio ? "Obligatorio." : errores.length ? errores.join(" ") : null;
  return (
    <NumberField
      etiqueta={etiqueta}
      mostrarEtiqueta={mostrarEtiqueta}
      tamano="md"
      limpiable={false}
      valor={texto}
      sufijo={sufijo}
      parsear={(t) => parsear(t)}
      mensajeInvalido={importe ? "Escribe un importe (coma decimal; 1.500 = mil quinientos)." : "Escribe un número (coma decimal)."}
      error={error}
      ayuda={ayuda}
      onCambio={(t) => {
        setTexto(t);
        const v = parsear(t);
        onCambio(v === null ? Number.NaN : Math.round((v / escala) * 1e6) / 1e6);
      }}
      className={className}
    />
  );
}

// ---------- Tramos y topes -----------------------------------------------------------------

function Tramos({
  cfg,
  onCambio,
  errores,
  unidad,
}: {
  cfg: BancaConfig;
  onCambio: (c: BancaConfig) => void;
  errores: ErrorBanca[];
  unidad: number;
}) {
  // Claves estables por fila para no perder el texto al borrar filas intermedias.
  const [ids, setIds] = useState(() => cfg.tramos.map((_, i) => i));
  const [sig, setSig] = useState(cfg.tramos.length);
  const cambiarFila = (i: number, c: Partial<BancaConfig["tramos"][number]>) =>
    onCambio({ ...cfg, tramos: cfg.tramos.map((t, j) => (j === i ? { ...t, ...c } : t)) });
  const errGeneral = errores.filter((e) => e.campo === "tramos").map((e) => e.mensaje);
  return (
    <div className="max-w-xl">
      <div className="overflow-clip rounded-ctl border border-line">
        <table className="w-full text-body">
          <caption className="sr-only">Tramos de stake por EV</caption>
          <thead className="bg-s2 text-label text-t3">
            <tr>
              <th scope="col" className="px-3 py-2 text-left font-[550]">
                EV desde
              </th>
              <th scope="col" className="hidden px-2 py-2 text-left font-[550] sm:table-cell">
                Hasta
              </th>
              <th scope="col" className="px-2 py-2 text-left font-[550]">
                Stake
              </th>
              <th scope="col" className="w-12 px-1 py-2">
                <span className="sr-only">Quitar</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {cfg.tramos.map((t, i) => {
              const errs = errores.filter((e) => e.campo === `tramos.${i}`).map((e) => e.mensaje);
              const siguiente = cfg.tramos[i + 1];
              return (
                <tr key={ids[i]} className="border-t border-line align-top">
                  <td className="w-[36%] py-2 pr-1 pl-2 sm:px-3">
                    <CampoBanca
                      etiqueta={`Tramo ${i + 1}: EV desde`}
                      mostrarEtiqueta={false}
                      sufijo="%"
                      escala={100}
                      decimales={1}
                      valor={t.ev_min}
                      onCambio={(v) => cambiarFila(i, { ev_min: v })}
                      errores={errs.filter((m) => m.includes("EV"))}
                    />
                    <span className="mt-1 block pl-1 text-[11px] text-t3 sm:hidden" data-num>
                      {siguiente && Number.isFinite(siguiente.ev_min) ? `hasta < ${pct(siguiente.ev_min)}` : "en adelante"}
                    </span>
                  </td>
                  <td className="hidden px-2 py-2 sm:table-cell">
                    <span className="flex h-11 items-center text-small whitespace-nowrap text-t3 lg:h-9" data-num>
                      {siguiente && Number.isFinite(siguiente.ev_min) ? `< ${pct(siguiente.ev_min)}` : "en adelante"}
                    </span>
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Stepper
                        etiqueta={`Tramo ${i + 1}: stake`}
                        tamano="sm"
                        valor={Number.isFinite(t.stake_u) ? t.stake_u : 0}
                        min={0}
                        max={20}
                        paso={0.25}
                        formato={(v) => `${formatNumeroCompacto(v, 2)}u`}
                        onCambio={(v) => cambiarFila(i, { stake_u: v })}
                      />
                      <span className="text-small text-t3" data-num>
                        {formatEur(t.stake_u * unidad)}
                      </span>
                    </div>
                    {errs.some((m) => m.includes("stake")) ? <p className="mt-1 text-small text-warn">{errs.filter((m) => m.includes("stake")).join(" ")}</p> : null}
                  </td>
                  <td className="px-1 py-2 text-center">
                    <button
                      type="button"
                      aria-label={`Quitar tramo ${i + 1}`}
                      disabled={cfg.tramos.length <= 1}
                      onClick={() => {
                        setIds((x) => x.filter((_, j) => j !== i));
                        onCambio({ ...cfg, tramos: cfg.tramos.filter((_, j) => j !== i) });
                      }}
                      className="inline-flex size-11 items-center justify-center rounded-ctl text-t3 transition-colors duration-120 hover:bg-neg-soft hover:text-neg disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-t3 lg:size-9"
                    >
                      <IconoPapelera width={16} height={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {errGeneral.length ? <p className="mt-2 text-small text-warn">{errGeneral.join(" ")}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <Boton
          variante="secundario"
          tamano="sm"
          icono={<IconoMas />}
          disabled={cfg.tramos.length >= 8}
          onClick={() => {
            const ult = cfg.tramos[cfg.tramos.length - 1];
            const ev = ult && Number.isFinite(ult.ev_min) ? Math.round((ult.ev_min + 0.03) * 1000) / 1000 : 0.05;
            const st = ult && Number.isFinite(ult.stake_u) ? Math.min(20, ult.stake_u + 0.25) : 0.25;
            setIds((x) => [...x, sig]);
            setSig((s) => s + 1);
            onCambio({ ...cfg, tramos: [...cfg.tramos, { ev_min: ev, stake_u: st }] });
          }}
        >
          Añadir tramo
        </Boton>
        <Boton
          variante="fantasma"
          tamano="sm"
          onClick={() => {
            const rec = BANCA_POR_DEFECTO.tramos.map((t) => ({ ...t }));
            setIds(rec.map((_, i) => sig + i));
            setSig((s) => s + rec.length);
            onCambio({ ...cfg, tramos: rec });
          }}
        >
          Usar tramos recomendados
        </Boton>
      </div>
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
    <div className="max-w-xl space-y-2">
      {cfg.topes_mercado.length === 0 ? <p className="text-body text-t3">Sin topes por mercado: todos usan los tramos de EV.</p> : null}
      <ul className="space-y-2">
        {cfg.topes_mercado.map((t, i) => {
          const errs = errores.filter((e) => e.campo === `topes_mercado.${i}`).map((e) => e.mensaje);
          return (
            <li key={ids[i]} className="flex flex-wrap items-center gap-2">
              <label htmlFor={`tope-${ids[i]}`} className="sr-only">
                Tope {i + 1}: mercado
              </label>
              <select
                id={`tope-${ids[i]}`}
                value={t.mercado}
                onChange={(e) => cambiarFila(i, { mercado: e.target.value })}
                className="h-11 min-w-0 flex-1 basis-44 rounded-ctl border border-line-2 bg-s3 px-3 text-body text-t1 transition-colors duration-120 focus:border-pos focus:bg-s1 claro:bg-s1 lg:h-9"
              >
                {OPCIONES_MERCADO.filter((o) => o.valor === t.mercado || !usados.has(o.valor)).map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.etiqueta}
                  </option>
                ))}
              </select>
              <Stepper
                etiqueta={`Tope ${i + 1}: máximo`}
                tamano="sm"
                valor={Number.isFinite(t.max_u) ? t.max_u : 0}
                min={0}
                max={20}
                paso={0.25}
                formato={(v) => `máx. ${formatNumeroCompacto(v, 2)}u`}
                onCambio={(v) => cambiarFila(i, { max_u: v })}
              />
              <button
                type="button"
                aria-label={`Quitar tope ${i + 1}`}
                onClick={() => {
                  setIds((x) => x.filter((_, j) => j !== i));
                  onCambio({ ...cfg, topes_mercado: cfg.topes_mercado.filter((_, j) => j !== i) });
                }}
                className="inline-flex size-11 items-center justify-center rounded-ctl text-t3 transition-colors duration-120 hover:bg-neg-soft hover:text-neg lg:size-9"
              >
                <IconoPapelera width={16} height={16} />
              </button>
              {errs.length ? <p className="basis-full text-small text-warn">{errs.join(" ")}</p> : null}
            </li>
          );
        })}
      </ul>
      <Boton
        variante="secundario"
        tamano="sm"
        icono={<IconoMas />}
        disabled={usados.size >= OPCIONES_MERCADO.length}
        onClick={() => {
          const libre = OPCIONES_MERCADO.find((o) => !usados.has(o.valor));
          if (!libre) return;
          setIds((x) => [...x, sig]);
          setSig((s) => s + 1);
          onCambio({ ...cfg, topes_mercado: [...cfg.topes_mercado, { mercado: libre.valor, max_u: 0.5 }] });
        }}
      >
        Añadir tope
      </Boton>
    </div>
  );
}
