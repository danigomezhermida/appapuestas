"use client";

/**
 * Filas de /seguimiento (DISENO §3.5).
 *  · FilaLinea: `Sujeto · Mercado · Línea` · partido y hora · once · cuota · EV · stake · estado.
 *    Estados: pendiente (neutro), en juego (punto info), verde (pos-soft + valor real), rojo
 *    (neg-soft + valor real), anulada (t3 tachado suave).
 *  · FilaRadar: hit rate actual, tira U5 y próximo partido.
 * Acciones: deslizar a la izquierda en táctil (Editar / Eliminar) y menú «…» siempre.
 */
import Link from "next/link";
import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { TiraPartidos } from "@/components/tendencias/TiraPartidos";
import { Badge, Skeleton, cx, type VarianteBadge } from "@/components/ui";
import { IconoCerrar, IconoCheck, IconoChevron } from "@/components/ui/Iconos";
import type { ContextoLineaVivo, RespuestaContexto } from "@/lib/data/seguimiento";
import { valorUnidadEur, type BancaConfig } from "@/lib/engine/banca";
import { fechaMadrid } from "@/lib/fechas";
import { abreviaturaEquipo, etiquetaDia, formatCuota, formatEur, formatEV, formatHora, formatLineaMercado, formatNumeroCompacto, formatPct, formatRecord, formatU } from "@/lib/format";
import { etiquetaMercado } from "@/lib/mercados";
import { beneficioLinea, ETIQUETA_ONCE, stakeEurLinea, type EstadoOnceLinea } from "@/lib/seguimiento";
import type { LineaSeguida } from "@/lib/storage/lineas";
import { IconoEditar, IconoPapelera } from "@/components/ui/Iconos";
import { MenuAcciones } from "./MenuAcciones";

// ---------- Utilidades ------------------------------------------------------------------

export function enlaceObjetivo(l: LineaSeguida): string | null {
  const qs = new URLSearchParams({ mercado: l.mercado, linea: String(l.linea), lado: l.lado }).toString();
  if (l.tipo_objetivo === "jugador" && l.jugador_id) return `/jugador/${l.jugador_id}?${qs}`;
  if (l.tipo_objetivo === "equipo" && l.equipo_id) return `/equipo/${l.equipo_id}?${qs}`;
  if (l.partido_id) return `/partido/${l.partido_id}`;
  return null;
}

export function sujetoLinea(l: LineaSeguida): string {
  return (l.contexto?.titulo ?? "").split(" · ")[0] || etiquetaMercado(l.tipo_objetivo, l.mercado);
}

export function mercadoLinea(l: LineaSeguida): string {
  return `${etiquetaMercado(l.tipo_objetivo, l.mercado)} · ${formatLineaMercado(l.mercado, l.linea, l.lado)}`;
}

export function idAccionesLinea(clientId: string): string {
  return `acciones-${clientId}`;
}

/**
 * Vocabulario de badges de once común a toda la app (DISENO §3.2): Once oficial · Previsto ·
 * Duda · Suplente. El resto de estados conserva su texto de lib/seguimiento.
 */
const BADGE_ONCE: Partial<Record<EstadoOnceLinea, { texto: string; variante: VarianteBadge }>> = {
  oficial_titular: { texto: "Once oficial", variante: "oficial" },
  oficial_suplente: { texto: "Suplente", variante: "suplente" },
  previsto_titular: { texto: "Previsto", variante: "previsto" },
  previsto_suplente: { texto: "Duda", variante: "duda" },
};
const VARIANTE_ONCE: Record<string, VarianteBadge> = { verde: "oficial", info: "previsto", aviso: "duda", rojo: "neg", neutro: "neutral" };

function BadgeOnce({ vivo }: { vivo: ContextoLineaVivo | null }) {
  if (!vivo?.once) return null;
  const e = ETIQUETA_ONCE[vivo.once];
  const b = BADGE_ONCE[vivo.once];
  return (
    <Badge variante={b?.variante ?? VARIANTE_ONCE[e.tono] ?? "neutral"} title={e.ayuda}>
      {b?.texto ?? e.texto}
    </Badge>
  );
}

const signo = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");

// ---------- Contenedor deslizable ---------------------------------------------------------

const ANCHO_ACCIONES = 152;

