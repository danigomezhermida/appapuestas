"use client";

/**
 * /seguimiento: líneas seguidas en este dispositivo (localStorage).
 *  · KPIs: pendientes, verdes, rojas, anuladas; apostado, beneficio y yield (sólo líneas
 *    resueltas con cuota y stake) y consumo del tope diario.
 *  · Pestaña «Partidos de hoy/próximos» (modo partido): partido, hora, estado del once,
 *    p, cuota, EV, stake; se resuelven solas (verde/roja/anulada) con el valor real.
 *  · Pestaña «Radar fijo»: hit rate de la línea en la temporada, próximo partido y últimos 5.
 *  · Filtros, edición (cuota → EV, stake, nota), borrado con confirmación y CSV.
 */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { LeyendaTira, TiraPartidos } from "@/components/tendencias/TiraPartidos";
import { IconoBanca } from "@/components/ui/Iconos";
import { Pestanas } from "@/components/ui/Pestanas";
import { cx, EsqueletoLista, Insignia, Tarjeta } from "@/components/ui/basicos";
import { Segmentado, Selector } from "@/components/ui/controles";
import type { ContextoLineaVivo, RespuestaContexto } from "@/lib/data/seguimiento";
import { topeDiarioU, valorUnidadEur, type BancaConfig } from "@/lib/engine/banca";
import { calcularEV, calcularValor } from "@/lib/engine/valor";
import { fechaMadrid } from "@/lib/fechas";
import {
  etiquetaDia,
  formatCuota,
  formatEur,
  formatEV,
  formatFechaCorta,
  formatHora,
  formatLineaMercado,
  formatNumeroCompacto,
  formatPct,
  formatRecord,
  formatU,
  parseCuota,
  parseDecimal,
} from "@/lib/format";
import { etiquetaMercado } from "@/lib/mercados";
import {
  beneficioLinea,
  calcularKpis,
  contextoReconstruido,
  ETIQUETA_ONCE,
  filtrarLineas,
  FILTROS_SEGUIMIENTO_DEFECTO,
  lineasACsv,
  nombreArchivoCsv,
  OPCIONES_ESTADO,
  OPCIONES_OBJETIVO,
  ordenarLineasPartido,
  ordenarLineasRadar,
  stakeEurLinea,
  type FiltroEstadoLinea,
  type FiltroObjetivoLinea,
  type FiltrosSeguimiento,
} from "@/lib/seguimiento";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import {
  almacenLineas,
  pushLineaGuardada,
  stakeHoyU,
  validarLinea,
  type ContextoLinea,
  type LineaSeguida,
} from "@/lib/storage/lineas";

// ---------- Contexto en vivo (API) ---------------------------------------------------------

