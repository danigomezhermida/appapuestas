import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Badge } from "@/components/ui";
import { EsqueletoFichaJugador } from "@/components/ui/esqueletos";
import { CabeceraFicha } from "@/components/jugador/CabeceraFicha";
import { FichaInteractiva } from "@/components/jugador/FichaInteractiva";
import { Avatar, Escudo } from "@/components/ui/basicos";
import { fichaJugadorCacheada } from "@/lib/data/cache";
import type { DatosFicha, ProximoFicha } from "@/lib/data/ficha";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { parsearFiltrosFicha } from "@/lib/ficha";
import { NOMBRE_POSICION } from "@/lib/format";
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

/** Badge de once del próximo partido: Once oficial · Previsto · Duda · Suplente. */
function badgeOnce(p: ProximoFicha): ReactNode {
  const o = p.once;
  if (o) {
    if (o.tipo === "oficial") return o.es_titular ? <Badge variante="oficial">Once oficial</Badge> : <Badge variante="suplente">Suplente</Badge>;
    return o.es_titular ? (
      <Badge variante="previsto" title="Titular en el once previsto (puede cambiar)">
        Previsto
      </Badge>
    ) : (
      <Badge variante="duda" title="Suplente en el once previsto">
        Duda
      </Badge>
    );
  }
  if (p.tipo_once === "oficial") return <Badge variante="suplente">Fuera del once</Badge>;
  if (p.tipo_once === "previsto")
    return (
      <Badge variante="duda" title="No aparece en el once previsto">
        Duda
      </Badge>
    );
  return null;
}

function Separador() {
  return (
    <span aria-hidden="true" className="text-t3">
      ·
    </span>
  );
}

function Cabecera({ d }: { d: DatosFicha }) {
  const { jugador: j, proximo: p } = d;
  return (
    <CabeceraFicha
      nombre={j.nombre}
      visual={
        <>
          <span className="lg:hidden">
            <Avatar nombre={j.nombre} url={j.foto_url} id={j.id} size={52} />
          </span>
          <span className="hidden lg:inline-flex">
            <Avatar nombre={j.nombre} url={j.foto_url} id={j.id} size={64} />
          </span>
        </>
      }
      visualCompacto={<Avatar nombre={j.nombre} url={j.foto_url} id={j.id} size={28} />}
      meta={
        <>
          {d.equipo ? (
            <Link
              href={`/equipo/${d.equipo.id}`}
              className="-my-2 inline-flex min-h-11 items-center gap-1.5 font-medium text-t1 transition-colors hover:text-pos lg:my-0 lg:min-h-0"
            >
              <Escudo nombre={d.equipo.nombre} id={d.equipo.id} url={d.equipo.escudo_url} size={16} />
              {d.equipo.nombre}
            </Link>
          ) : (
            <span>Sin equipo</span>
          )}
          {j.posicion ? (
            <>
              <Separador />
              <span>{NOMBRE_POSICION[j.posicion]}</span>
            </>
          ) : null}
          {j.dorsal ? (
            <>
              <Separador />
              <span className="tabular-nums">#{j.dorsal}</span>
            </>
          ) : null}
          {d.liga ? (
            <span className="hidden items-center gap-x-2 sm:inline-flex">
              <Separador />
              <span className="text-t3">
                {d.liga.nombre} <span className="tabular-nums">{etiquetaTemporada(d.temporadaActual)}</span>
              </span>
            </span>
          ) : null}
        </>
      }
      proximo={
        p
          ? {
              partido_id: p.partido_id,
              rival: p.rival,
              es_local: p.es_local,
              fecha_utc: p.fecha_utc,
              jornada: p.jornada,
              badge: badgeOnce(p),
            }
          : null
      }
      reciente={{
        clave: `jugador-${j.id}`,
        titulo: j.nombre,
        detalle: [d.equipo?.nombre, j.posicion ? NOMBRE_POSICION[j.posicion] : null].filter(Boolean).join(" · "),
        href: `/jugador/${j.id}`,
        visual: { tipo: "jugador", id: j.id, nombre: j.nombre, foto_url: j.foto_url },
      }}
    />
  );
}
