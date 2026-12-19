/**
 * Fila de partido de la Jornada (DISENO §3.1), ~76 px:
 *
 *   18:30  [esc] Saltmere County      1,3  4,9  2,1   ›
 *          [esc] Galebridge W.        1,1  5,2  2,4
 *          Previsto · Árb. S. Lundie (4,4 ▮/p)
 *
 * Toda la fila es un enlace a la ficha del partido. Sin estado: componente de servidor.
 */
import Link from "next/link";
import { Badge, cx, Escudo, InsigniaOnce } from "@/components/ui";
import { IconoChevron } from "@/components/ui/Iconos";
import type { PartidoDetalle } from "@/lib/data";
import { formatHora, formatNumero } from "@/lib/format";
import { COLUMNAS_PREVIA, ganador, minutoEnJuego, nombreCortoPersona, type LadoPrevia } from "./util";

/** Rejilla compartida por la cabecera del grupo y las filas (las columnas de datos se alinean). */
export const REJILLA_FILA =
  "grid grid-cols-[2.75rem_minmax(0,1fr)_repeat(3,2.5rem)] gap-x-1.5 sm:grid-cols-[3.25rem_minmax(0,1fr)_repeat(3,4rem)_1rem] sm:gap-x-3";

/** Tarjeta amarilla dibujada (glifo de dato, no emoji). */
export function GlifoAmarilla({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cx("inline-block h-[10px] w-[7px] shrink-0 rounded-[1.5px] bg-warn claro:bg-[#EAB308] claro:ring-1 claro:ring-black/15 claro:ring-inset", className)} />;
}

function Estado({ p, ahora }: { p: PartidoDetalle; ahora: number }) {
  const marcador =
    p.goles_local !== null && p.goles_visitante !== null ? (
      <span className="text-data-md whitespace-nowrap text-t1">
        {p.goles_local}
        <span className="px-px text-t3">–</span>
        {p.goles_visitante}
      </span>
    ) : null;
  if (p.estado === "finalizado") {
    return (
      <>
        {marcador ?? <span className="text-data-md text-t3">–</span>}
        <span className="text-label text-t3">Final</span>
      </>
    );
  }
  if (p.estado === "en_juego") {
    const min = minutoEnJuego(p.fecha_utc, ahora);
    // Sin marcador en la fuente: el minuto ocupa el lugar de la hora.
    if (!marcador) return <span className="text-data-md whitespace-nowrap text-neg">{min === "Descanso" ? "Desc." : (min ?? "Vivo")}</span>;
    return (
      <>
        {marcador}
        <span className="text-data-sm whitespace-nowrap text-neg">{min === "Descanso" ? "Desc." : (min ?? "Vivo")}</span>
      </>
    );
  }
  const hora = <span className={cx("text-data-md", p.estado === "programado" ? "text-t1" : "text-t3 line-through")}>{formatHora(p.fecha_utc)}</span>;
  return hora;
}

function Equipo({ e, lado, resultado, previa, rival, rol }: { e: PartidoDetalle["local"]; lado: "local" | "visitante"; resultado: ReturnType<typeof ganador>; previa: LadoPrevia | null; rival: LadoPrevia | null; rol: string }) {
  const pierde = resultado !== null && resultado !== "empate" && resultado !== lado;
  return (
    <>
      <p className="col-start-2 flex h-[22px] min-w-0 items-center gap-2">
        <Escudo nombre={e.nombre} id={e.id} url={e.escudo_url} size={20} />
        <span className={cx("truncate text-body", pierde ? "text-t2" : "font-medium text-t1", resultado === lado && "font-semibold")}>{e.nombre}</span>
      </p>
      {COLUMNAS_PREVIA.map((c) => {
        const v = previa?.valores[c.clave] ?? null;
        const r = rival?.valores[c.clave] ?? null;
        // El mayor de los dos lados se lee primero (t1); sin color: no es acierto ni fallo.
        const mayor = v !== null && r !== null && v > r + 1e-9;
        return (
          <span key={c.clave} data-num className={cx("flex h-[22px] items-center justify-end text-body", mayor ? "font-medium text-t1" : "text-t2")}>
            <span className="sr-only">
              {c.larga} ({rol}):{" "}
            </span>
            {formatNumero(v, 1)}
          </span>
        );
      })}
    </>
  );
}

export function FilaPartido({
  p,
  local,
  visitante,
  arbitroAmarillas,
  ahora,
}: {
  p: PartidoDetalle;
  local: LadoPrevia | null;
  visitante: LadoPrevia | null;
  /** Amarillas por partido del árbitro esta temporada (null si no hay muestra). */
  arbitroAmarillas: number | null;
  ahora: number;
}) {
  const res = ganador(p);
  const min = p.estado === "en_juego" ? minutoEnJuego(p.fecha_utc, ahora) : null;
  const titulo = `${p.local.nombre} – ${p.visitante.nombre}`;
  return (
    <Link
      href={`/partido/${p.id}`}
      title={`Ficha del partido ${titulo}`}
      className={cx(
        REJILLA_FILA,
        "group/fila relative items-center gap-y-0.5 px-4 py-2.5 transition-colors duration-120 hover:bg-s2 focus-visible:bg-s2 focus-visible:outline-offset-[-2px]",
      )}
    >
      <div className="row-span-2 flex flex-col items-start justify-center gap-1 self-center">
        <Estado p={p} ahora={ahora} />
      </div>
      <Equipo e={p.local} lado="local" resultado={res} previa={local} rival={visitante} rol="local en casa" />
      <span aria-hidden="true" className="col-start-6 row-span-2 row-start-1 hidden items-center justify-end text-t3 transition-colors group-hover/fila:text-t1 sm:flex">
        <IconoChevron width={16} height={16} />
      </span>
      <Equipo e={p.visitante} lado="visitante" resultado={res} previa={visitante} rival={local} rol="visitante fuera" />
      <div className="col-span-full col-start-2 mt-0.5 flex min-w-0 items-center gap-x-2 text-small text-t3">
        {p.estado === "en_juego" ? (
          <Badge variante="neg" punto pulso title="Partido en juego (minuto aproximado)">
            En juego{min && min !== "Descanso" ? ` ${min}` : min === "Descanso" ? " · Descanso" : ""}
          </Badge>
        ) : p.estado === "aplazado" ? (
          <Badge variante="warn">Aplazado</Badge>
        ) : p.estado === "cancelado" ? (
          <Badge variante="warn">Cancelado</Badge>
        ) : p.estado === "programado" && p.tipo_once !== "ninguno" ? (
          <InsigniaOnce tipo={p.tipo_once} />
        ) : null}
        <span className="flex min-w-0 items-center gap-1 truncate">
          {p.arbitro ? (
            <>
              <span className="truncate">Árb. {nombreCortoPersona(p.arbitro.nombre)}</span>
              {arbitroAmarillas !== null ? (
                <span className="flex shrink-0 items-center" title="Amarillas por partido del árbitro esta temporada">
                  <span data-num>({formatNumero(arbitroAmarillas, 1)}</span>
                  <GlifoAmarilla className="mr-0.5 ml-1" />
                  <span>/p)</span>
                  <span className="sr-only">amarillas por partido</span>
                </span>
              ) : null}
            </>
          ) : (
            <span className="truncate">Árbitro sin designar</span>
          )}
        </span>
        {p.jornada ? (
          <span data-num className="ml-auto hidden shrink-0 sm:inline">
            J{p.jornada}
          </span>
        ) : null}
      </div>
    </Link>
  );
}