/** En táctil, deslizar a la izquierda descubre Editar / Eliminar. En PC no se desplaza. */
function Deslizable({
  abierta,
  onAbrir,
  onEditar,
  onEliminar,
  etiqueta,
  children,
}: {
  abierta: boolean;
  onAbrir: (v: boolean) => void;
  onEditar: () => void;
  onEliminar: () => void;
  etiqueta: string;
  children: ReactNode;
}) {
  const inicio = useRef<{ x: number; y: number; horizontal: boolean | null } | null>(null);
  const [arrastre, setArrastre] = useState<number | null>(null);
  const base = abierta ? -ANCHO_ACCIONES : 0;
  const x = arrastre ?? base;

  function empezar(e: TouchEvent) {
    inicio.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, horizontal: null };
  }
  function mover(e: TouchEvent) {
    const i = inicio.current;
    if (!i) return;
    const dx = e.touches[0].clientX - i.x;
    const dy = e.touches[0].clientY - i.y;
    if (i.horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) i.horizontal = Math.abs(dx) > Math.abs(dy) * 1.3;
    if (i.horizontal) setArrastre(Math.max(-ANCHO_ACCIONES - 24, Math.min(0, base + dx)));
  }
  function terminar() {
    const i = inicio.current;
    inicio.current = null;
    if (arrastre !== null && i?.horizontal) onAbrir(arrastre < -ANCHO_ACCIONES / 2.5);
    setArrastre(null);
  }

  return (
    <div className="relative overflow-hidden lg:overflow-visible">
      <div className="absolute inset-y-0 right-0 flex lg:hidden" style={{ width: ANCHO_ACCIONES }} aria-hidden={!abierta}>
        <button
          type="button"
          tabIndex={abierta ? 0 : -1}
          onClick={() => {
            onAbrir(false);
            onEditar();
          }}
          aria-label={`Editar ${etiqueta}`}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-s3 text-small font-medium text-t1"
        >
          <IconoEditar width={18} height={18} />
          Editar
        </button>
        <button
          type="button"
          tabIndex={abierta ? 0 : -1}
          onClick={() => {
            onAbrir(false);
            onEliminar();
          }}
          aria-label={`Eliminar ${etiqueta}`}
          className="flex flex-1 flex-col items-center justify-center gap-1 bg-neg-soft text-small font-medium text-neg"
        >
          <IconoPapelera width={18} height={18} />
          Eliminar
        </button>
      </div>
      <div
        onTouchStart={empezar}
        onTouchMove={mover}
        onTouchEnd={terminar}
        onTouchCancel={terminar}
        style={{ transform: x ? `translateX(${x}px)` : undefined, touchAction: "pan-y" }}
        className={cx("relative bg-s1 lg:transform-none!", arrastre === null && "transition-transform duration-180 ease-fv")}
      >
        {children}
      </div>
    </div>
  );
}

// ---------- Fila de línea (partido / historial) ------------------------------------------

export interface PropsFila {
  l: LineaSeguida;
  vivo: ContextoLineaVivo | null;
  cargando: boolean;
  ahora: string;
  banca: BancaConfig;
  abierta: boolean;
  onAbrir: (v: boolean) => void;
  onEditar: () => void;
  onEliminar: () => void;
}

function estadoPendiente(l: LineaSeguida, vivo: ContextoLineaVivo | null): { texto: string; variante: VarianteBadge; vivo?: boolean } {
  const p = vivo?.partido;
  if (l.modo === "partido" && p) {
    if (p.estado === "cancelado") return { texto: "Cancelado", variante: "neutral" };
    if (p.estado === "aplazado") return { texto: "Aplazado", variante: "warn" };
    if (p.stats_completas) return { texto: "Resolviendo", variante: "neutral" };
    if (p.empezado) return p.estado === "finalizado" ? { texto: "Esperando datos", variante: "neutral" } : { texto: "En juego", variante: "info", vivo: true };
  }
  return { texto: "Pendiente", variante: "neutral" };
}

