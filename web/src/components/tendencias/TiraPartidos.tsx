/**
 * Tira de los últimos partidos (más antiguo → más reciente), DISENO §3.2:
 *
 *   [esc] [esc] …      rival (escudo 16 px)
 *    L     V    …      local / visitante
 *   [3✓]  [0✕]  …      valor: verde/coral + ✓/✕ (suplente = rayado + borde discontinuo)
 *    90    12   …      minutos (azul acero; suplente = rayado)
 *
 * Nunca sólo color: acierto/fallo lleva ✓/✕ y titular/suplente lleva textura.
 * Componente sin estado: sirve en servidor y cliente (también lo usa Seguimiento).
 */
import { Escudo } from "@/components/ui/basicos";
import { cx } from "@/components/ui/cx";
import { IconoCerrar, IconoCheck } from "@/components/ui/Iconos";
import type { ItemTira } from "@/lib/engine/ventanas";
import { abreviaturaEquipo, formatDiaMes, formatNumeroCompacto } from "@/lib/format";

export interface EquipoNombre {
  nombre: string;
  nombre_corto: string | null;
  /** Escudo del rival (opcional: sin él se dibuja el monograma). */
  escudo_url?: string | null;
}

function claseCaja(acierto: boolean | null, suplente: boolean): string {
  if (acierto === true)
    return suplente ? "border border-dashed border-pos/70 bg-rayado-verde text-pos" : "border border-pos/25 bg-pos-soft text-pos";
  if (acierto === false)
    return suplente ? "border border-dashed border-neg/70 bg-rayado-rojo text-neg" : "border border-neg/25 bg-neg-soft text-neg";
  return suplente ? "border border-dashed border-line-2 bg-rayado-neutro text-t3" : "border border-line-2 bg-s2 text-t3";
}

export function TiraPartidos({
  items,
  equipos,
  binario = false,
  descripcion,
  huecos = 10,
}: {
  items: readonly ItemTira[];
  equipos: Record<number, EquipoNombre | undefined>;
  /** Mercado sí/no (BTTS): muestra «Sí»/«No» en lugar del número. */
  binario?: boolean;
  /** Texto accesible (p. ej. "Remates, línea 1,5"). */
  descripcion: string;
  /** Número de casillas (10 por defecto; 5 en el radar de /seguimiento). */
  huecos?: number;
}) {
  const aciertos = items.filter((x) => x.acierto === true).length;
  const conDato = items.filter((x) => x.acierto !== null).length;
  const conMinutos = items.some((x) => x.minutos !== null);
  const visibles = items.slice(-huecos);
  return (
    <div>
      <p className="sr-only">
        Últimos {items.length} partidos ({descripcion}): {aciertos} de {conDato} por encima de la línea.
      </p>
      <ol className="grid gap-x-1" style={{ gridTemplateColumns: `repeat(${huecos}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length: huecos }, (_, i) => {
          const x = visibles[i - (huecos - visibles.length)];
          if (!x)
            return (
              <li key={`vacio-${i}`} className="flex flex-col items-center gap-1">
                <span className="size-4" />
                <span className="h-[13px]" />
                <span className="h-6 w-full rounded-[4px] border border-dashed border-line" />
                {conMinutos ? <span className="h-[15px]" /> : null}
              </li>
            );
          const rival = equipos[x.rival_id];
          const suplente = x.es_titular === false;
          const valor = x.valor === null ? "–" : binario ? (x.valor > 0 ? "Sí" : "No") : formatNumeroCompacto(x.valor, 1);
          const titulo = [
            `${formatDiaMes(x.fecha_utc)} · ${x.es_local ? "Local" : "Visitante"} vs ${rival?.nombre ?? "—"}`,
            x.minutos !== null ? `${x.minutos} min${suplente ? " (suplente)" : x.es_titular ? " (titular)" : ""}` : null,
            `Valor: ${valor}${x.acierto === true ? " ✓" : x.acierto === false ? " ✕" : ""}`,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={`${x.partido_id}`} title={titulo} className="flex min-w-0 flex-col items-center gap-1">
              {rival ? (
                <Escudo nombre={rival.nombre} id={x.rival_id} url={rival.escudo_url} size={16} />
              ) : (
                <span className="text-[9px] leading-4 text-t3">{abreviaturaEquipo(rival)}</span>
              )}
              <span className="text-data-sm text-t3">{x.es_local ? "L" : "V"}</span>
              <span
                className={cx(
                  "flex h-6 w-full items-center justify-center gap-px rounded-[4px] text-[12px] leading-none font-semibold tabular-nums transition-colors duration-180",
                  claseCaja(x.acierto, suplente),
                )}
              >
                {valor}
                {x.acierto === true ? (
                  <IconoCheck width={9} height={9} strokeWidth={2.5} className="shrink-0" />
                ) : x.acierto === false ? (
                  <IconoCerrar width={8} height={8} strokeWidth={2.5} className="shrink-0" />
                ) : null}
              </span>
              {conMinutos ? (
                <span
                  className={cx(
                    "w-full rounded-[3px] text-center text-data-sm leading-[15px] text-info",
                    suplente && "bg-rayado-neutro",
                  )}
                >
                  {x.minutos ?? "–"}
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Leyenda compartida de la tira. */
export function LeyendaTira({ minutos = true }: { minutos?: boolean }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] leading-4 text-t3" aria-label="Leyenda de la tira">
      <li className="flex items-center gap-1.5">
        <span className="inline-flex h-3.5 items-center gap-px rounded-[3px] border border-pos/25 bg-pos-soft px-1 text-pos" aria-hidden="true">
          <IconoCheck width={8} height={8} strokeWidth={2.5} />
        </span>
        Supera
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-flex h-3.5 items-center gap-px rounded-[3px] border border-neg/25 bg-neg-soft px-1 text-neg" aria-hidden="true">
          <IconoCerrar width={7} height={7} strokeWidth={2.5} />
        </span>
        No supera
      </li>
      {minutos ? (
        <>
          <li className="flex items-center gap-1.5">
            <span className="inline-block size-3.5 rounded-[3px] border border-dashed border-line-2 bg-rayado-neutro" aria-hidden="true" />
            Suplente
          </li>
          <li className="flex items-center gap-1.5">
            <span className="text-data-sm text-info" aria-hidden="true">
              90
            </span>
            Minutos
          </li>
        </>
      ) : null}
      <li>L/V = local/visitante</li>
    </ul>
  );
}