function claveObjetivos(lineas: readonly LineaSeguida[]): string {
  return JSON.stringify(
    lineas
      .map((l) => [l.client_id, l.modo, l.tipo_objetivo, l.partido_id, l.jugador_id, l.equipo_id, l.mercado, l.linea, l.lado, l.estado])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

function useContextoLineas(lineas: readonly LineaSeguida[], activo: boolean) {
  const clave = useMemo(() => claveObjetivos(lineas), [lineas]);
  const [estado, setEstado] = useState<{ clave: string; datos: RespuestaContexto | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!activo) return;
    const objetivos = (JSON.parse(clave) as unknown[][]).map((x) => ({
      client_id: x[0],
      modo: x[1],
      tipo_objetivo: x[2],
      partido_id: x[3],
      jugador_id: x[4],
      equipo_id: x[5],
      mercado: x[6],
      linea: x[7],
      lado: x[8],
    }));
    if (!objetivos.length) return;
    const ctrl = new AbortController();
    fetch("/api/seguimiento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineas: objetivos }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<RespuestaContexto>) : Promise.reject(new Error(String(r.status)))))
      .then((datos) => setEstado({ clave, datos, error: false }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setEstado((prev) => ({ clave, datos: prev?.datos ?? null, error: true }));
      });
    return () => ctrl.abort();
  }, [clave, activo]);

  return {
    datos: estado?.datos ?? null,
    cargando: activo && lineas.length > 0 && estado?.clave !== clave,
    error: estado?.clave === clave && estado.error,
  };
}

// ---------- Página ---------------------------------------------------------------------------

export function SeguimientoCliente({ tabInicial }: { tabInicial: string | null }) {
  const hidratado = useHidratado();
  const { lineas, actualizar, eliminar } = useLineasSeguidas();
  const { banca } = useBanca();
  const [filtros, setFiltros] = useState<FiltrosSeguimiento>(FILTROS_SEGUIMIENTO_DEFECTO);
  const ctx = useContextoLineas(lineas, hidratado);

  // Líneas llegadas desde la cuenta sin `contexto`: se completa con los nombres del contexto en vivo
  // (no cambia `actualizado_en`, así que no se vuelve a sincronizar).
  useEffect(() => {
    const vivos = ctx.datos?.lineas;
    if (!vivos) return;
    const nuevos = new Map<string, ContextoLinea>();
    for (const l of almacenLineas.leer()) {
      const c = contextoReconstruido(l, vivos[l.client_id]);
      if (c) nuevos.set(l.client_id, c);
    }
    if (nuevos.size) almacenLineas.guardar((prev) => prev.map((l) => (nuevos.has(l.client_id) && !l.contexto ? { ...l, contexto: nuevos.get(l.client_id)! } : l)));
  }, [ctx.datos]);

  if (!hidratado) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Cargando tus líneas">
        <EsqueletoLista filas={2} />
        <EsqueletoLista filas={4} />
      </div>
    );
  }

  const unidad = valorUnidadEur(banca);
  const partido = filtrarLineas(
    lineas.filter((l) => l.modo === "partido"),
    filtros,
  );
  const radar = filtrarLineas(
    lineas.filter((l) => l.modo === "radar"),
    filtros,
  );
  const nPartido = lineas.filter((l) => l.modo === "partido").length;
  const nRadar = lineas.length - nPartido;

  function exportar() {
    const csv = lineasACsv(lineas, unidad);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivoCsv();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <Kpis lineas={lineas} banca={banca} />

      {lineas.length === 0 ? (
        <Vacio />
      ) : (
        <>
          <Filtros filtros={filtros} onCambio={setFiltros} onExportar={exportar} />
          {ctx.error ? (
            <p role="status" className="rounded-lg border border-aviso/30 bg-aviso/10 px-3 py-2 text-xs text-aviso">
              No se pudo cargar el estado de los partidos. Tus líneas siguen guardadas; se reintentará al volver a la página.
            </p>
          ) : null}
          <Pestanas
            etiqueta="Tipo de seguimiento"
            inicial={tabInicial}
            pestanas={[
              {
                clave: "partidos",
                etiqueta: (
                  <>
                    Partidos de hoy/próximos <span className="num text-texto-3">({nPartido})</span>
                  </>
                ),
                contenido: (
                  <ListaLineas
                    lineas={ordenarLineasPartido(partido)}
                    total={nPartido}
                    modo="partido"
                    banca={banca}
                    todas={lineas}
                    ctx={ctx}
                    onActualizar={actualizar}
                    onEliminar={eliminar}
                  />
                ),
              },
              {
                clave: "radar",
                etiqueta: (
                  <>
                    Radar fijo <span className="num text-texto-3">({nRadar})</span>
                  </>
                ),
                contenido: (
                  <ListaLineas
                    lineas={ordenarLineasRadar(radar)}
                    total={nRadar}
                    modo="radar"
                    banca={banca}
                    todas={lineas}
                    ctx={ctx}
                    onActualizar={actualizar}
                    onEliminar={eliminar}
                  />
                ),
              },
            ]}
          />
        </>
      )}
    </div>
  );
}

function Vacio() {
  return (
    <Tarjeta className="p-6 text-center">
      <h2 className="text-base font-semibold text-texto">Aún no sigues ninguna línea</h2>
      <p className="mx-auto mt-1 max-w-md text-sm text-texto-2">
        Abre un jugador, un equipo o un partido, escribe la cuota de tu casa en la calculadora y pulsa «Seguir línea». Se guardan sólo en
        este dispositivo.
      </p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <Link
          href="/"
          className="inline-flex h-10 lg:h-9 items-center rounded-lg bg-acento px-3 text-sm font-semibold text-fondo hover:bg-acento-fuerte"
        >
          Ver la jornada
        </Link>
        <Link
          href="/tendencias"
          className="inline-flex h-10 lg:h-9 items-center rounded-lg border border-borde-fuerte px-3 text-sm font-medium text-texto-2 hover:text-texto"
        >
          Ver tendencias
        </Link>
      </div>
    </Tarjeta>
  );
}

