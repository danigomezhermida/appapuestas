/**
 * Árbitro (DISENO §3.4): medias de la temporada frente a la liga como barras de desviación ±%
 * y tabla de partidos pitados. Componentes de servidor (sin estado); se usan en la ficha de
 * partido y en /arbitro/[id].
 */
import Link from "next/link";
import { metricasArbitro, perfilArbitro, UMBRAL_DELTA_ARBITRO, type MetricaArbitro } from "@/lib/arbitro";
import type { MediasArbitrajeLiga, PartidoArbitro } from "@/lib/data/fuente";
import { abreviaturaEquipo, formatDiaMes, formatNumero } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";
import type { VArbitroTemporada } from "@/lib/types";
import { Badge, Escudo, Stat, cx } from "@/components/ui";

/** Escala de las barras de desviación: ±50 % ocupa media pista. */
const RANGO = 0.5;

const VARIANTE_PERFIL = { aviso: "warn", info: "info", neutro: "neutral" } as const;

function signo(delta: number): string {
  const pct = Math.round(Math.abs(delta) * 100);
  if (pct === 0) return "0 %";
  return `${delta > 0 ? "+" : "−"}${pct} %`;
}

function tonoDelta(delta: number | null): "arriba" | "abajo" | "igual" {
  if (delta === null) return "igual";
  if (delta >= UMBRAL_DELTA_ARBITRO) return "arriba";
  if (delta <= -UMBRAL_DELTA_ARBITRO) return "abajo";
  return "igual";
}

/** Glifo de tarjeta (rectángulo, no emoji). */
export function Tarjetita({ color, className }: { color: "amarilla" | "roja"; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx("inline-block h-3 w-2 shrink-0 rounded-[2px]", color === "amarilla" ? "bg-warn" : "bg-neg-fill", className)}
    />
  );
}

function FilaDesviacion({ m }: { m: MetricaArbitro }) {
  const tono = tonoDelta(m.delta);
  const d = m.delta === null ? 0 : Math.max(-RANGO, Math.min(RANGO, m.delta));
  const ancho = (Math.abs(d) / RANGO) * 50;
  const fueraDeEscala = m.delta !== null && Math.abs(m.delta) > RANGO;
  return (
    <li className="grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_3.75rem] items-center gap-x-3 py-2.5 sm:grid-cols-[9rem_minmax(0,1fr)_4.5rem]">
      <div className="min-w-0">
        <p className="flex items-baseline justify-between gap-2">
          <span className="truncate text-small text-t2">{m.etiqueta}</span>
          <span data-num className="text-data-md text-t1">
            {formatNumero(m.valor, m.decimales)}
          </span>
        </p>
        <p data-num className="text-right text-[11px] leading-[14px] text-t3">
          Liga {formatNumero(m.liga, m.decimales)}
        </p>
      </div>
      <div className="relative h-2 rounded-full bg-s3" aria-hidden="true">
        <span className="absolute inset-y-[-4px] left-1/2 w-px -translate-x-1/2 bg-line-2" />
        {m.delta !== null ? (
          <span
            className={cx(
              "absolute inset-y-0 transition-[width] duration-180",
              d >= 0 ? "left-1/2 rounded-r-full" : "right-1/2 rounded-l-full",
              tono === "arriba" ? "bg-warn" : tono === "abajo" ? "bg-info" : "bg-t3/60",
            )}
            style={{ width: `${ancho}%` }}
          />
        ) : null}
        {fueraDeEscala ? (
          <span className={cx("absolute top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-t1", d > 0 ? "right-[-3px]" : "left-[-3px]")} />
        ) : null}
      </div>
      <p
        data-num
        className={cx(
          "text-right text-data-md",
          tono === "arriba" ? "text-warn" : tono === "abajo" ? "text-info" : "font-normal text-t3",
        )}
      >
        {m.delta === null ? "—" : signo(m.delta)}
      </p>
    </li>
  );
}

export function MediasArbitro({
  temporada,
  datos,
  liga,
  ligaNombre,
  heroe = true,
}: {
  temporada: string;
  datos: VArbitroTemporada | null;
  liga: MediasArbitrajeLiga | null;
  ligaNombre?: string | null;
  /** Muestra «Tarjetas / partido» como número héroe encima de las barras. */
  heroe?: boolean;
}) {
  const metricas = metricasArbitro(datos, liga);
  const perfil = perfilArbitro(metricas);
  const tarjetas = metricas.find((m) => m.clave === "tarjetas");
  const resto = metricas.filter((m) => !heroe || m.clave !== "tarjetas");
  const muestra = `${etiquetaTemporada(temporada)} · ${datos?.partidos ?? 0} PJ${ligaNombre ? ` · vs ${ligaNombre}` : ""}${liga ? ` (${liga.partidos} PJ)` : ""}`;

  if (!datos) {
    return (
      <p className="rounded-ctl border border-dashed border-line-2 px-4 py-8 text-center text-body text-t2">
        Sin partidos con estadísticas completas en {etiquetaTemporada(temporada)}.
      </p>
    );
  }

  return (
    <div>
      {heroe && tarjetas ? (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line pb-4">
          <Stat
            etiqueta="Tarjetas por partido"
            valor={formatNumero(tarjetas.valor, 2)}
            tamano="hero"
            tono={tonoDelta(tarjetas.delta) === "arriba" ? "warn" : "neutro"}
            sub={
              <span data-num>
                Liga {formatNumero(tarjetas.liga, 2)}
                {tarjetas.delta !== null ? ` · ${signo(tarjetas.delta)}` : ""}
              </span>
            }
          />
          <div className="flex flex-col items-start gap-1.5 sm:items-end">
            {perfil ? <Badge variante={VARIANTE_PERFIL[perfil.tono]}>{perfil.etiqueta}</Badge> : null}
            <p className="text-small text-t3" data-num>
              {muestra}
            </p>
          </div>
        </div>
      ) : (
        <p className="mb-2 text-small text-t3" data-num>
          {muestra}
        </p>
      )}
      <div className="mb-1 grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)_3.75rem] gap-x-3 text-label text-t3 sm:grid-cols-[9rem_minmax(0,1fr)_4.5rem]">
        <span>Por partido</span>
        <span className="flex justify-between" aria-hidden="true">
          <span data-num>−50 %</span>
          <span>Liga</span>
          <span data-num>+50 %</span>
        </span>
        <span className="text-right">vs liga</span>
      </div>
      <ul className="divide-y divide-line" aria-label="Medias por partido frente a la media de la liga">
        {resto.map((m) => (
          <FilaDesviacion key={m.clave} m={m} />
        ))}
      </ul>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-small text-t3" aria-label="Leyenda">
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-warn" aria-hidden="true" />
          Por encima de la liga (≥ {Math.round(UMBRAL_DELTA_ARBITRO * 100)} %)
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2 w-4 rounded-full bg-info" aria-hidden="true" />
          Por debajo
        </li>
      </ul>
    </div>
  );
}

