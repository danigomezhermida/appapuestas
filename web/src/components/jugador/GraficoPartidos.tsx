"use client";

/**
 * Gráfico principal de la ficha: una barra por partido (verde = supera la línea, rojo = no,
 * gris = sin dato/push), línea horizontal móvil y minutos como curva en un eje secundario
 * (requisito de producto: PLAN §6.3). Suplentes con relleno rayado + borde discontinuo.
 * Incluye resumen en texto y tabla de datos para lectores de pantalla.
 */
import { useId } from "react";
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  Rectangle,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";
import { escalaY, type PuntoGrafico } from "@/lib/ficha";
import { abreviaturaEquipo, formatFechaCorta, formatNumeroCompacto } from "@/lib/format";

/** Colores (mismos tokens que globals.css; SVG necesita valores literales). */
const C = {
  verde: "#4ade80",
  rojo: "#fb7185",
  neutro: "#808998",
  minutos: "#9fb3cf",
  grid: "#1e2430",
  eje: "#303948",
  texto2: "#a6afbc",
  texto3: "#808998",
  superficie: "#11151b",
  texto: "#e8ebf0",
};

type Tono = "verde" | "rojo" | "neutro";

interface Dato extends PuntoGrafico {
  clave: string;
  /** Valor dibujado (null ⇒ sin barra). */
  v: number | null;
  tono: Tono;
  rival: string;
  rivalCorto: string;
}

function tonoDe(a: boolean | null): Tono {
  return a === true ? "verde" : a === false ? "rojo" : "neutro";
}

export interface EquipoNombreGrafico {
  nombre: string;
  nombre_corto: string | null;
}