// ---------- KPIs -------------------------------------------------------------------------------

function Kpis({ lineas, banca }: { lineas: readonly LineaSeguida[]; banca: BancaConfig }) {
  const unidad = valorUnidadEur(banca);
  const k = calcularKpis(lineas, unidad);
  const hoy = stakeHoyU(lineas);
  const tope = topeDiarioU(banca);
  const usoTope = tope > 0 ? Math.min(1, hoy / tope) : 0;
  const tonoBeneficio = k.beneficio_u > 0 ? "text-verde" : k.beneficio_u < 0 ? "text-rojo" : "text-texto";
  const signo = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");

  return (
    <section aria-label="Resumen de tus líneas" className="space-y-3">
      <dl className="grid grid-cols-4 gap-2">
        <Kpi
          compacto
          etiqueta="Pendientes"
          valor={String(k.pendientes)}
          detalle={k.pendiente_u > 0 ? `${formatU(k.pendiente_u)} en juego` : "Sin stake en juego"}
        />
        <Kpi compacto etiqueta="Verdes" valor={String(k.verdes)} tono="text-verde" marca="✓" />
        <Kpi compacto etiqueta="Rojas" valor={String(k.rojas)} tono="text-rojo" marca="✗" />
        <Kpi compacto etiqueta="Anuladas" valor={String(k.anuladas)} detalle="Push o sin minutos" />
      </dl>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Kpi etiqueta="Apostado" valor={formatU(k.apostado_u)} detalle={`${formatEur(k.apostado_eur)} · ${k.conApuesta} resueltas`} />
        <Kpi
          etiqueta="Beneficio"
          valor={`${signo(k.beneficio_u)}${formatU(Math.abs(k.beneficio_u))}`}
          tono={tonoBeneficio}
          detalle={`${signo(k.beneficio_eur)}${formatEur(Math.abs(k.beneficio_eur))}`}
        />
        <Kpi
          etiqueta="Yield"
          valor={k.yield === null ? "—" : formatEV(k.yield)}
          tono={k.yield === null ? undefined : k.yield > 0 ? "text-verde" : k.yield < 0 ? "text-rojo" : undefined}
          detalle="Beneficio / apostado"
        />
        <div className="rounded-xl border border-borde bg-superficie p-3">
          <dt className="flex items-center justify-between gap-2 text-xs text-texto-3">
            <span>Stake de hoy</span>
            <Link
              href="/seguimiento/banca"
              className="-my-3 -mr-1 inline-flex min-h-10 items-center gap-1 px-1 font-medium text-texto-2 hover:text-acento lg:my-0 lg:min-h-0"
            >
              <IconoBanca width={13} height={13} />
              Banca
            </Link>
          </dt>
          <dd className="num mt-1 text-lg leading-tight font-semibold text-texto">
            {formatU(hoy)} <span className="text-sm font-normal text-texto-3">de {formatU(tope)}</span>
          </dd>
          <dd>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-superficie-3"
              role="meter"
              aria-label="Uso del tope diario"
              aria-valuemin={0}
              aria-valuemax={tope}
              aria-valuenow={hoy}
            >
              <div
                className={cx("h-full rounded-full", usoTope >= 1 ? "bg-rojo" : usoTope >= 0.8 ? "bg-aviso" : "bg-acento")}
                style={{ width: `${usoTope * 100}%` }}
              />
            </div>
            <p className="num mt-1 text-[11px] text-texto-3">1u = {formatEur(unidad)}</p>
          </dd>
        </div>
      </dl>
      <p className="text-[11px] leading-relaxed text-texto-3">
        Apostado, beneficio y yield cuentan sólo líneas resueltas en verde o roja con cuota y stake. Las resueltas usan el € guardado al
        seguirlas; las pendientes se muestran con tu unidad actual.
      </p>
    </section>
  );
}

