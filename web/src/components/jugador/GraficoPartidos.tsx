"use client";

/**
 * Gráfico principal de las fichas (DISENO §3.3), SVG propio:
 *  - Una barra por partido (más antiguo → izquierda), ancho máx. 28 px y hueco ≥ 6 px, con el
 *    valor encima (`data-sm`). Acierto = esmeralda, fallo = coral al 85 %, push/sin dato = gris.
 *  - Titular = barra sólida; suplente = misma tinta rayada a 45° + borde 1 px y «S» bajo el eje.
 *  - Línea de umbral discontinua (t1, 4/4) con pastilla a la izquierda. En PC la pastilla (o la
 *    propia línea) se arrastra y encaja en múltiplos de 0,5; las barras se recolorean en 180 ms.
 *  - Curva de minutos azul acero (1,5 px, puntos de 3 px) en el eje derecho 0' · 45' · 90'.
 *  - Eje X: escudo del rival (14 px) + L/V. Tooltip al pasar/tocar (también con ←/→ con foco).
 * Con muchos partidos en poco ancho (U15, temporada en móvil) el lienzo se desplaza en
 * horizontal dentro del gráfico (nunca la página) y arranca mostrando lo más reciente.
 * La alternativa accesible (tabla + resumen) la pinta la ficha con <TablaPartidosGrafico>.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { cx, Escudo } from "@/components/ui/basicos";
import { escalaY, type PuntoGrafico } from "@/lib/ficha";
import { formatFechaCorta, formatLinea, formatNumero, formatNumeroCompacto } from "@/lib/format";
import type { Lado } from "@/lib/types";

export interface EquipoNombreGrafico {
  id?: number;
  nombre: string;
  nombre_corto: string | null;
  escudo_url?: string | null;
}

type Tono = "pos" | "neg" | "neutro";

const TINTA: Record<Tono, string> = {
  pos: "var(--c-pos-fill)",
  neg: "var(--c-neg-fill)",
  neutro: "var(--c-t3)",
};
const OPACIDAD: Record<Tono, number> = { pos: 1, neg: 0.85, neutro: 0.45 };

function tonoDe(a: boolean | null): Tono {
  return a === true ? "pos" : a === false ? "neg" : "neutro";
}

/** Barra con las esquinas superiores redondeadas (3 px). */
function rutaBarra(x: number, y: number, w: number, h: number): string {
  const r = Math.min(3, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

const TRANSICION = "fill 180ms var(--curva), stroke 180ms var(--curva), fill-opacity 180ms var(--curva)";
/** Dominio del eje de minutos: 90' queda al 80 % del alto. */
const MIN_TECHO = 112.5;

function useTamano<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [tam, setTam] = useState<{ w: number; h: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const medir = () => {
      const r = el.getBoundingClientRect();
      setTam((t) => (t && Math.abs(t.w - r.width) < 0.5 && Math.abs(t.h - r.height) < 0.5 ? t : { w: r.width, h: r.height }));
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, tam] as const;
}

export interface PropsGrafico {
  puntos: readonly PuntoGrafico[];
  equipos: Record<number, EquipoNombreGrafico | undefined>;
  linea: number;
  etiquetaMercado: string;
  /** Alto fijo en px (por defecto 248 móvil / 300 PC). */
  alto?: number;
  /** Curva de minutos y distinción titular/suplente (false en gráficos de equipo). */
  minutos?: boolean;
  lado?: Lado;
  /** Si se da, la línea se arrastra en PC (encaja en múltiplos de 0,5). */
  onCambioLinea?: (v: number) => void;
  lineaMin?: number;
  lineaMax?: number;
  /** Mercados sí/no (BTTS): valores 0/1, sin pastilla ni arrastre. */
  binario?: boolean;
  /** Texto del estado vacío (por defecto, sugiere ampliar la ventana o quitar «Solo titular»). */
  vacio?: { titulo: string; texto: string };
  className?: string;
}

export function GraficoPartidos({
  puntos,
  equipos,
  linea,
  etiquetaMercado,
  alto,
  minutos = true,
  lado = "mas",
  onCambioLinea,
  lineaMin = 0.5,
  lineaMax = 40.5,
  binario = false,
  vacio,
  className,
}: PropsGrafico) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [caja, tam] = useTamano<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement>(null);
  const [activo, setActivo] = useState<number | null>(null);
  const [scrollX, setScrollX] = useState(0);
  const [arrastre, setArrastre] = useState<{ techo: number } | null>(null);
  const tipoPuntero = useRef<string>("mouse");

  const n = puntos.length;
  const maxValor = Math.max(0, ...puntos.map((d) => d.valor ?? 0));
  const escala = useMemo(
    () => (binario ? { techo: 1.15, ticks: [0, 1] } : escalaY(Math.max(maxValor, Math.ceil(linea) + 1, 2))),
    [maxValor, linea, binario],
  );
  const techo = arrastre?.techo ?? escala.techo;
  const ticksEscala = arrastre ? escalaY(techo).ticks : escala.ticks;

  const lineaTxt = formatNumero(linea, 1);
  const anchoPastilla = binario ? 0 : Math.round(lineaTxt.length * 6.6 + 12);
  const izq = binario ? 24 : Math.max(30, anchoPastilla + 4);
  const der = minutos ? 30 : 8;
  const arriba = 18;
  const ejeX = minutos ? 50 : 38;

  const W = tam?.w ?? 0;
  const H = tam?.h ?? 0;
  const disponible = Math.max(0, W - izq - der);
  const slotMin = 20;
  const anchoInterior = n ? Math.max(disponible, n * slotMin) : disponible;
  const desborda = anchoInterior > disponible + 0.5;
  const slot = n ? anchoInterior / n : 0;
  const anchoBarra = Math.max(4, Math.min(28, slot - 6));
  const altoPlot = Math.max(0, H - arriba - ejeX);
  const base = arriba + altoPlot;
  const y = useCallback((v: number) => base - (Math.min(v, techo) / techo) * altoPlot, [base, techo, altoPlot]);
  const yMin = (m: number) => base - (Math.min(m, MIN_TECHO) / MIN_TECHO) * altoPlot;
  const yLinea = y(linea);
  const ticks = ticksEscala.filter((t) => binario || Math.abs(y(t) - yLinea) >= 11);
  const mostrarValores = slot >= 15;

  // Arranca mostrando lo más reciente (derecha) cuando el lienzo desborda.
  useEffect(() => {
    const s = scroller.current;
    if (!s || !desborda) return;
    s.scrollLeft = s.scrollWidth;
    setScrollX(s.scrollLeft);
  }, [desborda, n, anchoInterior, W]);

  // Toque fuera ⇒ cierra el tooltip.
  useEffect(() => {
    if (activo === null) return;
    const fuera = (e: globalThis.PointerEvent) => {
      if (caja.current && !caja.current.contains(e.target as Node)) setActivo(null);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [activo, caja]);

  const arrastrable = !!onCambioLinea && !binario;
  const valorDesdeY = (clientY: number, techoFijo: number) => {
    const rect = caja.current?.getBoundingClientRect();
    if (!rect) return linea;
    const py = clientY - rect.top;
    const v = ((base - py) / altoPlot) * techoFijo;
    const snap = Math.round(v * 2) / 2;
    return Math.min(lineaMax, Math.min(techoFijo - 0.5, Math.max(lineaMin, snap)));
  };
  function empezarArrastre(e: PointerEvent<SVGElement>) {
    if (!arrastrable || e.button !== 0 || e.pointerType === "touch") return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    // Escala congelada durante el arrastre: la línea sigue al cursor sin saltos.
    setArrastre({ techo: escala.techo });
    setActivo(null);
  }
  function moverArrastre(e: PointerEvent<SVGElement>) {
    if (!arrastre || !onCambioLinea) return;
    const v = valorDesdeY(e.clientY, arrastre.techo);
    if (Math.abs(v - linea) > 1e-9) onCambioLinea(v);
  }
  function terminarArrastre() {
    setArrastre(null);
  }

  function teclado(e: KeyboardEvent<HTMLDivElement>) {
    if (!n) return;
    let i: number | null = null;
    if (e.key === "ArrowRight") i = activo === null ? n - 1 : Math.min(n - 1, activo + 1);
    else if (e.key === "ArrowLeft") i = activo === null ? n - 1 : Math.max(0, activo - 1);
    else if (e.key === "Home") i = 0;
    else if (e.key === "End") i = n - 1;
    else if (e.key === "Escape") {
      setActivo(null);
      return;
    }
    if (i === null) return;
    e.preventDefault();
    setActivo(i);
    const s = scroller.current;
    if (s && desborda) {
      const cx0 = i * slot;
      if (cx0 < s.scrollLeft) s.scrollLeft = cx0 - slot;
      else if (cx0 + slot > s.scrollLeft + s.clientWidth) s.scrollLeft = cx0 + 2 * slot - s.clientWidth;
    }
  }

  const altoClase = alto ? undefined : minutos ? "h-[248px] lg:h-[300px]" : "h-[232px] lg:h-[280px]";

  if (!n) {
    return (
      <div
        className={cx("flex flex-col items-center justify-center gap-1 rounded-panel border border-dashed border-line-2 px-6 text-center", altoClase, className)}
        style={alto ? { height: alto } : undefined}
      >
        <p className="text-body font-medium text-t1">{vacio?.titulo ?? "Sin partidos con estos filtros"}</p>
        <p className="text-small text-t3">{vacio?.texto ?? "Prueba con una ventana más amplia o quita «Solo titular»."}</p>
      </div>
    );
  }

  const d = activo !== null ? puntos[activo] : null;
  const rivalActivo = d ? equipos[d.rival_id] : undefined;
  const tooltipX = activo !== null ? izq + (activo + 0.5) * slot - scrollX : 0;
  const anchoTooltip = 212;
  const tooltipLeft = Math.min(Math.max(4, tooltipX - anchoTooltip / 2), Math.max(4, W - anchoTooltip - 4));
  const resumenActivo = d
    ? `${formatFechaCorta(d.fecha_utc)}, ${d.es_local ? "en casa" : "fuera"} contra ${rivalActivo?.nombre ?? "rival"}: ${
        d.valor === null ? "sin dato" : `${formatNumeroCompacto(d.valor, 1)} ${etiquetaMercado.toLowerCase()}`
      }${minutos ? `, ${d.minutos} minutos, ${d.es_titular ? "titular" : "suplente"}` : ""}.`
    : "";

  return (
    <div
      ref={caja}
      className={cx("relative w-full select-none", altoClase, className)}
      style={alto ? { height: alto } : undefined}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse" && !arrastre) setActivo(null);
      }}
    >
      {tam ? (
        <>
          {/* Eje izquierdo + pastilla de la línea (fijos aunque el lienzo se desplace) */}
          <svg width={izq} height={H} className="absolute top-0 left-0 overflow-visible" aria-hidden="true">
            {ticks.map((t) => (
              <text key={t} x={izq - 8} y={y(t)} dy={3.5} textAnchor="end" className="fill-t3 text-data-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                {binario ? (t === 1 ? "Sí" : "No") : formatNumeroCompacto(t, 1)}
              </text>
            ))}
            {binario ? null : (
              <g
                onPointerDown={empezarArrastre}
                onPointerMove={moverArrastre}
                onPointerUp={terminarArrastre}
                onPointerCancel={terminarArrastre}
                className={arrastrable ? "cursor-ns-resize" : undefined}
              >
                {arrastrable ? <title>Arrastra para mover la línea</title> : null}
                <rect x={0} y={yLinea - 12} width={izq} height={24} fill="transparent" />
                <rect
                  x={izq - anchoPastilla - 2}
                  y={yLinea - 9}
                  width={anchoPastilla}
                  height={18}
                  rx={9}
                  style={{ fill: "var(--c-t1)" }}
                />
                {arrastre ? (
                  <rect
                    x={izq - anchoPastilla - 4}
                    y={yLinea - 11}
                    width={anchoPastilla + 4}
                    height={22}
                    rx={11}
                    fill="none"
                    style={{ stroke: "var(--c-pos)" }}
                    strokeWidth={1.5}
                  />
                ) : null}
                <text
                  x={izq - 2 - anchoPastilla / 2}
                  y={yLinea}
                  dy={3.8}
                  textAnchor="middle"
                  style={{ fill: "var(--c-bg)", fontVariantNumeric: "tabular-nums", fontSize: 11, fontWeight: 650 }}
                >
                  {lineaTxt}
                </text>
              </g>
            )}
          </svg>

          {/* Eje derecho de minutos */}
          {minutos ? (
            <svg width={der} height={H} className="absolute top-0 right-0" aria-hidden="true">
              {[0, 45, 90].map((m) => (
                <text key={m} x={6} y={yMin(m)} dy={3.5} className="text-data-sm" style={{ fill: "var(--c-info)", fontVariantNumeric: "tabular-nums", opacity: 0.85 }}>
                  {m}&apos;
                </text>
              ))}
            </svg>
          ) : null}

          {/* Lienzo (desplazable si no cabe) */}
          <div
            ref={scroller}
            tabIndex={0}
            role="group"
            aria-roledescription="gráfico"
            aria-label={`${etiquetaMercado} por partido, ${n} partidos. Usa las flechas para recorrerlos.`}
            onKeyDown={teclado}
            onScroll={(e) => setScrollX(e.currentTarget.scrollLeft)}
            className={cx(
              "absolute top-0 bottom-0 rounded-ctl focus-visible:outline-offset-2",
              desborda ? "overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "overflow-hidden",
              desborda && scrollX > 2 && "[mask-image:linear-gradient(to_right,transparent_0,#000_20px)]",
            )}
            style={{ left: izq, right: der }}
          >
            <div className="relative" style={{ width: anchoInterior, height: H }}>
              <svg width={anchoInterior} height={H} className="absolute inset-0 overflow-visible" aria-hidden="true">
                <defs>
                  {(Object.keys(TINTA) as Tono[]).map((t) => (
                    <pattern key={t} id={`${uid}-r-${t}`} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                      <rect width={5} height={5} style={{ fill: TINTA[t], fillOpacity: 0.16, transition: TRANSICION }} />
                      <rect width={2} height={5} style={{ fill: TINTA[t], fillOpacity: 0.8, transition: TRANSICION }} />
                    </pattern>
                  ))}
                </defs>
                {/* Rejilla */}
                {ticksEscala.map((t) => (
                  <line key={t} x1={0} x2={anchoInterior} y1={y(t)} y2={y(t)} style={{ stroke: t === 0 ? "var(--c-line-2)" : "var(--c-line)" }} strokeWidth={1} />
                ))}
                {/* Columna activa */}
                {activo !== null ? (
                  <rect x={activo * slot + 1} y={arriba - 14} width={slot - 2} height={altoPlot + 14} rx={4} style={{ fill: "var(--c-t1)", fillOpacity: 0.05 }} />
                ) : null}
                {/* Barras */}
                {puntos.map((p, i) => {
                  const tono = tonoDe(p.acierto);
                  const x = i * slot + (slot - anchoBarra) / 2;
                  if (p.valor === null) {
                    return (
                      <text key={p.partido_id} x={x + anchoBarra / 2} y={base - 4} textAnchor="middle" className="fill-t3 text-data-sm">
                        –
                      </text>
                    );
                  }
                  const top = y(p.valor);
                  const h = Math.max(2, base - top);
                  const yb = base - h;
                  const suplente = minutos && !p.es_titular;
                  return (
                    <g key={p.partido_id}>
                      <path
                        d={rutaBarra(suplente ? x + 0.5 : x, suplente ? yb + 0.5 : yb, suplente ? anchoBarra - 1 : anchoBarra, suplente ? h - 0.5 : h)}
                        style={
                          suplente
                            ? { fill: `url(#${uid}-r-${tono})`, stroke: TINTA[tono], strokeOpacity: OPACIDAD[tono], strokeWidth: 1, transition: TRANSICION }
                            : { fill: TINTA[tono], fillOpacity: OPACIDAD[tono], transition: TRANSICION }
                        }
                      />
                      {mostrarValores ? (
                        <text
                          x={x + anchoBarra / 2}
                          y={yb - 5}
                          textAnchor="middle"
                          className={cx("text-data-sm", p.acierto === true ? "fill-t1" : "fill-t2")}
                          style={{ fontVariantNumeric: "tabular-nums", fontWeight: activo === i ? 650 : undefined }}
                        >
                          {binario ? (p.valor >= 1 ? "Sí" : "No") : formatNumeroCompacto(p.valor, 1)}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
                {/* Curva de minutos */}
                {minutos ? (
                  <g style={{ pointerEvents: "none" }}>
                    <polyline
                      points={puntos.map((p, i) => `${(i + 0.5) * slot},${yMin(p.minutos)}`).join(" ")}
                      fill="none"
                      style={{ stroke: "var(--c-info)" }}
                      strokeWidth={1.5}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                    />
                    {puntos.map((p, i) => (
                      <circle
                        key={p.partido_id}
                        cx={(i + 0.5) * slot}
                        cy={yMin(p.minutos)}
                        r={activo === i ? 3 : 1.5}
                        style={{ fill: "var(--c-info)", stroke: "var(--c-s1)", strokeWidth: activo === i ? 1.5 : 0 }}
                      />
                    ))}
                  </g>
                ) : null}
                {/* Línea de umbral */}
                <line
                  x1={0}
                  x2={anchoInterior}
                  y1={yLinea}
                  y2={yLinea}
                  style={{ stroke: "var(--c-t1)", pointerEvents: "none" }}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  opacity={binario ? 0.5 : 0.9}
                />
                {/* Zonas de interacción por partido */}
                {puntos.map((p, i) => (
                  <rect
                    key={p.partido_id}
                    x={i * slot}
                    y={0}
                    width={slot}
                    height={H}
                    fill="transparent"
                    onPointerEnter={(e) => {
                      if (e.pointerType === "mouse" && !arrastre) setActivo(i);
                    }}
                    onPointerDown={(e) => {
                      tipoPuntero.current = e.pointerType;
                    }}
                    onClick={() => setActivo((a) => (tipoPuntero.current === "mouse" ? i : a === i ? null : i))}
                  />
                ))}
                {/* Arrastre de la línea en toda su anchura (PC) */}
                {arrastrable ? (
                  <rect
                    x={0}
                    y={yLinea - 5}
                    width={anchoInterior}
                    height={10}
                    fill="transparent"
                    className="cursor-ns-resize"
                    onPointerDown={empezarArrastre}
                    onPointerMove={moverArrastre}
                    onPointerUp={terminarArrastre}
                    onPointerCancel={terminarArrastre}
                  />
                ) : null}
              </svg>
              {/* Eje X: escudo del rival + L/V (+ «S» si fue suplente) */}
              <div className="absolute inset-x-0 bottom-0" style={{ height: ejeX }} aria-hidden="true">
                {puntos.map((p, i) => {
                  const r = equipos[p.rival_id];
                  return (
                    <div
                      key={p.partido_id}
                      className="absolute top-0 flex flex-col items-center gap-[3px] pt-1.5"
                      style={{ left: i * slot, width: slot }}
                      title={r?.nombre}
                    >
                      <span className={cx("transition-opacity duration-120", activo !== null && activo !== i && "opacity-60")}>
                        <Escudo nombre={r?.nombre ?? "?"} id={r?.id ?? p.rival_id} url={r?.escudo_url} size={14} />
                      </span>
                      <span className={cx("text-data-sm leading-none", activo === i ? "text-t1" : "text-t3")}>{p.es_local ? "L" : "V"}</span>
                      {minutos && !p.es_titular ? (
                        <span className="rounded-[3px] bg-s3 px-[3px] text-[9px] leading-[11px] font-semibold text-t2 ring-1 ring-line-2 ring-inset">S</span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Tooltip */}
          {d ? (
            <div
              className="pointer-events-none absolute top-0 z-10 rounded-panel px-3 py-2.5 capa-flotante animate-fundido"
              style={{ left: tooltipLeft, width: anchoTooltip }}
            >
              <p className="text-label text-t3">
                {formatFechaCorta(d.fecha_utc)} · {d.es_local ? "Local" : "Visitante"}
              </p>
              <p className="mt-1 flex min-w-0 items-center gap-1.5 text-small font-medium text-t1">
                <Escudo nombre={rivalActivo?.nombre ?? "?"} id={rivalActivo?.id ?? d.rival_id} url={rivalActivo?.escudo_url} size={16} />
                <span className="truncate">
                  {d.es_local ? "vs" : "en"} {rivalActivo?.nombre ?? "—"}
                </span>
              </p>
              <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 border-t border-line pt-2 text-small">
                <dt className="truncate text-t2">{etiquetaMercado}</dt>
                <dd data-num className="text-right font-semibold text-t1">
                  {d.valor === null ? "sin dato" : binario ? (d.valor >= 1 ? "Sí" : "No") : formatNumeroCompacto(d.valor, 1)}
                </dd>
                {!binario ? (
                  <>
                    <dt className="text-t2">{formatLinea(linea, lado)}</dt>
                    <dd
                      className={cx("text-right font-medium", d.acierto === true ? "text-pos" : d.acierto === false ? "text-neg" : "text-t3")}
                    >
                      {d.acierto === true ? "✓ Sí" : d.acierto === false ? "✕ No" : d.valor === null ? "—" : "Push"}
                    </dd>
                  </>
                ) : null}
                {minutos ? (
                  <>
                    <dt className="text-t2">Minutos</dt>
                    <dd data-num className="text-right text-t1">
                      {d.minutos}&apos; <span className="text-t3">· {d.es_titular ? "Titular" : "Suplente"}</span>
                    </dd>
                  </>
                ) : null}
              </dl>
            </div>
          ) : null}
          <p className="sr-only" aria-live="polite">
            {resumenActivo}
          </p>
        </>
      ) : null}
    </div>
  );
}

/** Leyenda del gráfico (la identidad nunca depende sólo del color). */
export function LeyendaGrafico({ minutos = true, lado = "mas", className }: { minutos?: boolean; lado?: Lado; className?: string } = {}) {
  return (
    <ul className={cx("flex flex-wrap items-center gap-x-4 gap-y-1.5 text-small text-t3", className)} aria-label="Leyenda del gráfico">
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2 rounded-[2px] bg-pos-fill" aria-hidden="true" />
        {lado === "mas" ? "Supera" : "Queda por debajo"}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-2.5 w-2 rounded-[2px] bg-neg-fill opacity-85" aria-hidden="true" />
        No
      </li>
      {minutos ? (
        <>
          <li className="flex items-center gap-1.5">
            <span className="bg-rayado-neutro inline-block h-2.5 w-2 rounded-[2px] ring-1 ring-t3 ring-inset" aria-hidden="true" />
            Suplente (S)
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="16" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="16" y2="4" style={{ stroke: "var(--c-info)" }} strokeWidth="1.5" />
              <circle cx="8" cy="4" r="1.75" style={{ fill: "var(--c-info)" }} />
            </svg>
            Minutos
          </li>
        </>
      ) : null}
      <li className="flex items-center gap-1.5">
        <svg width="16" height="8" aria-hidden="true">
          <line x1="0" y1="4" x2="16" y2="4" style={{ stroke: "var(--c-t1)" }} strokeWidth="1" strokeDasharray="4 4" />
        </svg>
        Línea
      </li>
    </ul>
  );
}