export function ListaPartidosArbitro({
  partidos,
  liga,
  limite,
}: {
  partidos: PartidoArbitro[];
  /** Medias de la liga: resalta los partidos por encima. */
  liga?: MediasArbitrajeLiga | null;
  limite?: number;
}) {
  const filas = limite ? partidos.slice(0, limite) : partidos;
  if (!filas.length) {
    return (
      <p className="rounded-ctl border border-dashed border-line-2 px-4 py-8 text-center text-body text-t2">Sin partidos pitados con estadísticas.</p>
    );
  }
  const alto = (v: number | null, ref: number | null | undefined) => v !== null && typeof ref === "number" && v >= ref * 1.25;
  return (
    <table className="w-full text-body">
      <caption className="sr-only">Partidos pitados con faltas, tarjetas y penaltis (ambos equipos)</caption>
      <thead>
        <tr className="border-b border-line text-label text-t3">
          <th scope="col" className="w-12 py-2 pr-2 text-left font-[550] sm:w-14">
            Fecha
          </th>
          <th scope="col" className="py-2 pr-2 text-left font-[550]">
            Partido
          </th>
          <th scope="col" className="w-10 py-2 pl-1 text-right font-[550] sm:w-14">
            <abbr title="Faltas (ambos equipos)" className="no-underline">
              <span className="sm:hidden">F</span>
              <span className="hidden sm:inline">Faltas</span>
            </abbr>
          </th>
          <th scope="col" className="w-8 py-2 pl-1 text-right font-[550] sm:w-12">
            <span className="sr-only">Amarillas</span>
            <Tarjetita color="amarilla" className="align-[-1px]" />
          </th>
          <th scope="col" className="w-8 py-2 pl-1 text-right font-[550] sm:w-12">
            <span className="sr-only">Rojas</span>
            <Tarjetita color="roja" className="align-[-1px]" />
          </th>
          <th scope="col" className="w-9 py-2 pl-1 text-right font-[550] sm:w-12">
            <abbr title="Penaltis señalados" className="no-underline">
              Pen.
            </abbr>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {filas.map(({ partido: p, faltas, amarillas, rojas, penaltis }) => (
          <tr key={p.id} className="group">
            <td className="py-1 pr-2 text-small text-t3">{formatDiaMes(p.fecha_utc)}</td>
            <td className="py-1 pr-2">
              <Link
                href={`/partido/${p.id}`}
                className="-mx-1.5 flex min-h-11 min-w-0 items-center gap-1.5 rounded-ctl px-1.5 text-t2 transition-colors duration-120 hover:bg-s2 hover:text-t1 lg:min-h-9"
              >
                <span className="hidden shrink-0 sm:inline-flex">
                  <Escudo nombre={p.local.nombre} id={p.local.id} url={p.local.escudo_url} size={16} />
                </span>
                <span className="shrink-0 sm:min-w-0 sm:shrink sm:truncate">
                  <span className="sm:hidden">{abreviaturaEquipo(p.local)}</span>
                  <span className="hidden sm:inline">{p.local.nombre}</span>
                </span>
                <span className="shrink-0 rounded-[4px] bg-s3 px-1.5 text-small font-semibold text-t1">
                  {p.goles_local ?? "–"}–{p.goles_visitante ?? "–"}
                </span>
                <span className="shrink-0 sm:min-w-0 sm:shrink sm:truncate">
                  <span className="sm:hidden">{abreviaturaEquipo(p.visitante)}</span>
                  <span className="hidden sm:inline">{p.visitante.nombre}</span>
                </span>
                <span className="hidden shrink-0 sm:inline-flex">
                  <Escudo nombre={p.visitante.nombre} id={p.visitante.id} url={p.visitante.escudo_url} size={16} />
                </span>
              </Link>
            </td>
            <td className={cx("py-1 pl-1 text-right", alto(faltas, liga?.faltas_pp) ? "font-semibold text-t1" : "text-t2")}>{faltas ?? "—"}</td>
            <td className={cx("py-1 pl-1 text-right", alto(amarillas, liga?.amarillas_pp) ? "font-semibold text-t1" : "text-t2")}>{amarillas}</td>
            <td className={cx("py-1 pl-1 text-right", rojas > 0 ? "font-semibold text-t1" : "text-t3")}>{rojas}</td>
            <td className={cx("py-1 pl-1 text-right", penaltis > 0 ? "text-t1" : "text-t3")}>{penaltis}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