function Kpi({
  etiqueta,
  valor,
  detalle,
  tono,
  marca,
  compacto = false,
}: {
  etiqueta: string;
  valor: string;
  detalle?: string;
  tono?: string;
  marca?: string;
  /** Fila de 4 en móvil: menos relleno y sin detalle. */
  compacto?: boolean;
}) {
  return (
    <div className={cx("min-w-0 rounded-xl border border-borde bg-superficie", compacto ? "p-2.5 sm:p-3" : "p-3")}>
      <dt className={cx("truncate text-texto-3", compacto ? "text-[11px] sm:text-xs" : "text-xs")}>{etiqueta}</dt>
      <dd className={cx("num mt-1 text-lg leading-tight font-semibold", tono ?? "text-texto")}>
        {marca ? (
          <span aria-hidden="true" className="mr-1 text-sm">
            {marca}
          </span>
        ) : null}
        {valor}
      </dd>
      {detalle ? <dd className={cx("num mt-1 text-[11px] text-texto-3", compacto && "hidden sm:block")}>{detalle}</dd> : null}
    </div>
  );
}

// ---------- Filtros ------------------------------------------------------------------------------

function Filtros({
  filtros,
  onCambio,
  onExportar,
}: {
  filtros: FiltrosSeguimiento;
  onCambio: (f: FiltrosSeguimiento) => void;
  onExportar: () => void;
}) {
  return (
    <div className="flex flex-wrap items-end gap-3">
      <Segmentado<FiltroEstadoLinea>
        etiqueta="Estado"
        ocultarEtiqueta={false}
        tamano="sm"
        opciones={OPCIONES_ESTADO}
        valor={filtros.estado}
        onCambio={(estado) => onCambio({ ...filtros, estado })}
      />
      <Selector
        etiqueta="Objetivo"
        className="w-44"
        valor={filtros.objetivo}
        opciones={OPCIONES_OBJETIVO}
        onCambio={(v) => onCambio({ ...filtros, objetivo: v as FiltroObjetivoLinea })}
      />
      <div className="min-w-0 flex-1 basis-44">
        <label htmlFor="buscar-lineas" className="mb-1.5 block text-xs font-medium text-texto-3">
          Buscar
        </label>
        <input
          id="buscar-lineas"
          type="search"
          value={filtros.texto}
          onChange={(e) => onCambio({ ...filtros, texto: e.target.value })}
          placeholder="Jugador, equipo, mercado o nota"
          className="h-10 lg:h-8 w-full rounded-lg border border-borde bg-superficie px-2.5 text-base lg:text-sm text-texto placeholder:text-texto-3 hover:border-borde-fuerte"
        />
      </div>
      <button
        type="button"
        onClick={onExportar}
        className="inline-flex h-10 lg:h-8 items-center rounded-lg border border-borde-fuerte px-3 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento"
      >
        Exportar CSV
      </button>
    </div>
  );
}

// ---------- Lista y tarjetas -------------------------------------------------------------------

interface PropsLista {
  lineas: LineaSeguida[];
  total: number;
  modo: "partido" | "radar";
  banca: BancaConfig;
  todas: readonly LineaSeguida[];
  ctx: { datos: RespuestaContexto | null; cargando: boolean };
  onActualizar: (id: string, cambios: Parameters<ReturnType<typeof useLineasSeguidas>["actualizar"]>[1]) => void;
  onEliminar: (id: string) => void;
}

function ListaLineas({ lineas, total, modo, onEliminar, ...resto }: PropsLista) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [anuncio, setAnuncio] = useState("");
  // Tras borrar, el foco pasa a la tarjeta siguiente (o anterior, o a la lista) y se anuncia.
  // (ref, no estado: se aplica tras el render que ya no tiene la tarjeta borrada).
  const enfocar = useRef<{ id: string | null } | null>(null);
  useEffect(() => {
    const pendiente = enfocar.current;
    if (!pendiente) return;
    enfocar.current = null;
    const destino = pendiente.id ? document.getElementById(idAccionesLinea(pendiente.id)) : null;
    (destino ?? contenedor.current)?.focus();
  });

  function eliminar(id: string) {
    const i = lineas.findIndex((x) => x.client_id === id);
    const vecina = lineas[i + 1] ?? lineas[i - 1] ?? null;
    onEliminar(id);
    setAnuncio("Línea eliminada.");
    enfocar.current = { id: vecina?.client_id ?? null };
  }

  let cuerpo: React.ReactNode;
  if (total === 0)
    cuerpo = (
      <p className="rounded-xl border border-dashed border-borde px-4 py-8 text-center text-sm text-texto-3">
        {modo === "partido"
          ? "No tienes líneas para partidos concretos. Usa «Partido próximo» en la calculadora."
          : "Tu radar está vacío. Usa «Radar fijo» en la calculadora para vigilar una línea jornada a jornada."}
      </p>
    );
  else if (lineas.length === 0) cuerpo = <p className="px-1 py-6 text-center text-sm text-texto-3">Ninguna línea coincide con los filtros.</p>;
  else
    cuerpo = (
      <>
        {modo === "radar" ? <LeyendaTira /> : null}
        <ul className="space-y-3">
          {lineas.map((l) => (
            <TarjetaLinea key={l.client_id} l={l} modo={modo} onEliminar={eliminar} {...resto} />
          ))}
        </ul>
      </>
    );
  return (
    <div ref={contenedor} tabIndex={-1} role="group" aria-label="Líneas seguidas" className="space-y-3 outline-none">
      <p role="status" className="sr-only">
        {anuncio}
      </p>
      {cuerpo}
    </div>
  );
}

