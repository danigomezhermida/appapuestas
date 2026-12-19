import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoArbitro } from "@/components/ui/esqueletos";
import { ListaPartidosArbitro, MediasArbitro } from "@/components/arbitro/PanelArbitro";
import { cx, Tarjeta } from "@/components/ui/basicos";
import { perfilArbitroCacheado } from "@/lib/data/cache";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { formatNumero } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";

export async function generateMetadata({ params }: PageProps<"/arbitro/[id]">): Promise<Metadata> {
  const num = idValido((await params).id);
  const d = num ? await perfilArbitroCacheado(num, null) : null;
  if (!d) notFound();
  const a = d.arbitro;
  return metaPagina({
    titulo: `Árbitro ${a.nombre}`,
    descripcion: `${a.nombre}${d.liga ? ` (${d.liga.nombre})` : ""}: faltas, amarillas, rojas y penaltis por partido comparados con la media de la liga, y partidos pitados.`,
    ruta: `/arbitro/${a.id}`,
  });
}

export default function ArbitroPage({ params, searchParams }: PageProps<"/arbitro/[id]">) {
  return (
    <Suspense fallback={<EsqueletoArbitro />}>
      <Perfil params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Perfil({
  params,
  searchParams,
}: {
  params: PageProps<"/arbitro/[id]">["params"];
  searchParams: PageProps<"/arbitro/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const num = idValido(id);
  if (!num) notFound();
  const perfil = await perfilArbitroCacheado(num, typeof sp.temporada === "string" ? sp.temporada : null);
  if (!perfil) notFound();
  const { arbitro, liga, actual, temporadas, temporada, datos, mediasLiga, partidos } = perfil;
  const totalTarjetas = partidos.reduce((a, p) => a + p.amarillas + p.rojas, 0);
  const totalPenaltis = partidos.reduce((a, p) => a + p.penaltis, 0);
  const conRoja = partidos.filter((p) => p.rojas > 0).length;

  return (
    <>
      <Tarjeta className="mb-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-texto-3">Árbitro</p>
            <h1 className="truncate text-xl font-semibold tracking-tight text-texto sm:text-2xl">{arbitro.nombre}</h1>
            <p className="mt-0.5 text-sm text-texto-2">
              {[arbitro.pais, liga?.nombre].filter(Boolean).join(" · ") || "Sin partidos registrados"}
            </p>
          </div>
          <nav aria-label="Temporada" className="flex w-fit gap-1 rounded-lg border border-borde bg-superficie p-0.5">
            {temporadas.map((t) => {
              const activa = t === temporada;
              return (
                <Link
                  key={t}
                  href={t === actual ? `/arbitro/${num}` : `/arbitro/${num}?temporada=${t}`}
                  aria-current={activa ? "page" : undefined}
                  replace
                  scroll={false}
                  className={cx(
                    "flex h-10 lg:h-7 items-center rounded-md px-2.5 text-xs font-medium transition-colors",
                    activa ? "bg-superficie-3 text-texto shadow-sm" : "text-texto-2 hover:text-texto",
                  )}
                >
                  {t === actual ? `Actual (${etiquetaTemporada(t)})` : `Anterior (${etiquetaTemporada(t)})`}
                </Link>
              );
            })}
          </nav>
        </div>
        {temporada !== actual ? (
          <p className="mt-3 rounded-lg border border-aviso/30 bg-aviso/10 px-3 py-2 text-xs text-aviso">
            Estás viendo la <strong className="font-semibold">temporada anterior ({etiquetaTemporada(temporada)})</strong>; no se mezcla con
            la actual.
          </p>
        ) : null}
      </Tarjeta>

      <Tarjeta className="mb-4 p-4">
        <h2 className="mb-3 text-sm font-semibold text-texto">Medias por partido vs la liga</h2>
        <MediasArbitro temporada={temporada} datos={datos} liga={mediasLiga} ligaNombre={liga?.nombre} />
        {partidos.length ? (
          <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-texto-3">
            <div className="flex gap-1">
              <dt>Tarjetas totales:</dt>
              <dd className="num font-medium text-texto-2">{totalTarjetas}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Penaltis señalados:</dt>
              <dd className="num font-medium text-texto-2">{totalPenaltis}</dd>
            </div>
            <div className="flex gap-1">
              <dt>Partidos con roja:</dt>
              <dd className="num font-medium text-texto-2">
                {conRoja} ({formatNumero((conRoja / partidos.length) * 100, 0)} %)
              </dd>
            </div>
          </dl>
        ) : null}
      </Tarjeta>

      <Tarjeta className="p-4">
        <h2 className="mb-2 text-sm font-semibold text-texto">
          Partidos pitados · {etiquetaTemporada(temporada)} <span className="num font-normal text-texto-3">({partidos.length})</span>
        </h2>
        <ListaPartidosArbitro partidos={partidos} />
      </Tarjeta>
    </>
  );
}
