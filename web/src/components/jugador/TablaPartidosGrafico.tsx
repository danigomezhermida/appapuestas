/**
 * Alternativa accesible del gráfico (DISENO §3.3): tabla de datos plegable. El resumen textual
 * lo pinta la ficha justo encima. Sirve para jugador (con minutos/rol) y equipo.
 */
import { cx, Escudo } from "@/components/ui/basicos";
import { IconoChevronAbajo } from "@/components/ui/Iconos";
import type { PuntoGrafico } from "@/lib/ficha";
import { formatDiaMes, formatNumeroCompacto } from "@/lib/format";
import type { EquipoNombreGrafico } from "./GraficoPartidos";

export function TablaPartidosGrafico({
  puntos,
  equipos,
  etiquetaMercado,
  descripcion,
  minutos = true,
  binario = false,
}: {
  puntos: readonly PuntoGrafico[];
  equipos: Record<number, EquipoNombreGrafico | undefined>;
  etiquetaMercado: string;
  /** Caption: «Remates por partido (U10)». */
  descripcion: string;
  minutos?: boolean;
  binario?: boolean;
}) {
  if (!puntos.length) return null;
  return (
    <details className="group">
      <summary className="-mx-2 inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-ctl px-2 text-small font-medium text-t2 transition-colors hover:text-t1 lg:min-h-8 [&::-webkit-details-marker]:hidden">
        <IconoChevronAbajo width={14} height={14} className="-rotate-90 transition-transform duration-180 group-open:rotate-0" aria-hidden="true" />
        Ver datos en tabla
      </summary>
      <div className="mt-2 max-h-80 overflow-auto rounded-ctl border border-line">
        <table className="w-full text-left text-small">
          <caption className="sr-only">{descripcion}</caption>
          <thead className="sticky top-0 bg-s2">
            <tr className="text-label text-t3">
              <th scope="col" className="px-3 py-2 font-[550]">
                Fecha
              </th>
              <th scope="col" className="px-3 py-2 font-[550]">
                Rival
              </th>
              <th scope="col" className="px-2 py-2 font-[550]">
                L/V
              </th>
              {minutos ? (
                <>
                  <th scope="col" className="hidden px-2 py-2 font-[550] sm:table-cell">
                    Rol
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-[550]">
                    Min
                  </th>
                </>
              ) : null}
              <th scope="col" className="px-2 py-2 text-right font-[550]">
                {etiquetaMercado}
              </th>
              <th scope="col" className="px-3 py-2 text-right font-[550]">
                Línea
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {[...puntos].reverse().map((p) => {
              const r = equipos[p.rival_id];
              return (
                <tr key={p.partido_id} className="text-t2">
                  <td className="px-3 py-1.5 whitespace-nowrap">{formatDiaMes(p.fecha_utc)}</td>
                  <td className="max-w-40 px-3 py-1.5">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Escudo nombre={r?.nombre ?? "?"} id={r?.id ?? p.rival_id} url={r?.escudo_url} size={14} />
                      <span className="truncate">{r?.nombre ?? "—"}</span>
                    </span>
                  </td>
                  <td className="px-2 py-1.5">{p.es_local ? "L" : "V"}</td>
                  {minutos ? (
                    <>
                      <td className="hidden px-2 py-1.5 sm:table-cell">{p.es_titular ? "Titular" : "Suplente"}</td>
                      <td className="px-2 py-1.5 text-right">{p.minutos}&apos;</td>
                    </>
                  ) : null}
                  <td className="px-2 py-1.5 text-right font-semibold text-t1">
                    {p.valor === null ? "—" : binario ? (p.valor >= 1 ? "Sí" : "No") : formatNumeroCompacto(p.valor, 1)}
                  </td>
                  <td className={cx("px-3 py-1.5 text-right whitespace-nowrap", p.acierto === true ? "text-pos" : p.acierto === false ? "text-neg" : "text-t3")}>
                    {p.acierto === true ? "✓ Sí" : p.acierto === false ? "✕ No" : p.valor === null ? "—" : "Push"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </details>
  );
}
