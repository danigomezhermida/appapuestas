import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoFichaJugador } from "@/components/ui/esqueletos";
import { FichaInteractiva } from "@/components/jugador/FichaInteractiva";
import { Avatar, Escudo, Insignia, InsigniaOnce, InsigniaTitularidad, Tarjeta } from "@/components/ui/basicos";
import { fichaJugadorCacheada } from "@/lib/data/cache";
import type { DatosFicha } from "@/lib/data/ficha";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { parsearFiltrosFicha } from "@/lib/ficha";
import { formatFechaHora, NOMBRE_POSICION } from "@/lib/format";
import { titularidadDeOnce } from "@/lib/tendencias";
import { etiquetaTemporada } from "@/lib/temporada";

export async function generateMetadata({ params }: PageProps<"/jugador/[id]">): Promise<Metadata> {
  const num = idValido((await params).id);
  const d = num ? await fichaJugadorCacheada(num) : null;
  if (!d) notFound();
  const j = d.jugador;
  const pos = j.posicion ? NOMBRE_POSICION[j.posicion].toLowerCase() : "jugador";
  return metaPagina({
    titulo: j.nombre,
    descripcion: `${j.nombre} (${pos}${d.equipo ? `, ${d.equipo.nombre}` : ""}): remates, faltas, tarjetas, goles y asistencias partido a partido, hit rate por línea y calculadora de valor. Estimaciones estadísticas, no garantías.`,
    ruta: `/jugador/${j.id}`,
  });
}

export default function JugadorPage({ params, searchParams }: PageProps<"/jugador/[id]">) {
  return (
    <Suspense fallback={<EsqueletoFichaJugador />}>
      <Ficha params={params} searchParams={searchParams} />
    </Suspense>
  );
}


async function Ficha({
  params,
  searchParams,
}: {
  params: PageProps<"/jugador/[id]">["params"];
  searchParams: PageProps<"/jugador/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const num = idValido(id);
  if (!num) notFound();
  const datos = await fichaJugadorCacheada(num);
  if (!datos) notFound();
  const inicial = parsearFiltrosFicha(sp);
  return (
    <>
      <Cabecera d={datos} />
      <FichaInteractiva datos={datos} inicial={inicial} />
    </>
  );
}

function Cabecera({ d }: { d: DatosFicha }) {
  const { jugador: j, proximo: p } = d;
  const titularidad = p?.once ? titularidadDeOnce(p.once) : null;
  return (
    <Tarjeta className="mb-4 overflow-hidden" as="section">
      <div className="flex items-start gap-4 p-4 sm:p-5">
        <Avatar nombre={j.nombre} url={j.foto_url} id={j.id} size={64} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold tracking-tight text-texto sm:text-2xl">{j.nombre}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-texto-2">
            {d.equipo ? (
              <Link href={`/equipo/${d.equipo.id}`} className="-my-2 inline-flex min-h-10 items-center gap-1.5 font-medium text-texto hover:text-acento lg:my-0 lg:min-h-0">
                <Escudo nombre={d.equipo.nombre} id={d.equipo.id} url={d.equipo.escudo_url} size={18} />
                {d.equipo.nombre}
              </Link>
            ) : (
              <span>Sin equipo</span>
            )}
            {j.posicion ? <Insignia>{NOMBRE_POSICION[j.posicion]}</Insignia> : null}
            {j.dorsal ? (
              <Insignia>
                <span className="num">#{j.dorsal}</span>
              </Insignia>
            ) : null}
            {d.liga ? <span className="text-xs text-texto-3">{d.liga.nombre} · {etiquetaTemporada(d.temporadaActual)}</span> : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-borde bg-superficie-2/50 px-4 py-3 text-sm sm:px-5">
        <span className="text-xs font-medium text-texto-3">Próximo partido</span>
        {p ? (
          <>
            <Link
              href={`/partido/${p.partido_id}`}
              className="-my-2 inline-flex min-h-10 min-w-0 items-center gap-2 font-medium text-texto hover:text-acento lg:my-0 lg:min-h-0"
            >
              <Escudo nombre={p.local.nombre} id={p.local.id} url={p.local.escudo_url} size={18} />
              <span className="truncate">
                {p.local.nombre} – {p.visitante.nombre}
              </span>
              <Escudo nombre={p.visitante.nombre} id={p.visitante.id} url={p.visitante.escudo_url} size={18} />
            </Link>
            <span className="num text-xs text-texto-3">
              {formatFechaHora(p.fecha_utc)} · {p.es_local ? "en casa" : "fuera"}
              {p.jornada ? ` · J${p.jornada}` : ""}
            </span>
            <span className="flex items-center gap-1.5">
              {p.once ? (
                <InsigniaTitularidad estado={titularidad} />
              ) : (
                <InsigniaOnce tipo={p.tipo_once} />
              )}
              {p.once ? (
                <span className="text-xs text-texto-3">{p.once.tipo === "oficial" ? "Once oficial" : "Once previsto"}</span>
              ) : p.tipo_once !== "ninguno" ? (
                <span className="text-xs text-texto-3">No aparece en el once</span>
              ) : null}
            </span>
          </>
        ) : (
          <span className="text-texto-2">Sin partido programado</span>
        )}
      </div>
    </Tarjeta>
  );
}