export function GraficoPartidos({
  puntos,
  equipos,
  linea,
  etiquetaMercado,
  alto = 280,
  minutos = true,
}: {
  puntos: readonly PuntoGrafico[];
  equipos: Record<number, EquipoNombreGrafico | undefined>;
  linea: number;
  etiquetaMercado: string;
  alto?: number;
  /** Curva de minutos y distinción titular/suplente (false en gráficos de equipo). */
  minutos?: boolean;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const datos: Dato[] = puntos.map((p) => ({
    ...p,
    clave: String(p.partido_id),
    v: p.valor,
    tono: tonoDe(p.acierto),
    rival: equipos[p.rival_id]?.nombre ?? "—",
    rivalCorto: abreviaturaEquipo(equipos[p.rival_id]),
  }));
  const porClave = new Map(datos.map((d) => [d.clave, d]));
  const maxValor = Math.max(0, ...datos.map((d) => d.v ?? 0));
  const { techo, ticks: ticksEscala } = escalaY(Math.max(maxValor, Math.ceil(linea) + 1, 2));
  // Oculta las marcas del eje que quedarían tapadas por la píldora de la línea.
  const pxPorUnidad = (alto - 12 - 4 - 32) / techo;
  const ticks = ticksEscala.filter((t) => Math.abs(t - linea) * pxPorUnidad >= 12);
  const lineaTxt = formatNumeroCompacto(linea, 1);
  const colorTono: Record<Tono, string> = {
    verde: C.verde,
    rojo: C.rojo,
    neutro: C.neutro,
  };

  function dibujarBarra(props: BarShapeProps) {
    const d = props.payload as Dato;
    const color = colorTono[d.tono];
    const ancho = props.width;
    // Valor 0: marca mínima de 2px sobre la base para que el partido sea visible.
    const h = Math.max(props.height, 2);
    const y = props.height < 2 ? props.y + props.height - 2 : props.y;
    if (d.es_titular) {
      return <Rectangle x={props.x} y={y} width={ancho} height={h} radius={[4, 4, 0, 0]} fill={color} />;
    }
    return (
      <Rectangle
        x={props.x + 0.75}
        y={y + 0.75}
        width={Math.max(0, ancho - 1.5)}
        height={Math.max(1, h - 0.75)}
        radius={[4, 4, 0, 0]}
        fill={`url(#${uid}-rayas-${d.tono})`}
        stroke={color}
        strokeWidth={1.5}
        strokeDasharray="3 2"
      />
    );
  }

  function dibujarTick(props: { x?: number | string; y?: number | string; payload?: { value: string } }) {
    const d = props.payload ? porClave.get(props.payload.value) : undefined;
    if (!d) return <g />;
    return (
      <g transform={`translate(${props.x},${props.y})`}>
        <text dy={12} textAnchor="middle" fill={C.texto2} fontSize={10} fontWeight={500}>
          {d.rivalCorto}
        </text>
        <text dy={24} textAnchor="middle" fill={C.texto3} fontSize={9}>
          {d.es_local ? "L" : "V"}
        </text>
      </g>
    );
  }

  if (!datos.length) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-borde text-sm text-texto-3"
        style={{ height: alto }}
      >
        Sin partidos con estos filtros.
      </div>
    );
  }

  return (
    <div style={{ height: alto }} className="w-full select-none">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={datos} margin={{ top: 12, right: 0, bottom: 4, left: 0 }} barCategoryGap="22%">
          <defs>
            {(Object.keys(colorTono) as Tono[]).map((t) => (
              <pattern key={t} id={`${uid}-rayas-${t}`} width={6} height={6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={6} height={6} fill={colorTono[t]} fillOpacity={0.14} />
                <line x1={0} y1={0} x2={0} y2={6} stroke={colorTono[t]} strokeWidth={2.4} strokeOpacity={0.75} />
              </pattern>
            ))}
          </defs>
          <CartesianGrid vertical={false} stroke={C.grid} />
          <XAxis
            dataKey="clave"
            tick={dibujarTick}
            tickLine={false}
            axisLine={{ stroke: C.eje }}
            interval="preserveStartEnd"
            minTickGap={2}
            height={32}
          />
          <YAxis
            yAxisId="v"
            allowDecimals={false}
            domain={[0, techo]}
            ticks={ticks}
            tick={{ fill: C.texto3, fontSize: 11 }}
            tickLine={false}
            axisLine={false}
            width={40}
          />
          {minutos ? (
            <YAxis
              yAxisId="min"
              orientation="right"
              domain={[0, 120]}
              ticks={[0, 45, 90]}
              tickFormatter={(v: number) => `${v}'`}
              tick={{ fill: C.texto3, fontSize: 10 }}
              tickLine={false}
              axisLine={false}
              width={30}
            />
          ) : null}
          <Tooltip
            cursor={{ fill: "#ffffff", fillOpacity: 0.04 }}
            isAnimationActive={false}
            content={({ active, payload }) => {
              const d = active && payload?.length ? (payload[0].payload as Dato) : null;
              if (!d) return null;
              return (
                <div className="rounded-lg border border-borde-fuerte bg-superficie-2/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
                  <p className="font-semibold text-texto">
                    {d.es_local ? "vs" : "en"} {d.rival}{" "}
                    <span className="font-normal text-texto-3">({d.es_local ? "Local" : "Visitante"})</span>
                  </p>
                  <p className="mt-0.5 text-texto-3 first-letter:uppercase">
                    {formatFechaCorta(d.fecha_utc)}
                    {minutos ? (
                      <>
                        {" "}
                        · {d.es_titular ? "Titular" : "Suplente"} · <span className="num">{d.minutos}&apos;</span>
                      </>
                    ) : null}
                  </p>
                  <p className="mt-1 text-texto-2">
                    {etiquetaMercado}:{" "}
                    <span className="num font-semibold text-texto">{d.valor === null ? "sin dato" : formatNumeroCompacto(d.valor, 1)}</span>{" "}
                    {d.acierto === true ? (
                      <span className="text-verde">✓ supera {lineaTxt}</span>
                    ) : d.acierto === false ? (
                      <span className="text-rojo">✗ no supera {lineaTxt}</span>
                    ) : d.valor !== null ? (
                      <span className="text-texto-3">push (= {lineaTxt})</span>
                    ) : null}
                  </p>
                </div>
              );
            }}
          />
          <Bar yAxisId="v" dataKey="v" maxBarSize={24} isAnimationActive={false} shape={dibujarBarra} />
          <ReferenceLine
            yAxisId="v"
            y={linea}
            stroke={C.texto2}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            ifOverflow="extendDomain"
            label={(props: { viewBox?: unknown }) => etiquetaLinea(props.viewBox, lineaTxt)}
          />
          {minutos ? (
            <Line
              yAxisId="min"
              dataKey="minutos"
              type="monotone"
              stroke={C.minutos}
              strokeWidth={2}
              strokeOpacity={0.8}
              dot={{
                r: 3,
                fill: C.minutos,
                stroke: C.superficie,
                strokeWidth: 2,
              }}
              activeDot={{
                r: 5,
                fill: C.minutos,
                stroke: C.superficie,
                strokeWidth: 2,
              }}
              isAnimationActive={false}
            />
          ) : null}
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * Etiqueta de la línea: «píldora» en el canal del eje Y, a la altura de la línea,
 * para no tapar ninguna barra. La leyenda y el resumen textual explican qué es.
 */
function etiquetaLinea(viewBox: unknown, texto: string) {
  const vb = viewBox as { x?: number; y?: number } | undefined;
  if (!vb || typeof vb.x !== "number" || typeof vb.y !== "number") return <g />;
  const ancho = texto.length * 6.2 + 10;
  const x = vb.x - ancho - 3;
  return (
    <g aria-hidden="true">
      <rect x={x} y={vb.y - 9} width={ancho} height={18} rx={4} fill={C.texto} />
      <text x={x + ancho / 2} y={vb.y} dy={3.5} textAnchor="middle" fontSize={11} fontWeight={600} fill={C.superficie}>
        {texto}
      </text>
    </g>
  );
}

/** Leyenda HTML del gráfico (la identidad nunca depende sólo del color). */
export function LeyendaGrafico({ minutos = true, lado = "mas" }: { minutos?: boolean; lado?: "mas" | "menos" } = {}) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-texto-2" aria-label="Leyenda del gráfico">
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-2.5 rounded-t-[3px] bg-verde" aria-hidden="true" />{" "}
        {lado === "mas" ? "Supera la línea" : "Queda por debajo"}
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-2.5 rounded-t-[3px] bg-rojo" aria-hidden="true" />{" "}
        {lado === "mas" ? "No la supera" : "No queda por debajo"}
      </li>
      {minutos ? (
        <>
          <li className="flex items-center gap-1.5">
            <span
              className="bg-rayado-neutro inline-block h-3 w-2.5 rounded-t-[3px] border border-dashed border-texto-3"
              aria-hidden="true"
            />{" "}
            Suplente
          </li>
          <li className="flex items-center gap-1.5">
            <svg width="18" height="10" aria-hidden="true">
              <line x1="0" y1="5" x2="18" y2="5" stroke={C.minutos} strokeWidth="2" />
              <circle cx="9" cy="5" r="3" fill={C.minutos} />
            </svg>
            Minutos (eje dcho.)
          </li>
        </>
      ) : null}
      <li className="flex items-center gap-1.5">
        <svg width="18" height="10" aria-hidden="true">
          <line x1="0" y1="5" x2="18" y2="5" stroke={C.texto2} strokeWidth="1.5" strokeDasharray="4 3" />
        </svg>
        Línea
      </li>
    </ul>
  );
}
