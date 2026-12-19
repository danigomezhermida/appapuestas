/**
 * Barras enfrentadas (DISENO §3.4): local azul acero a la izquierda (crece desde el centro hacia
 * fuera), visitante arena a la derecha, valor en los extremos y etiqueta central. Cada fila tiene
 * su propia escala, común a ambos lados; la media de la liga en la misma condición es una marca
 * vertical fina. El lado que «gana» la fila lleva el valor en t1 (el otro, t2): el valor siempre
 * va en texto, el color no es el único canal.
 */
import { formatNumero, formatPct } from "@/lib/format";
import { maximoFila, type GrupoComparativa, type MetricaComparativa } from "@/lib/partido";
import { cx } from "@/components/ui";

function fmt(m: Pick<MetricaComparativa, "pct" | "decimales">, v: number | null): string {
  return m.pct ? formatPct(v, m.decimales) : formatNumero(v, m.decimales);
}

function pctAncho(v: number | null, max: number): number {
  if (v === null || !Number.isFinite(v) || max <= 0) return 0;
  return Math.max(0, Math.min(100, (v / max) * 100));
}

function MarcaLiga({ v, max, lado }: { v: number | null; max: number; lado: "izq" | "der" }) {
  if (v === null) return null;
  const pos = pctAncho(v, max);
  return (
    <span
      aria-hidden="true"
      className="absolute -top-[3px] h-[12px] w-px bg-t2"
      style={lado === "izq" ? { right: `${pos}%` } : { left: `${pos}%` }}
    />
  );
}

export function FilaEnfrentada({ m }: { m: MetricaComparativa }) {
  const max = maximoFila(m);
  const l = pctAncho(m.local, max);
  const v = pctAncho(m.visitante, max);
  const gana: "l" | "v" | null =
    m.local !== null && m.visitante !== null && m.local !== m.visitante ? (m.local > m.visitante ? "l" : "v") : null;
  return (
    <div className="grid grid-cols-[3.25rem_minmax(0,1fr)_3.25rem] items-center gap-x-3 py-2">
      <span data-num className={cx("text-left text-data-md", gana === "l" ? "text-t1" : "text-t2 font-normal")}>
        {fmt(m, m.local)}
      </span>
      <div className="min-w-0">
        <p className="mb-1.5 truncate text-center text-small text-t2">{m.etiqueta}</p>
        <div className="grid grid-cols-2 gap-x-1">
          <div className="relative h-1.5 rounded-l-full bg-s3">
            <div
              className="absolute inset-y-0 right-0 rounded-l-full bg-local transition-[width] duration-180"
              style={{ width: `${l}%` }}
            />
            <MarcaLiga v={m.ligaLocal} max={max} lado="izq" />
          </div>
          <div className="relative h-1.5 rounded-r-full bg-s3">
            <div
              className="absolute inset-y-0 left-0 rounded-r-full bg-visit transition-[width] duration-180"
              style={{ width: `${v}%` }}
            />
            <MarcaLiga v={m.ligaVisitante} max={max} lado="der" />
          </div>
        </div>
      </div>
      <span data-num className={cx("text-right text-data-md", gana === "v" ? "text-t1" : "text-t2 font-normal")}>
        {fmt(m, m.visitante)}
      </span>
    </div>
  );
}

/** Grupos de barras enfrentadas + tabla accesible equivalente. */
export function BarrasEnfrentadas({
  grupos,
  local,
  visitante,
  descripcionLocal = "en casa",
  descripcionVisitante = "fuera",
  unaColumna = false,
}: {
  grupos: GrupoComparativa[];
  local: string;
  visitante: string;
  descripcionLocal?: string;
  descripcionVisitante?: string;
  /** Un solo grupo sin título (estadísticas del propio partido). */
  unaColumna?: boolean;
}) {
  return (
    <div className={cx("grid gap-x-10 gap-y-5", !unaColumna && "md:grid-cols-2")}>
      {grupos.map((g) => (
        <section key={g.titulo} className="min-w-0" aria-label={g.titulo}>
          {unaColumna ? null : <h3 className="border-b border-line pb-1.5 text-label text-t3">{g.titulo}</h3>}
          <div aria-hidden="true">
            {g.metricas.map((m) => (
              <FilaEnfrentada key={m.clave} m={m} />
            ))}
          </div>
          <div className="sr-only">
          <table>
            <caption>
              {g.titulo}: {local} {descripcionLocal} frente a {visitante} {descripcionVisitante} (media por partido)
            </caption>
            <thead>
              <tr>
                <th scope="col">Métrica</th>
                <th scope="col">
                  {local} {descripcionLocal}
                </th>
                <th scope="col">
                  {visitante} {descripcionVisitante}
                </th>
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
        </section>
      ))}
    </div>
  );
}