/** id del primer botón de acciones de una tarjeta (destino del foco tras borrar otra). */
function idAccionesLinea(clientId: string): string {
  return `acciones-${clientId}`;
}

function enlaceObjetivo(l: LineaSeguida): string | null {
  const qs = new URLSearchParams({ mercado: l.mercado, linea: String(l.linea), lado: l.lado }).toString();
  if (l.tipo_objetivo === "jugador" && l.jugador_id) return `/jugador/${l.jugador_id}?${qs}`;
  if (l.tipo_objetivo === "equipo" && l.equipo_id) return `/equipo/${l.equipo_id}?${qs}`;
  if (l.partido_id) return `/partido/${l.partido_id}`;
  return null;
}

function sujeto(l: LineaSeguida): string {
  return (l.contexto?.titulo ?? "").split(" · ")[0] || etiquetaMercado(l.tipo_objetivo, l.mercado);
}

const CHIP_ESTADO = {
  pendiente: { texto: "Pendiente", tono: "neutro" },
  verde: { texto: "✓ Verde", tono: "verde" },
  rojo: { texto: "✗ Roja", tono: "rojo" },
  anulada: { texto: "Anulada", tono: "aviso" },
} as const;

function TarjetaLinea({
  l,
  modo,
  banca,
  todas,
  ctx,
  onActualizar,
  onEliminar,
}: Omit<PropsLista, "lineas" | "total"> & { l: LineaSeguida }) {
  const [editando, setEditando] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const vivo: ContextoLineaVivo | null = ctx.datos?.lineas[l.client_id] ?? null;
  const unidad = valorUnidadEur(banca);
  const href = enlaceObjetivo(l);
  const mercadoTxt = `${etiquetaMercado(l.tipo_objetivo, l.mercado)} · ${formatLineaMercado(l.mercado, l.linea, l.lado)}`;
  const eur = stakeEurLinea(l, unidad);
  const b = beneficioLinea(l, unidad);
  const chip = CHIP_ESTADO[l.estado];
  const p = vivo?.partido ?? null;
  const ahoraIso = ctx.datos?.ahora ?? l.actualizado_en;

  let estadoPartido: string | null = null;
  if (l.estado === "pendiente" && modo === "partido" && p) {
    if (p.estado === "cancelado") estadoPartido = "Cancelado";
    else if (p.stats_completas) estadoPartido = "Resolviendo…";
    else if (p.empezado) estadoPartido = p.estado === "finalizado" ? "Esperando estadísticas" : "En juego";
  }

  return (
    <Tarjeta as="li" className={cx("p-4", l.estado === "verde" && "border-verde/30", l.estado === "rojo" && "border-rojo/30")}>
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <div className="flex flex-wrap items-center gap-2">
            <Insignia tono={chip.tono}>{chip.texto}</Insignia>
            {estadoPartido ? <Insignia tono="info">{estadoPartido}</Insignia> : null}
            {href ? (
              <Link href={href} className="min-w-0 truncate text-sm font-semibold text-texto hover:text-acento">
                {sujeto(l)}
              </Link>
            ) : (
              <span className="truncate text-sm font-semibold text-texto">{sujeto(l)}</span>
            )}
          </div>
          <p className="mt-1 text-sm text-texto-2">{mercadoTxt}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {confirmar ? (
            <>
              <span className="text-xs text-texto-2">¿Eliminar?</span>
              <button
                type="button"
                onClick={() => onEliminar(l.client_id)}
                className="h-10 lg:h-8 rounded-lg bg-rojo/15 px-2.5 text-xs font-semibold text-rojo ring-1 ring-rojo/40 ring-inset hover:bg-rojo/25"
              >
                Sí, eliminar
              </button>
              <button
                type="button"
                onClick={() => setConfirmar(false)}
                className="h-10 lg:h-8 rounded-lg px-2.5 text-xs font-medium text-texto-2 hover:text-texto"
              >
                No
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                id={idAccionesLinea(l.client_id)}
                aria-expanded={editando}
                onClick={() => setEditando((v) => !v)}
                className="h-10 lg:h-8 rounded-lg border border-borde px-2.5 text-xs font-medium text-texto-2 hover:border-borde-fuerte hover:text-texto"
              >
                {editando ? "Cerrar" : "Editar"}
              </button>
              <button
                type="button"
                onClick={() => setConfirmar(true)}
                aria-label={`Eliminar ${sujeto(l)} · ${mercadoTxt}`}
                className="h-10 lg:h-8 rounded-lg border border-borde px-2.5 text-xs font-medium text-texto-2 hover:border-rojo/50 hover:text-rojo"
              >
                Eliminar
              </button>
            </>
          )}
        </div>
      </div>

      {/* Partido / próximo partido + once */}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-texto-2">
        {p ? (
          <Link href={`/partido/${p.id}`} className="inline-flex min-w-0 items-center gap-1.5 hover:text-acento">
            {modo === "radar" ? <span className="text-texto-3">Próximo:</span> : null}
            <span className="truncate font-medium text-texto">
              {p.local.nombre}{" "}
              {p.goles_local !== null && p.goles_visitante !== null && p.empezado ? `${p.goles_local}–${p.goles_visitante}` : "–"}{" "}
              {p.visitante.nombre}
            </span>
          </Link>
        ) : ctx.cargando ? (
          <span className="inline-block h-3 w-40 animate-pulse rounded bg-superficie-3" aria-hidden="true" />
        ) : (
          <span className="text-texto-3">
            {l.contexto?.subtitulo && modo === "partido" ? l.contexto.subtitulo : "Sin próximo partido programado"}
          </span>
        )}
        {(p?.fecha_utc ?? (modo === "partido" ? l.contexto?.fecha_utc : null)) ? (
          <span className="num text-texto-3">
            {etiquetaDia(fechaMadrid((p?.fecha_utc ?? l.contexto?.fecha_utc)!), ahoraIso)} ·{" "}
            {formatHora((p?.fecha_utc ?? l.contexto?.fecha_utc)!)}
            {p ? ` · ${p.liga}${p.jornada ? ` J${p.jornada}` : ""}` : ""}
          </span>
        ) : null}
        {vivo?.once ? (
          <span title={ETIQUETA_ONCE[vivo.once].ayuda}>
            <Insignia tono={ETIQUETA_ONCE[vivo.once].tono}>{ETIQUETA_ONCE[vivo.once].texto}</Insignia>
          </span>
        ) : null}
      </div>

      {modo === "radar" ? <BloqueRadar l={l} vivo={vivo} cargando={ctx.cargando} equipos={ctx.datos?.equipos ?? {}} /> : null}

      {/* Cifras */}
      <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 border-t border-borde/60 pt-3 sm:grid-cols-6">
        <Cifra etiqueta="p modelo" valor={formatPct(l.p_modelo, 1)} />
        <Cifra etiqueta="Cuota" valor={l.cuota_manual ? formatCuota(l.cuota_manual) : "—"} />
        <Cifra
          etiqueta="EV"
          valor={formatEV(l.ev_calculado)}
          tono={
            l.ev_calculado === null
              ? undefined
              : l.ev_calculado >= banca.ev_minimo
                ? "text-verde"
                : l.ev_calculado > 0
                  ? "text-aviso"
                  : "text-rojo"
          }
        />
        <Cifra
          etiqueta="Stake"
          valor={l.stake_u ? formatU(l.stake_u) : "—"}
          detalle={eur !== null ? `${formatEur(eur)}${l.estado === "pendiente" ? "*" : ""}` : undefined}
        />
        {modo === "partido" ? (
          <Cifra etiqueta="Valor real" valor={l.valor_real === null ? "—" : formatNumeroCompacto(l.valor_real, 1)} />
        ) : (
          <Cifra etiqueta="Seguida" valor={formatFechaCorta(l.creado_en)} />
        )}
        <Cifra
          etiqueta="Beneficio"
          valor={b ? `${b.u > 0 ? "+" : b.u < 0 ? "−" : ""}${formatU(Math.abs(b.u))}` : "—"}
          detalle={b ? `${b.eur > 0 ? "+" : b.eur < 0 ? "−" : ""}${formatEur(Math.abs(b.eur))}` : undefined}
          tono={b ? (b.u > 0 ? "text-verde" : b.u < 0 ? "text-rojo" : undefined) : undefined}
        />
      </dl>
      {l.estado === "pendiente" && eur !== null ? (
        <p className="mt-1 text-[11px] text-texto-3">* € con tu unidad actual (1u = {formatEur(unidad)}).</p>
      ) : null}
      {!l.cuota_manual ? <p className="mt-1 text-[11px] text-texto-3">Sin cuota: sólo seguimiento, no cuenta para el yield.</p> : null}
      {l.nota ? <p className="mt-2 rounded-lg bg-superficie-2 px-3 py-2 text-xs text-texto-2">{l.nota}</p> : null}

      {editando ? (
        <EditorLinea
          l={l}
          banca={banca}
          todas={todas}
          onGuardar={(c) => {
            onActualizar(l.client_id, c);
            setEditando(false);
          }}
        />
      ) : null}
    </Tarjeta>
  );
}

