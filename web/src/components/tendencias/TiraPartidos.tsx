/**
 * Tira visual de los últimos partidos (más antiguo → más reciente): L/V, rival, valor
 * coloreado por acierto, minutos y titular (relleno) vs suplente (borde discontinuo + rayado).
 * Componente sin estado: sirve en servidor y cliente.
 */
import type { ItemTira } from "@/lib/engine/ventanas";
import { abreviaturaEquipo, formatDiaMes, formatNumeroCompacto } from "@/lib/format";
import { cx } from "@/components/ui/basicos";

export interface EquipoNombre {
  nombre: string;
  nombre_corto: string | null;
}

function claseCaja(acierto: boolean | null, titular: boolean | null): string {
  const suplente = titular === false;
  if (acierto === true)
    return suplente ? "border border-dashed border-verde/80 bg-rayado-verde text-verde" : "border border-verde/40 bg-verde/20 text-verde";
  if (acierto === false)
    return suplente ? "border border-dashed border-rojo/80 bg-rayado-rojo text-rojo" : "border border-rojo/35 bg-rojo/15 text-rojo";
  return suplente ? "border border-dashed border-borde-fuerte text-texto-3" : "border border-borde-fuerte bg-superficie-3 text-texto-3";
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
  return (
    <div>
      <p className="sr-only">
        Últimos {items.length} partidos ({descripcion}): {aciertos} de {conDato} por encima de la línea.
      </p>
      <ol className="grid gap-1" style={{ gridTemplateColumns: `repeat(${huecos}, minmax(0, 1fr))` }} aria-hidden="true">
        {Array.from({ length: huecos }, (_, i) => {
          const x = items[i - (huecos - items.length)];
          if (!x) return <li key={`vacio-${i}`} className="h-[58px] rounded-md border border-dashed border-borde/60" />;
          const rival = equipos[x.rival_id];
          const valor = x.valor === null ? "–" : binario ? (x.valor > 0 ? "Sí" : "No") : formatNumeroCompacto(x.valor, 1);
          const titulo = [
            `${formatDiaMes(x.fecha_utc)} · ${x.es_local ? "Local" : "Visitante"} vs ${rival?.nombre ?? "—"}`,
            x.minutos !== null ? `${x.minutos} min${x.es_titular === false ? " (suplente)" : x.es_titular ? " (titular)" : ""}` : null,
            `Valor: ${valor}`,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={`${x.partido_id}`} title={titulo} className="flex min-w-0 flex-col items-center gap-0.5">
              <span className="text-[9px] leading-3 font-medium text-texto-3">{x.es_local ? "L" : "V"}</span>
              <span
                className={cx(
                  "num flex h-6 w-full items-center justify-center rounded-[5px] text-[11px] font-semibold",
                  claseCaja(x.acierto, x.es_titular),
                )}
              >
                {valor}
              </span>
              <span className="w-full truncate text-center text-[9px] leading-3 text-texto-3">{abreviaturaEquipo(rival)}</span>
              {x.minutos !== null ? (
                <span className={cx("num text-[9px] leading-3", x.es_titular === false ? "text-aviso/90" : "text-texto-3")}>
                  {x.minutos}&apos;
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
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-texto-3" aria-label="Leyenda de la tira">
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border border-verde/40 bg-verde/20" aria-hidden="true" /> Supera la línea
      </li>
      <li className="flex items-center gap-1.5">
        <span className="inline-block size-3 rounded-[3px] border border-rojo/35 bg-rojo/15" aria-hidden="true" /> No la supera
      </li>
      {minutos ? (
        <li className="flex items-center gap-1.5">
          <span className="bg-rayado-neutro inline-block size-3 rounded-[3px] border border-dashed border-texto-3" aria-hidden="true" />{" "}
          Suplente (rayado)
        </li>
      ) : null}
      <li>L/V = local/visitante{minutos ? " · minutos jugados" : ""}</li>
    </ul>
  );
}
