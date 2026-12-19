/**
 * Barras enfrentadas «Local en casa» (izquierda, crece hacia la izquierda) vs «Visitante fuera»
 * (derecha). Cada fila tiene su propia escala, común a ambos lados, e incluye la media de la
 * liga para la misma condición como marca vertical. Los valores van siempre en texto (no sólo
 * longitud/color) y cada grupo es una tabla accesible.
 */
import { formatNumero, formatPct } from "@/lib/format";
import { maximoFila, type GrupoComparativa, type MetricaComparativa } from "@/lib/partido";
import { cx } from "@/components/ui/basicos";

function fmt(m: Pick<MetricaComparativa, "pct" | "decimales">, v: number | null): string {
  return m.pct ? formatPct(v, m.decimales) : formatNumero(v, m.decimales);
}

function pctAncho(v: number | null, max: number): number {
  if (v === null || !Number.isFinite(v) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (v / max) * 100));
}

function Media({ v, max, lado }: { v: number | null; max: number; lado: "izq" | "der" }) {
  if (v === null) return null;
  const pos = pctAncho(v, max);
  return (
    <span
      aria-hidden="true"
      className="absolute top-[-3px] h-[14px] w-px bg-texto-2"
      style={lado === "izq" ? { right: `${pos}%` } : { left: `${pos}%` }}
    />
  );
}

export function FilaEnfrentada({ m }: { m: MetricaComparativa }) {
  const max = maximoFila(m);
  const l = pctAncho(m.local, max);
  const v = pctAncho(m.visitante, max);
  const mayorL = m.local !== null && m.visitante !== null && m.local > m.visitante;
  const mayorV = m.local !== null && m.visitante !== null && m.visitante > m.local;
  return (
    <div className="py-1.5">
      <p className="mb-1 text-center text-xs text-texto-2">{m.etiqueta}</p>
      <div className="grid grid-cols-[3.25rem_1fr_1fr_3.25rem] items-center gap-x-1.5">
        <span className={cx("num text-left text-sm", mayorL ? "font-semibold text-texto" : "text-texto-2")}>{fmt(m, m.local)}</span>
        <div className="relative h-2 rounded-l-sm bg-superficie-3/60">
          <div className="absolute inset-y-0 right-0 rounded-l-[4px] bg-serie-local" style={{ width: `${l}%` }} />
          <Media v={m.ligaLocal} max={max} lado="izq" />
        </div>
        <div className="relative h-2 rounded-r-sm bg-superficie-3/60">
          <div className="absolute inset-y-0 left-0 rounded-r-[4px] bg-serie-visitante" style={{ width: `${v}%` }} />
          <Media v={m.ligaVisitante} max={max} lado="der" />
        </div>
        <span className={cx("num text-right text-sm", mayorV ? "font-semibold text-texto" : "text-texto-2")}>{fmt(m, m.visitante)}</span>
      </div>
    </div>
  );
}

export function LeyendaEnfrentadas({
  local,
  visitante,
  partidosLocal,
  partidosVisitante,
}: {
  local: string;
  visitante: string;
  partidosLocal: number;
  partidosVisitante: number;
}) {
  return (
    <ul className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-xs text-texto-2" aria-label="Leyenda">
      <li className="flex min-w-0 items-center gap-1.5">
        <span className="inline-block size-2.5 shrink-0 rounded-sm bg-serie-local" aria-hidden="true" />
        <span className="truncate">
          <span className="font-medium text-texto">{local}</span> en casa <span className="num text-texto-3">({partidosLocal} PJ)</span>
        </span>
      </li>
      <li className="flex min-w-0 items-center gap-1.5">
        <span className="truncate text-right">
          <span className="font-medium text-texto">{visitante}</span> fuera{" "}
          <span className="num text-texto-3">({partidosVisitante} PJ)</span>
        </span>
        <span className="inline-block size-2.5 shrink-0 rounded-sm bg-serie-visitante" aria-hidden="true" />
      </li>
      <li className="flex w-full items-center justify-center gap-1.5 text-[11px] text-texto-3">
        <span className="inline-block h-3 w-px bg-texto-2" aria-hidden="true" /> Media de la liga en la misma condición
      </li>
    </ul>
  );
}

/** Grupos de barras enfrentadas + tabla accesible equivalente. */
export function BarrasEnfrentadas({ grupos, local, visitante }: { grupos: GrupoComparativa[]; local: string; visitante: string }) {
  return (
    <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
      {grupos.map((g) => (
        <div key={g.titulo} className="min-w-0">
          <h3 className="mb-0.5 text-[11px] font-semibold tracking-wide text-texto-3 uppercase">{g.titulo}</h3>
          <div className="divide-y divide-borde/60" aria-hidden="true">
            {g.metricas.map((m) => (
              <FilaEnfrentada key={m.clave} m={m} />
            ))}
          </div>
          <div className="sr-only">
            <table>
              <caption>
                {g.titulo}: {local} en casa frente a {visitante} fuera (media por partido)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Métrica</th>
                  <th scope="col">{local} en casa</th>
                  <th scope="col">{visitante} fuera</th>
                  <th scope="col">Media liga (local / visitante)</th>
                </tr>
              </thead>
              <tbody>
                {g.metricas.map((m) => (
                  <tr key={m.clave}>
                    <th scope="row">{m.etiqueta}</th>
                    <td>{fmt(m, m.local)}</td>
                    <td>{fmt(m, m.visitante)}</td>
                    <td>
                      {fmt(m, m.ligaLocal)} / {fmt(m, m.ligaVisitante)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
