/**
 * Contexto del próximo rival en la ficha de equipo: lo que concede el rival en la estadística
 * del mercado frente a la media de la liga (favorable para «más» si concede por encima).
 */
import Link from "next/link";
import { Panel } from "@/components/ui";
import { cx, Escudo } from "@/components/ui/basicos";
import { ETIQUETA_CONCESION } from "@/lib/contexto";
import type { ProximoEquipoFicha } from "@/lib/data/equipo";
import { formatFechaHora, formatNumero } from "@/lib/format";
import { CONCESION_EQUIPO, MEDIA_LIGA_DE_CONCESION, type MercadoEquipo } from "@/lib/mercados";
import type { VLigaMedias } from "@/lib/types";

export function ContextoRivalEquipo({
  proximo,
  mercado,
  mercadoEtiqueta,
  ligaMedias,
  className,
}: {
  proximo: ProximoEquipoFicha | null;
  /** Mercado de equipo (null en totales de partido). */
  mercado: MercadoEquipo | null;
  mercadoEtiqueta: string;
  ligaMedias: readonly VLigaMedias[];
  className?: string;
}) {
  if (!proximo) {
    return (
      <Panel titulo="Contexto del rival" className={className}>
        <p className="text-small text-t3">Sin próximo partido de liga programado.</p>
      </Panel>
    );
  }
  const metrica = mercado ? CONCESION_EQUIPO[mercado] : null;
  const valor = metrica && proximo.rivalTotal ? (proximo.rivalTotal[metrica] as number | null) : null;
  const colLiga = metrica ? MEDIA_LIGA_DE_CONCESION[metrica] : undefined;
  const liga = ligaMedias.find((m) => m.condicion === "total");
  const media = colLiga && liga && typeof liga[colLiga] === "number" ? (liga[colLiga] as number) : null;
  const rel = typeof valor === "number" && media !== null && media > 0 ? valor / media - 1 : null;
  const tono = rel === null || Math.abs(rel) < 0.1 ? "neutro" : rel > 0 ? "pos" : "neg";
  const max = Math.max(valor ?? 0, media ?? 0) || 1;

  return (
    <Panel titulo="Contexto del rival" className={className}>
      <Link
        href={`/partido/${proximo.partido_id}`}
        className="-mx-2 flex items-center gap-2.5 rounded-ctl px-2 py-1.5 transition-colors hover:bg-s2"
      >
        <Escudo nombre={proximo.rival.nombre} id={proximo.rival.id} url={proximo.rival.escudo_url} size={24} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-t1">{proximo.rival.nombre}</span>
          <span className="block text-small text-t3 tabular-nums">
            {proximo.es_local ? "En casa" : "Fuera"} · {formatFechaHora(proximo.fecha_utc)}
          </span>
        </span>
      </Link>
      {metrica && typeof valor === "number" ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={cx(
                "inline-flex h-7 items-center rounded-full px-3 text-small font-semibold tabular-nums",
                tono === "pos" ? "bg-pos-soft text-pos" : tono === "neg" ? "bg-neg-soft text-neg" : "bg-s3 text-t1",
              )}
            >
              {rel === null ? "Sin media de liga" : `${rel > 0 ? "+" : "−"}${Math.round(Math.abs(rel) * 100)} % vs liga`}
            </span>
            <span className="text-small text-t3">{tono === "pos" ? "Favorable para «más»" : tono === "neg" ? "Favorable para «menos»" : "En la media"}</span>
          </div>
          <dl className="mt-3 space-y-2 text-small">
            {[
              { e: "Rival", v: valor, clase: "bg-t1" },
              { e: "Liga", v: media, clase: "bg-s4" },
            ].map((x) => (
              <div key={x.e} className="grid grid-cols-[3rem_1fr_3rem] items-center gap-2">
                <dt className="text-t3">{x.e}</dt>
                <dd className="h-1.5 rounded-full bg-s3" aria-hidden="true">
                  <span className={cx("block h-full rounded-full", x.clase)} style={{ width: `${((x.v ?? 0) / max) * 100}%` }} />
                </dd>
                <dd className="text-right font-semibold text-t1 tabular-nums">{formatNumero(x.v, 2)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-small text-t3">
            {ETIQUETA_CONCESION[metrica] ?? metrica} ({mercadoEtiqueta.toLowerCase()}) por partido esta temporada.
          </p>
        </div>
      ) : (
        <p className="mt-3 text-small text-t3">
          {mercado ? "Sin datos de lo que concede el rival esta temporada." : "Total del partido: suma de ambos equipos; ver la ficha del partido para el cara a cara."}
        </p>
      )}
    </Panel>
  );
}