function Cifra({ etiqueta, valor, detalle, tono }: { etiqueta: string; valor: string; detalle?: string; tono?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-texto-3">{etiqueta}</dt>
      <dd className={cx("num truncate text-sm font-semibold", tono ?? "text-texto")}>{valor}</dd>
      {detalle ? <dd className="num truncate text-[11px] text-texto-3">{detalle}</dd> : null}
    </div>
  );
}

function BloqueRadar({
  l,
  vivo,
  cargando,
  equipos,
}: {
  l: LineaSeguida;
  vivo: ContextoLineaVivo | null;
  cargando: boolean;
  equipos: RespuestaContexto["equipos"];
}) {
  if (!vivo) return cargando ? <div className="mt-3 h-[84px] animate-pulse rounded-lg bg-superficie-2" aria-hidden="true" /> : null;
  const h = vivo.hit;
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:items-center">
      <div>
        <p className="text-[11px] text-texto-3">Hit rate temporada{vivo.temporada ? ` ${vivo.temporada.replace("-", "/")}` : ""}</p>
        <p className="num text-xl leading-tight font-semibold text-texto">
          {formatPct(h?.tasa ?? null, 0)}{" "}
          <span className="text-xs font-normal text-texto-3">{h ? formatRecord(h.aciertos, h.total) : ""}</span>
        </p>
      </div>
      <div className="max-w-sm">
        <p className="mb-1 text-[11px] text-texto-3">Últimos 5</p>
        {vivo.ultimos5.length ? (
          <TiraPartidos
            items={vivo.ultimos5}
            equipos={equipos}
            huecos={5}
            binario={l.mercado === "btts"}
            descripcion={`${etiquetaMercado(l.tipo_objetivo, l.mercado)}, ${formatLineaMercado(l.mercado, l.linea, l.lado)}`}
          />
        ) : (
          <p className="text-xs text-texto-3">Sin partidos esta temporada.</p>
        )}
      </div>
    </div>
  );
}

