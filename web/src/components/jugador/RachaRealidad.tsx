/**
 * «Racha vs Realidad» (DISENO §3.3): U5 | U10 | Temporada con hit rate (`data-lg`), récord y
 * P90; mini-barra de hit rate bajo cada columna con la marca de la temporada como referencia.
 * Si U5 − Temporada ≥ 25 pt (o < 4/7 en los últimos 7) → etiqueta ámbar con explicación.
 */
import { Panel } from "@/components/ui";
import { cx } from "@/components/ui/basicos";
import { IconoAviso } from "@/components/ui/Iconos";
import type { RachaFicha } from "@/lib/ficha";
import { formatNumero, formatPct, formatRecord } from "@/lib/format";

export function RachaRealidad({
  racha,
  subtitulo,
  etiquetaP90 = "P90",
  decimalesP90 = 2,
  className,
}: {
  racha: RachaFicha;
  subtitulo: string;
  /** Equipos: «Media». */
  etiquetaP90?: string;
  decimalesP90?: number;
  className?: string;
}) {
  const temporada = racha.tramos[2];
  const tTemp = temporada?.hit.tasa ?? null;
  const { rachaInflada, rachaFloja, u5, aciertosUltimos7 } = racha.racha;
  const otras = racha.divergencias.filter((d) => !(rachaInflada && d.nivel === "aviso" && d.mensaje.startsWith("La racha U5")) && !(rachaFloja && d.mensaje.startsWith("Solo ")));

  return (
    <Panel titulo="Racha vs Realidad" subtitulo={subtitulo} className={className}>
      {rachaInflada || rachaFloja ? (
        <div className="mb-4 rounded-ctl bg-warn-soft px-3 py-2.5">
          <p className="flex items-center gap-1.5 text-small font-semibold text-warn">
            <IconoAviso width={15} height={15} aria-hidden="true" />
            {rachaInflada ? "Racha inflada frente a la temporada" : "Racha floja frente a la temporada"}
          </p>
          <p className="mt-0.5 text-small text-t2">
            {rachaInflada && u5.tasa !== null && tTemp !== null
              ? `U5 ${formatPct(u5.tasa, 0)} vs ${formatPct(tTemp, 0)} en la temporada: no tomes la racha como su nivel real.`
              : `Solo ${aciertosUltimos7}/7 en los últimos 7 partidos con dato.`}
          </p>
        </div>
      ) : null}

      <dl className="grid grid-cols-3 divide-x divide-line">
        {racha.tramos.map((t, i) => {
          const esTemp = i === 2;
          const diff = !esTemp && t.hit.tasa !== null && tTemp !== null ? t.hit.tasa - tTemp : null;
          const pct = t.hit.tasa === null ? 0 : Math.round(t.hit.tasa * 100);
          return (
            <div key={t.etiqueta} className={cx("min-w-0", i === 0 ? "pr-3" : i === 2 ? "pl-3" : "px-3")}>
              <dt className="flex items-baseline gap-1 text-label text-t3">
                {t.etiqueta}
                <span className="hidden truncate font-normal tracking-normal normal-case sm:inline">· {i === 0 ? "racha" : esTemp ? "realidad" : "forma"}</span>
              </dt>
              <dd className="mt-1.5">
                <span className={cx("block text-data-lg", esTemp ? "text-t1" : diff !== null && Math.abs(diff) >= 0.25 ? "text-warn" : "text-t1")}>
                  {formatPct(t.hit.tasa, 0)}
                </span>
                <span className="mt-0.5 block text-small text-t3 tabular-nums">
                  {formatRecord(t.hit.aciertos, t.hit.total)}
                  {diff !== null && Math.abs(diff) >= 0.005 ? (
                    <span className={cx("ml-1", Math.abs(diff) >= 0.25 ? "text-warn" : "text-t3")}>
                      {diff > 0 ? "+" : "−"}
                      {Math.round(Math.abs(diff) * 100)} pt
                    </span>
                  ) : null}
                </span>
                <span className="relative mt-2.5 block h-1.5 rounded-full bg-s3" aria-hidden="true">
                  <span className="absolute inset-y-0 left-0 rounded-full bg-pos-fill transition-[width] duration-180" style={{ width: `${pct}%` }} />
                  {!esTemp && tTemp !== null ? (
                    <span className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-t2" style={{ left: `calc(${tTemp * 100}% - 1px)` }} title="Temporada" />
                  ) : null}
                </span>
                <span className="mt-2.5 block text-small text-t3">
                  {etiquetaP90} <span className="text-data-md text-t1">{formatNumero(t.p90, decimalesP90)}</span>
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      {otras.length ? (
        <ul className="mt-4 space-y-1 border-t border-line pt-3">
          {otras.map((d) => (
            <li key={d.mensaje} className={cx("flex gap-1.5 text-small", d.nivel === "aviso" ? "text-warn" : "text-t2")}>
              <span aria-hidden="true" className="mt-[7px] size-1 shrink-0 rounded-full bg-current" />
              {d.mensaje}
            </li>
          ))}
        </ul>
      ) : !rachaInflada && !rachaFloja ? (
        <p className="mt-4 border-t border-line pt-3 text-small text-t3">Sin divergencias: la racha reciente va en línea con su temporada.</p>
      ) : null}
    </Panel>
  );
}
