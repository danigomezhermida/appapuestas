"use client";

/**
 * Tendencia de xG (a favor, línea continua) frente a xGA (en contra, discontinua) en los
 * últimos 10 partidos de un equipo. Un gráfico por equipo (small multiples con la misma escala
 * Y), un solo eje, tooltip por partido, leyenda HTML y resumen en texto.
 */
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EquipoMini } from "@/lib/data/ficha";
import { abreviaturaEquipo, formatFechaCorta, formatNumero } from "@/lib/format";
import { mediaXG, type PuntoXG } from "@/lib/partido";
import { Escudo } from "@/components/ui/basicos";

const C = {
  xg: "#00a888",
  xga: "#9887ef",
  grid: "#1e2430",
  eje: "#303948",
  texto2: "#a6afbc",
  texto3: "#808998",
  superficie: "#11151b",
};

interface Dato extends PuntoXG {
  clave: string;
  rival: string;
  rivalCorto: string;
}

export function LeyendaXG() {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-texto-2" aria-label="Leyenda">
      <li className="flex items-center gap-1.5">
        <svg width="18" height="10" aria-hidden="true">
          <line x1="0" y1="5" x2="18" y2="5" stroke={C.xg} strokeWidth="2" />
          <circle cx="9" cy="5" r="3" fill={C.xg} />
        </svg>
        xG a favor
      </li>
      <li className="flex items-center gap-1.5">
        <svg width="18" height="10" aria-hidden="true">
          <line x1="0" y1="5" x2="18" y2="5" stroke={C.xga} strokeWidth="2" strokeDasharray="4 3" />
          <rect x="6" y="2" width="6" height="6" fill={C.xga} />
        </svg>
        xGA en contra
      </li>
    </ul>
  );
}

export function TendenciaXG({
  equipo,
  puntos,
  equipos,
  techo,
  alto = 180,
}: {
  equipo: EquipoMini;
  puntos: readonly PuntoXG[];
  equipos: Record<number, EquipoMini | undefined>;
  /** Máximo común del eje Y (misma escala en ambos equipos). */
  techo: number;
  alto?: number;
}) {
  const datos: Dato[] = puntos.map((p) => ({
    ...p,
    clave: String(p.partido_id),
    rival: equipos[p.rival_id]?.nombre ?? "—",
    rivalCorto: abreviaturaEquipo(equipos[p.rival_id]),
  }));
  const porClave = new Map(datos.map((d) => [d.clave, d]));
  const medias = mediaXG(puntos);
  const encima = puntos.filter((p) => p.xg !== null && p.xga !== null && p.xg > p.xga).length;

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-texto">
          <Escudo nombre={equipo.nombre} id={equipo.id} url={equipo.escudo_url} size={20} />
          <span className="truncate">{equipo.nombre}</span>
        </span>
        <span className="num shrink-0 text-xs text-texto-3">
          xG {formatNumero(medias.xg, 2)} · xGA {formatNumero(medias.xga, 2)}
        </span>
      </figcaption>
      {datos.length ? (
        <div style={{ height: alto }} className="w-full select-none">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={datos} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis
                dataKey="clave"
                tickLine={false}
                axisLine={{ stroke: C.eje }}
                interval={0}
                height={30}
                tick={(props: { x?: number | string; y?: number | string; payload?: { value: string } }) => {
                  const d = props.payload ? porClave.get(props.payload.value) : undefined;
                  if (!d) return <g />;
                  return (
                    <g transform={`translate(${props.x},${props.y})`}>
                      <text dy={11} textAnchor="middle" fill={C.texto2} fontSize={9} fontWeight={500}>
                        {d.rivalCorto}
                      </text>
                      <text dy={22} textAnchor="middle" fill={C.texto3} fontSize={9}>
                        {d.es_local ? "L" : "V"}
                      </text>
                    </g>
                  );
                }}
              />
              <YAxis
                domain={[0, techo]}
                tickCount={4}
                allowDecimals
                tickFormatter={(v: number) => formatNumero(v, v % 1 === 0 ? 0 : 1)}
                tick={{ fill: C.texto3, fontSize: 10 }}
                tickLine={false}
                axisLine={false}
                width={28}
              />
              <Tooltip
                cursor={{ stroke: C.eje, strokeWidth: 1 }}
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const d = active && payload?.length ? (payload[0].payload as Dato) : null;
                  if (!d) return null;
                  return (
                    <div className="rounded-lg border border-borde-fuerte bg-superficie-2/95 px-3 py-2 text-xs shadow-lg backdrop-blur">
                      <p className="font-semibold text-texto">
                        {d.es_local ? "vs" : "en"} {d.rival}
                      </p>
                      <p className="text-texto-3 first-letter:uppercase">
                        {formatFechaCorta(d.fecha_utc)} · {d.es_local ? "Local" : "Visitante"} · {d.goles ?? "–"}–{d.goles_encajados ?? "–"}
                      </p>
                      <p className="num mt-1 text-texto-2">
                        xG <span className="font-semibold text-texto">{formatNumero(d.xg, 2)}</span> · xGA{" "}
                        <span className="font-semibold text-texto">{formatNumero(d.xga, 2)}</span>
                      </p>
                    </div>
                  );
                }}
              />
              <Line
                dataKey="xg"
                name="xG"
                type="linear"
                stroke={C.xg}
                strokeWidth={2}
                dot={{ r: 3, fill: C.xg, stroke: C.superficie, strokeWidth: 2 }}
                activeDot={{ r: 5, fill: C.xg, stroke: C.superficie, strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
              <Line
                dataKey="xga"
                name="xGA"
                type="linear"
                stroke={C.xga}
                strokeWidth={2}
                strokeDasharray="5 4"
                dot={(props: { cx?: number; cy?: number; index?: number }) =>
                  typeof props.cx === "number" && typeof props.cy === "number" ? (
                    <rect
                      key={props.index}
                      x={props.cx - 3}
                      y={props.cy - 3}
                      width={6}
                      height={6}
                      fill={C.xga}
                      stroke={C.superficie}
                      strokeWidth={1.5}
                    />
                  ) : (
                    <g key={props.index} />
                  )
                }
                activeDot={{ r: 5, fill: C.xga, stroke: C.superficie, strokeWidth: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div
          className="flex items-center justify-center rounded-lg border border-dashed border-borde text-sm text-texto-3"
          style={{ height: alto }}
        >
          Sin partidos esta temporada.
        </div>
      )}
      <p className="mt-1.5 text-xs text-texto-3">
        {datos.length ? `Últimos ${datos.length}: xG por encima de su xGA en ${encima} de ${datos.length} partidos.` : "Sin datos de xG."}
      </p>
    </figure>
  );
}
