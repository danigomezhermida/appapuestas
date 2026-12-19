/**
 * Cabecera de la ficha de partido (DISENO §3.4): liga · jornada · fecha; escudos + nombres;
 * marcador (y descanso) u hora; árbitro (enlace); badge de once. Componente de servidor.
 */
import Link from "next/link";
import { Badge, Escudo, InsigniaOnce, cx } from "@/components/ui";
import { IconoChevron, IconoSilbato } from "@/components/ui/Iconos";
import type { DatosPartido } from "@/lib/data/partido";
import { formatFechaCorta, formatFechaLarga, formatHora } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";

type Partido = DatosPartido["partido"];

function EstadoBadge({ p }: { p: Partido }) {
  switch (p.estado) {
    case "en_juego":
      return (
        <Badge variante="neg" punto pulso>
          En juego
        </Badge>
      );
    case "finalizado":
      return <Badge variante="suplente">Final</Badge>;
    case "aplazado":
      return <Badge variante="warn">Aplazado</Badge>;
    case "cancelado":
      return <Badge variante="neutral">Cancelado</Badge>;
    default:
      return <InsigniaOnce tipo={p.tipo_once} />;
  }
}

function Equipo({ equipo, lado }: { equipo: Partido["local"]; lado: "local" | "visitante" }) {
  const Titulo = lado === "local" ? "h1" : "p";
  return (
    <Link
      href={`/equipo/${equipo.id}`}
      className="group flex min-w-0 flex-col items-center gap-2.5 rounded-panel px-1 py-1 text-center transition-colors duration-120 lg:gap-3"
    >
      <span className="lg:hidden">
        <Escudo nombre={equipo.nombre} id={equipo.id} url={equipo.escudo_url} size={48} />
      </span>
      <span className="hidden lg:block">
        <Escudo nombre={equipo.nombre} id={equipo.id} url={equipo.escudo_url} size={64} />
      </span>
      <Titulo className="line-clamp-2 text-body font-semibold text-t1 group-hover:underline group-hover:decoration-line-2 group-hover:underline-offset-4 sm:text-heading lg:text-title">
        {equipo.nombre}
      </Titulo>
      <span className="inline-flex items-center gap-1.5 text-label text-t3">
        <span aria-hidden="true" className={cx("size-2 rounded-[2px]", lado === "local" ? "bg-local" : "bg-visit")} />
        {lado === "local" ? "Local" : "Visitante"}
      </span>
    </Link>
  );
}

export function CabeceraPartido({ d }: { d: DatosPartido }) {
  const p = d.partido;
  const conMarcador = (p.estado === "finalizado" || p.estado === "en_juego") && p.goles_local !== null && p.goles_visitante !== null;
  const descanso = p.goles_local_1p !== null && p.goles_visitante_1p !== null;
  const lider = conMarcador ? Math.sign((p.goles_local ?? 0) - (p.goles_visitante ?? 0)) : 0;

  return (
    <header className="rounded-panel border border-line bg-s1 shadow-xs">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-5">
        <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-small text-t3">
          <span className="font-medium text-t2">{p.liga.nombre}</span>
          {p.jornada ? (
            <>
              <span aria-hidden="true">·</span>
              <span data-num>Jornada {p.jornada}</span>
            </>
          ) : null}
          <span aria-hidden="true" className="hidden sm:inline">
            ·
          </span>
          <span data-num className="hidden sm:inline">
            {etiquetaTemporada(p.temporada)}
          </span>
        </p>
        <div className="ml-auto shrink-0">
          <EstadoBadge p={p} />
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-2 px-3 pt-5 pb-4 sm:gap-6 lg:px-8 lg:pt-7 lg:pb-6">
        <Equipo equipo={p.local} lado="local" />
        <div className="flex min-w-[6.5rem] flex-col items-center pt-2.5 text-center lg:min-w-[10rem] lg:pt-4">
          {conMarcador ? (
            <>
              <p className="flex items-baseline gap-2 text-data-hero text-t1 lg:text-[44px] lg:leading-[48px]" data-num>
                <span className={cx(lider < 0 && "text-t2")}>{p.goles_local}</span>
                <span className="text-t3" aria-label="a">
                  –
                </span>
                <span className={cx(lider > 0 && "text-t2")}>{p.goles_visitante}</span>
              </p>
              <p className="mt-1.5 text-small text-t3" data-num>
                {p.estado === "en_juego" ? "En juego" : "Final"}
                {descanso ? ` · Desc. ${p.goles_local_1p}–${p.goles_visitante_1p}` : ""}
              </p>
            </>
          ) : (
            <>
              <p className="text-data-hero text-t1 lg:text-[44px] lg:leading-[48px]" data-num>
                {p.estado === "en_juego" ? "–" : formatHora(p.fecha_utc)}
              </p>
              <p className="mt-1.5 text-small text-t3 first-letter:uppercase">
                <span className="lg:hidden">{formatFechaCorta(p.fecha_utc)}</span>
                <span className="hidden lg:inline">{formatFechaLarga(p.fecha_utc)}</span>
              </p>
            </>
          )}
          {conMarcador ? (
            <p className="mt-0.5 hidden text-small text-t3 first-letter:uppercase lg:block">{formatFechaLarga(p.fecha_utc)}</p>
          ) : null}
        </div>
        <Equipo equipo={p.visitante} lado="visitante" />
      </div>

      <div className="flex items-center justify-center border-t border-line px-4 py-1 text-small lg:py-1.5">
        {p.arbitro ? (
          <Link
            href={`/arbitro/${p.arbitro.id}`}
            className="group inline-flex min-h-11 items-center gap-2 rounded-ctl px-2 text-t2 transition-colors duration-120 hover:text-t1 lg:min-h-9"
          >
            <IconoSilbato width={16} height={16} className="text-t3" />
            <span className="text-t3">Árbitro</span>
            <span className="font-medium text-t1">{p.arbitro.nombre}</span>
            <IconoChevron width={14} height={14} className="text-t3 transition-transform duration-120 group-hover:translate-x-0.5" />
          </Link>
        ) : (
          <span className="inline-flex min-h-11 items-center gap-2 text-t3 lg:min-h-9">
            <IconoSilbato width={16} height={16} />
            Árbitro sin designar
          </span>
        )}
      </div>
    </header>
  );
}
