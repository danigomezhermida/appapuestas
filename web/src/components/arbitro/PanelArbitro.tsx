/**
 * Medias del árbitro por partido frente a la liga + lista de partidos pitados.
 * Componente de servidor (sin estado); se usa en la ficha de partido y en /arbitro/[id].
 */
import Link from "next/link";
import { metricasArbitro, perfilArbitro, textoDelta, UMBRAL_DELTA_ARBITRO } from "@/lib/arbitro";
import type { MediasArbitrajeLiga, PartidoArbitro } from "@/lib/data/fuente";
import { formatDiaMes, formatNumero } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";
import type { VArbitroTemporada } from "@/lib/types";
import { cx, Escudo, Insignia } from "@/components/ui/basicos";

export function MediasArbitro({
  temporada,
  datos,
  liga,
  ligaNombre,
}: {
  temporada: string;
  datos: VArbitroTemporada | null;
  liga: MediasArbitrajeLiga | null;
  ligaNombre?: string | null;
}) {
  const metricas = metricasArbitro(datos, liga);
  const perfil = perfilArbitro(metricas);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-texto-3">
        <span>
          Temporada {etiquetaTemporada(temporada)} · <span className="num">{datos?.partidos ?? 0}</span> partidos pitados
          {ligaNombre ? ` · referencia: ${ligaNombre}` : ""}
          {liga ? ` (${liga.partidos} partidos)` : ""}
        </span>
        {perfil ? <Insignia tono={perfil.tono}>{perfil.etiqueta}</Insignia> : null}
      </div>
      {!datos ? (
        <p className="rounded-lg border border-dashed border-borde p-4 text-center text-sm text-texto-3">
          Sin partidos con estadísticas completas esta temporada.
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {metricas.map((m) => {
            const arriba = m.delta !== null && m.delta >= UMBRAL_DELTA_ARBITRO;
            const abajo = m.delta !== null && m.delta <= -UMBRAL_DELTA_ARBITRO;
            return (
              <div key={m.clave} className="rounded-lg border border-borde bg-superficie-2/40 p-2.5">
                <dt className="text-xs text-texto-3">{m.etiqueta} / partido</dt>
                <dd className="num mt-0.5 text-xl font-semibold tracking-tight text-texto">{formatNumero(m.valor, m.decimales)}</dd>
                <dd className="num mt-0.5 text-[11px] text-texto-3">Liga {formatNumero(m.liga, m.decimales)}</dd>
                <dd className={cx("mt-0.5 text-[11px] font-medium", arriba ? "text-aviso" : abajo ? "text-info" : "text-texto-3")}>
                  <span aria-hidden="true">{arriba ? "▲ " : abajo ? "▼ " : ""}</span>
                  {textoDelta(m.delta)}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </div>
  );
}

export function ListaPartidosArbitro({ partidos }: { partidos: PartidoArbitro[] }) {
  if (!partidos.length) {
    return (
      <p className="rounded-lg border border-dashed border-borde p-4 text-center text-sm text-texto-3">
        Sin partidos pitados con estadísticas.
      </p>
    );
  }
  return (
    <ul className="divide-y divide-borde" aria-label="Partidos pitados con faltas, tarjetas y penaltis (ambos equipos)">
      {partidos.map(({ partido: p, faltas, amarillas, rojas, penaltis }) => (
        <li
          key={p.id}
          className="grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-2 gap-y-1 py-2 text-sm sm:grid-cols-[3rem_minmax(0,1fr)_auto]"
        >
          <span className="num text-xs text-texto-3">{formatDiaMes(p.fecha_utc)}</span>
          <Link href={`/partido/${p.id}`} className="flex min-h-10 min-w-0 items-center gap-1.5 text-texto-2 hover:text-acento lg:min-h-0">
            <Escudo nombre={p.local.nombre} id={p.local.id} url={p.local.escudo_url} size={16} />
            <span className="min-w-0 truncate">{p.local.nombre}</span>
            <span className="num shrink-0 font-semibold text-texto">
              {p.goles_local ?? "–"}–{p.goles_visitante ?? "–"}
            </span>
            <span className="min-w-0 truncate">{p.visitante.nombre}</span>
            <Escudo nombre={p.visitante.nombre} id={p.visitante.id} url={p.visitante.escudo_url} size={16} />
          </Link>
          <dl className="num col-start-2 flex items-center gap-3 text-xs text-texto-2 sm:col-start-3">
            <div className="flex items-center gap-1" title="Faltas (ambos equipos)">
              <dt className="text-texto-3">Faltas</dt>
              <dd>{faltas ?? "—"}</dd>
            </div>
            <div className="flex items-center gap-1" title="Amarillas">
              <dt>
                <span className="sr-only">Amarillas</span>
                <span aria-hidden="true" className="inline-block h-3 w-2 rounded-[2px] bg-aviso align-middle" />
              </dt>
              <dd>{amarillas}</dd>
            </div>
            <div className="flex items-center gap-1" title="Rojas">
              <dt>
                <span className="sr-only">Rojas</span>
                <span aria-hidden="true" className="inline-block h-3 w-2 rounded-[2px] bg-rojo align-middle" />
              </dt>
              <dd className={cx(rojas > 0 && "font-semibold text-rojo")}>{rojas}</dd>
            </div>
            <div className="flex items-center gap-1" title="Penaltis señalados">
              <dt className="text-texto-3">Pen.</dt>
              <dd>{penaltis}</dd>
            </div>
          </dl>
        </li>
      ))}
    </ul>
  );
}