function Resultado({ l, unidad }: { l: LineaSeguida; unidad: number }) {
  const b = beneficioLinea(l, unidad);
  const real = l.valor_real === null ? null : l.mercado === "btts" ? (l.valor_real > 0 ? "Sí" : "No") : formatNumeroCompacto(l.valor_real, 1);
  if (l.estado === "verde" || l.estado === "rojo") {
    const ok = l.estado === "verde";
    return (
      <div className="flex flex-col items-end gap-0.5" data-num>
        <span
          className={cx(
            "inline-flex h-7 items-center gap-1.5 rounded-ctl px-2 text-data-md",
            ok ? "bg-pos-soft text-pos" : "bg-neg-soft text-neg",
          )}
          title={ok ? "Acertada" : "Fallada"}
        >
          {ok ? <IconoCheck width={14} height={14} strokeWidth={2.25} /> : <IconoCerrar width={13} height={13} strokeWidth={2.25} />}
          <span className="sr-only">{ok ? "Verde, valor real" : "Roja, valor real"}</span>
          {real ?? (ok ? "Verde" : "Roja")}
        </span>
        {b ? (
          <span className={cx("text-small", b.u > 0 ? "text-pos" : b.u < 0 ? "text-neg" : "text-t3")}>
            {signo(b.u)}
            {formatU(Math.abs(b.u))}
          </span>
        ) : null}
      </div>
    );
  }
  if (l.estado === "anulada") {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <Badge variante="suplente">Nula</Badge>
        {real ? (
          <span className="text-small text-t3" data-num>
            Real {real}
          </span>
        ) : null}
      </div>
    );
  }
  return null;
}

export function FilaLinea({ l, vivo, cargando, ahora, banca, abierta, onAbrir, onEditar, onEliminar }: PropsFila) {
  const unidad = valorUnidadEur(banca);
  const href = enlaceObjetivo(l);
  const p = vivo?.partido ?? null;
  const fecha = p?.fecha_utc ?? (l.modo === "partido" ? l.contexto?.fecha_utc : null) ?? null;
  const anulada = l.estado === "anulada";
  const pendiente = l.estado === "pendiente";
  const est = pendiente ? estadoPendiente(l, vivo) : null;
  const eur = stakeEurLinea(l, unidad);
  const etiqueta = `${sujetoLinea(l)} · ${mercadoLinea(l)}`;
  const tonoEV =
    l.ev_calculado === null ? "text-t3" : l.ev_calculado >= banca.ev_minimo ? "text-pos" : l.ev_calculado > 0 ? "text-warn" : "text-neg";
  const marcador = p && p.empezado && p.goles_local !== null && p.goles_visitante !== null ? `${p.goles_local}–${p.goles_visitante}` : null;
  const carril =
    l.estado === "verde" ? "bg-pos-fill" : l.estado === "rojo" ? "bg-neg-fill" : est?.vivo ? "bg-info" : "bg-transparent";

  const partidoTxt = p ? (
    <Link href={`/partido/${p.id}`} className="truncate text-t2 hover:text-t1 hover:underline hover:decoration-line-2 hover:underline-offset-4">
      <span className="sm:hidden">
        {abreviaturaEquipo(p.local)} {marcador ?? "–"} {abreviaturaEquipo(p.visitante)}
      </span>
      <span className="hidden sm:inline">
        {p.local.nombre} {marcador ?? "–"} {p.visitante.nombre}
      </span>
    </Link>
  ) : cargando ? (
    <Skeleton forma="linea" className="h-3 w-32" />
  ) : (
    <span className="truncate text-t3">{l.contexto?.subtitulo && l.modo === "partido" ? l.contexto.subtitulo : "Sin partido"}</span>
  );

  return (
    <li className="border-b border-line last:border-b-0">
      <Deslizable abierta={abierta} onAbrir={onAbrir} onEditar={onEditar} onEliminar={onEliminar} etiqueta={etiqueta}>
        <div className="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 py-3 pr-2 pl-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.25fr)_4.5rem_5rem_5.5rem_7rem_2rem] lg:items-center lg:gap-x-4 lg:py-2.5 lg:pr-3 lg:pl-5">
          <span aria-hidden="true" className={cx("absolute inset-y-2 left-0 w-0.5 rounded-r-full", carril)} />
          {/* Sujeto + mercado */}
          <div className={cx("min-w-0", anulada && "line-through decoration-t3/60")}>
            {href ? (
              <Link href={href} className={cx("block truncate font-medium hover:underline hover:decoration-line-2 hover:underline-offset-4", anulada ? "text-t3" : "text-t1")}>
                {sujetoLinea(l)}
              </Link>
            ) : (
              <span className={cx("block truncate font-medium", anulada ? "text-t3" : "text-t1")}>{sujetoLinea(l)}</span>
            )}
            <p className={cx("truncate text-small", anulada ? "text-t3" : "text-t2")}>{mercadoLinea(l)}</p>
          </div>
          {/* Estado (móvil: arriba a la derecha) */}
          <div className="row-span-1 flex items-start justify-end lg:order-last lg:col-start-6 lg:row-start-1 lg:justify-end">
            {est ? (
              <Badge variante={est.variante} punto={est.vivo} pulso={est.vivo}>
                {est.texto}
              </Badge>
            ) : (
              <Resultado l={l} unidad={unidad} />
            )}
          </div>
          {/* Partido y hora + once */}
          <div className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-small lg:col-span-1 lg:col-start-2 lg:row-start-1 lg:flex-col lg:items-start lg:gap-0.5">
            <span className="flex min-w-0 max-w-full items-center gap-1.5">{partidoTxt}</span>
            <span className="flex items-center gap-2">
              {fecha ? (
                <span className="text-t3" data-num>
                  {etiquetaDia(fechaMadrid(fecha), ahora)} · {formatHora(fecha)}
                </span>
              ) : null}
              {pendiente ? <BadgeOnce vivo={vivo} /> : null}
            </span>
          </div>
          {/* Cifras */}
          <dl className="col-span-2 flex items-end gap-x-4 lg:contents" data-num>
            <div className="lg:col-start-3 lg:row-start-1 lg:text-right">
              <dt className="text-label text-t3 lg:sr-only">Cuota</dt>
              <dd className={cx("text-data-md", l.cuota_manual ? "text-t1" : "text-t3")}>{l.cuota_manual ? formatCuota(l.cuota_manual) : "—"}</dd>
            </div>
            <div className="lg:col-start-4 lg:row-start-1 lg:text-right">
              <dt className="text-label text-t3 lg:sr-only">EV</dt>
              <dd className={cx("text-data-md", tonoEV)}>{formatEV(l.ev_calculado)}</dd>
            </div>
            <div className="lg:col-start-5 lg:row-start-1 lg:text-right">
              <dt className="text-label text-t3 lg:sr-only">Stake</dt>
              <dd className={cx("text-data-md", l.stake_u ? "text-t1" : "text-t3")}>
                {l.stake_u ? formatU(l.stake_u) : "—"}
                {eur !== null ? <span className="ml-1.5 text-small font-normal text-t3 lg:ml-0 lg:block">{formatEur(eur)}</span> : null}
              </dd>
            </div>
            <div className="ml-auto lg:col-start-7 lg:row-start-1 lg:ml-0">
              <dt className="sr-only">Acciones</dt>
              <dd>
                <MenuAcciones
                  id={idAccionesLinea(l.client_id)}
                  etiqueta={`Acciones de ${etiqueta}`}
                  acciones={[
                    { clave: "editar", etiqueta: l.cuota_manual ? "Editar cuota y stake" : "Añadir cuota y stake", icono: <IconoEditar />, onClick: onEditar },
                    ...(href ? [{ clave: "ficha", etiqueta: "Abrir ficha", icono: <IconoChevron />, href }] : []),
                    ...(p && l.tipo_objetivo !== "partido" ? [{ clave: "partido", etiqueta: "Abrir partido", icono: <IconoChevron />, href: `/partido/${p.id}` }] : []),
                    { clave: "eliminar", etiqueta: "Eliminar", icono: <IconoPapelera />, onClick: onEliminar, peligro: true },
                  ]}
                />
              </dd>
            </div>
          </dl>
          {l.nota ? <p className="col-span-2 truncate text-small text-t3 lg:col-span-7">{l.nota}</p> : null}
        </div>
      </Deslizable>
    </li>
  );
}