// ---------- Editor ------------------------------------------------------------------------------

function EditorLinea({
  l,
  banca,
  todas,
  onGuardar,
}: {
  l: LineaSeguida;
  banca: BancaConfig;
  todas: readonly LineaSeguida[];
  onGuardar: (c: {
    cuota_manual: number | null;
    ev_calculado: number | null;
    stake_u: number | null;
    stake_eur: number | null;
    nota: string | null;
  }) => void;
}) {
  const [cuotaTxt, setCuotaTxt] = useState(l.cuota_manual ? formatCuota(l.cuota_manual) : "");
  const [stakeTxt, setStakeTxt] = useState(l.stake_u !== null ? formatNumeroCompacto(l.stake_u, 2) : "");
  // Mientras el usuario no toque el stake, sigue al recomendado al cambiar la cuota.
  const [stakeTocado, setStakeTocado] = useState(false);
  const [nota, setNota] = useState(l.nota ?? "");
  const [error, setError] = useState<string | null>(null);
  const unidad = valorUnidadEur(banca);
  // Push de líneas enteras (se devuelve el stake): EV = p·cuota + q − 1, como la calculadora.
  const pPush = pushLineaGuardada(l);
  // Stake recomendado con la banca actual (sin contar esta línea en el consumo de hoy).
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
  /** El stake escrito no cuadra con la cuota: por encima del recomendado o EV bajo tu mínimo. */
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
    const cambios = {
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
  }

  const idBase = `ed-${l.client_id}`;
  return (
    <form onSubmit={guardar} className="mt-3 space-y-3 rounded-lg border border-borde bg-superficie-2 p-3" aria-label="Editar línea">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor={`${idBase}-cuota`} className="mb-1 block text-xs font-medium text-texto-3">
            Cuota
          </label>
          <input
            id={`${idBase}-cuota`}
            inputMode="decimal"
            value={cuotaTxt}
            onChange={(e) => cambiarCuota(e.target.value)}
            placeholder="p. ej. 1,96"
            aria-invalid={cuotaInvalida}
            className={cx(
              "num h-10 lg:h-9 w-full rounded-lg border bg-superficie px-2.5 text-base lg:text-sm text-texto",
              cuotaInvalida ? "border-rojo" : "border-borde",
            )}
          />
          <p className="num mt-1 text-[11px] text-texto-3">
            {cuotaInvalida ? <span className="text-rojo">Cuota no válida (entre 1 y 1000).</span> : <>EV con esta cuota: {formatEV(ev)}</>}
          </p>
        </div>
        <div>
          <label htmlFor={`${idBase}-stake`} className="mb-1 block text-xs font-medium text-texto-3">
            Stake (u)
          </label>
          <input
            id={`${idBase}-stake`}
            inputMode="decimal"
            value={stakeTxt}
            onChange={(e) => {
              setStakeTxt(e.target.value);
              setStakeTocado(true);
              setError(null);
            }}
            placeholder="0,5"
            aria-invalid={stakeInvalido}
            aria-describedby={`${idBase}-stake-ayuda`}
            disabled={cuota === null}
            className={cx(
              "num h-10 lg:h-9 w-full rounded-lg border bg-superficie px-2.5 text-base lg:text-sm text-texto disabled:opacity-50",
              stakeInvalido ? "border-rojo" : "border-borde",
            )}
          />
          <p id={`${idBase}-stake-ayuda`} className="num mt-1 text-[11px] text-texto-3">
            {stakeInvalido ? (
              <span className="text-rojo">Stake entre 0 y 100u.</span>
            ) : cuota === null ? (
              "Sin cuota no hay stake."
            ) : (
              <>
                = {formatEur((stake ?? 0) * unidad)}
                {rec ? (
                  <>
                    {" · "}
                    <button
                      type="button"
                      className="-my-3 inline-flex min-h-10 items-center font-medium text-acento hover:underline lg:my-0 lg:min-h-0"
                      onClick={() => {
                        setStakeTxt(formatNumeroCompacto(rec.u, 2));
                        setStakeTocado(false);
                      }}
                    >
                      Usar recomendado {formatU(rec.u)}
                    </button>
                  </>
                ) : null}
                {stakeDesajustado ? (
                  <span className="mt-0.5 block text-aviso">
                    {ev !== null && ev < banca.ev_minimo
                      ? `Con esta cuota el EV (${formatEV(ev)}) está por debajo de tu mínimo: el recomendado es ${formatU(rec?.u ?? 0)}.`
                      : `Stake por encima del recomendado (${formatU(rec?.u ?? 0)}) para esta cuota.`}
                  </span>
                ) : null}
              </>
            )}
          </p>
        </div>
        <div>
          <label htmlFor={`${idBase}-nota`} className="mb-1 block text-xs font-medium text-texto-3">
            Nota
          </label>
          <input
            id={`${idBase}-nota`}
            value={nota}
            maxLength={280}
            onChange={(e) => setNota(e.target.value)}
            className="h-10 lg:h-9 w-full rounded-lg border border-borde bg-superficie px-2.5 text-base lg:text-sm text-texto"
          />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={cuotaInvalida || stakeInvalido}
          className="h-10 lg:h-9 rounded-lg bg-acento px-3 text-sm font-semibold text-fondo hover:bg-acento-fuerte disabled:opacity-50"
        >
          Guardar cambios
        </button>
        <p className="text-[11px] text-texto-3">El € se recalcula con tu unidad actual.</p>
      </div>
      {error ? (
        <p role="alert" className="text-xs text-rojo">
          {error}
        </p>
      ) : null}
    </form>
  );
}