/** Cabecera de columnas (sólo PC). */
export function CabeceraFilas({ radar = false }: { radar?: boolean }) {
  if (radar)
    return (
      <div className="hidden grid-cols-[minmax(0,1.4fr)_7.5rem_minmax(0,1.2fr)_minmax(0,1.3fr)] gap-x-4 border-b border-line bg-s2 px-5 py-2 text-label text-t3 lg:grid" aria-hidden="true">
        <span>Línea</span>
        <span className="text-right">Hit temporada</span>
        <span>Últimos 5</span>
        <span>Próximo partido</span>
      </div>
    );
  return (
    <div
      className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.25fr)_4.5rem_5rem_5.5rem_7rem_2rem] gap-x-4 border-b border-line bg-s2 px-5 py-2 text-label text-t3 lg:grid"
      aria-hidden="true"
    >
      <span>Línea</span>
      <span>Partido</span>
      <span className="text-right">Cuota</span>
      <span className="text-right">EV</span>
      <span className="text-right">Stake</span>
      <span className="text-right">Estado</span>
      <span />
    </div>
  );
}

// ---------- Fila de radar -------------------------------------------------------------------

export function FilaRadar({
  l,
  vivo,
  cargando,
  ahora,
  equipos,
  abierta,
  onAbrir,
  onEditar,
  onEliminar,
}: Omit<PropsFila, "banca"> & { equipos: RespuestaContexto["equipos"] }) {
  const href = enlaceObjetivo(l);
  const p = vivo?.partido ?? null;
  const h = vivo?.hit ?? null;
  const etiqueta = `${sujetoLinea(l)} · ${mercadoLinea(l)}`;
  const tasa = h?.tasa ?? null;
  return (
    <li className="border-b border-line last:border-b-0">
      <Deslizable abierta={abierta} onAbrir={onAbrir} onEditar={onEditar} onEliminar={onEliminar} etiqueta={etiqueta}>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 py-3 pr-2 pl-4 lg:grid-cols-[minmax(0,1.4fr)_7.5rem_minmax(0,1.2fr)_minmax(0,1.3fr)] lg:items-center lg:gap-x-4 lg:py-3 lg:pr-3 lg:pl-5">
          <div className="min-w-0">
            {href ? (
              <Link href={href} className="block truncate font-medium text-t1 hover:underline hover:decoration-line-2 hover:underline-offset-4">
                {sujetoLinea(l)}
              </Link>
            ) : (
              <span className="block truncate font-medium text-t1">{sujetoLinea(l)}</span>
            )}
            <p className="truncate text-small text-t2">{mercadoLinea(l)}</p>
          </div>
          <div className="text-right" data-num>
            {vivo ? (
              <>
                <p className={cx("text-data-lg", tasa === null ? "text-t3" : tasa >= 0.7 ? "text-pos" : "text-t1")}>{formatPct(tasa, 0)}</p>
                <p className="text-small text-t3">
                  {h ? formatRecord(h.aciertos, h.total) : "—"}
                  {vivo.temporada ? ` · ${vivo.temporada.replace("-", "/").slice(2)}` : ""}
                </p>
              </>
            ) : cargando ? (
              <Skeleton className="ml-auto h-6 w-14" />
            ) : (
              <p className="text-data-lg text-t3">—</p>
            )}
          </div>
          <div className="col-span-2 max-w-xs min-w-0 lg:col-span-1">
            {vivo?.ultimos5.length ? (
              <TiraPartidos
                items={vivo.ultimos5}
                equipos={equipos}
                huecos={5}
                binario={l.mercado === "btts"}
                descripcion={`${etiquetaMercado(l.tipo_objetivo, l.mercado)}, ${formatLineaMercado(l.mercado, l.linea, l.lado)}`}
              />
            ) : cargando && !vivo ? (
              <Skeleton className="h-11 w-full" />
            ) : (
              <p className="text-small text-t3">Sin partidos esta temporada.</p>
            )}
          </div>
          <div className="col-span-2 flex min-w-0 items-center gap-2 lg:col-span-1">
            <div className="min-w-0 flex-1 text-small">
              <p className="text-label text-t3 lg:hidden">Próximo partido</p>
              {p ? (
                <>
                  <Link href={`/partido/${p.id}`} className="block truncate text-t1 hover:underline hover:decoration-line-2 hover:underline-offset-4">
                    {p.local.nombre} – {p.visitante.nombre}
                  </Link>
                  <p className="flex flex-wrap items-center gap-2 text-t3" data-num>
                    {etiquetaDia(fechaMadrid(p.fecha_utc), ahora)} · {formatHora(p.fecha_utc)}
                    <BadgeOnce vivo={vivo} />
                  </p>
                </>
              ) : cargando ? (
                <Skeleton forma="linea" className="w-40" />
              ) : (
                <p className="text-t3">Sin próximo partido programado</p>
              )}
            </div>
            <MenuAcciones
              id={idAccionesLinea(l.client_id)}
              etiqueta={`Acciones de ${etiqueta}`}
              acciones={[
                ...(href ? [{ clave: "ficha", etiqueta: "Abrir ficha", icono: <IconoChevron />, href }] : []),
                ...(p ? [{ clave: "partido", etiqueta: "Abrir próximo partido", icono: <IconoChevron />, href: `/partido/${p.id}` }] : []),
                { clave: "editar", etiqueta: "Editar nota", icono: <IconoEditar />, onClick: onEditar },
                { clave: "eliminar", etiqueta: "Quitar del radar", icono: <IconoPapelera />, onClick: onEliminar, peligro: true },
              ]}
            />
          </div>
          {l.nota ? <p className="col-span-2 truncate text-small text-t3 lg:col-span-4">{l.nota}</p> : null}
        </div>
      </Deslizable>
    </li>
  );
}
