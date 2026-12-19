import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoArbitro } from "@/components/ui/esqueletos";
import { ListaPartidosArbitro, MediasArbitro } from "@/components/arbitro/PanelArbitro";
import { Panel, Stat, cx } from "@/components/ui";
import { IconoAviso, IconoSilbato } from "@/components/ui/Iconos";
import { perfilArbitroCacheado } from "@/lib/data/cache";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { formatNumero, formatPct } from "@/lib/format";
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
  const totalAmarillas = partidos.reduce((a, p) => a + p.amarillas, 0);
  const totalRojas = partidos.reduce((a, p) => a + p.rojas, 0);
  const totalPenaltis = partidos.reduce((a, p) => a + p.penaltis, 0);
  const conRoja = partidos.filter((p) => p.rojas > 0).length;
  const anterior = temporada !== actual;

  return (
    <div className="space-y-4 lg:space-y-5">
      <header className="rounded-panel border border-line bg-s1 p-4 shadow-xs lg:p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3 lg:gap-4">
            <span
              aria-hidden="true"
              className="flex size-12 shrink-0 items-center justify-center rounded-full border border-line bg-s2 text-t2 lg:size-14"
            >
              <IconoSilbato width={24} height={24} />
            </span>
            <div className="min-w-0">
              <p className="text-label text-t3">Árbitro</p>
              <h1 className="truncate text-title text-t1 lg:text-display">{arbitro.nombre}</h1>
              <p className="mt-0.5 truncate text-small text-t2">
                {[arbitro.pais, liga?.nombre].filter(Boolean).join(" · ") || "Sin partidos registrados"}
              </p>
            </div>
          </div>
          <nav aria-label="Temporada" className="flex w-full rounded-ctl bg-s3 p-0.5 sm:w-auto">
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
                    "flex h-10 flex-1 items-center justify-center rounded-[5px] border px-3 text-small font-medium whitespace-nowrap transition-colors duration-120 sm:flex-none lg:h-8",
                    activa ? "border-line-2 bg-s1 text-t1 shadow-xs" : "border-transparent text-t2 hover:text-t1",
                  )}
                >
                  <span data-num>
                    {t === actual ? "Actual" : "Anterior"} · {etiquetaTemporada(t)}
                  </span>
                </Link>
              );
            })}
          </nav>
        </div>
        {anterior ? (
          <p className="mt-4 flex items-center gap-2 rounded-ctl bg-warn-soft px-3 py-2 text-small text-warn">
            <IconoAviso width={16} height={16} className="shrink-0" />
            <span>
              Temporada {etiquetaTemporada(temporada)} (anterior). No se mezcla con la actual.
            </span>
          </p>
        ) : null}
      </header>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-5">
        <div className="space-y-4 lg:space-y-5">
          <Panel titulo="Medias vs la liga" subtitulo="Por partido, ambos equipos">
            <MediasArbitro temporada={temporada} datos={datos} liga={mediasLiga} ligaNombre={liga?.nombre} />
          </Panel>
          {partidos.length ? (
            <Panel titulo="Totales de la temporada">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-4 lg:grid-cols-2">
                <Stat etiqueta="Amarillas" valor={totalAmarillas} tamano="lg" sub={`${partidos.length} PJ`} />
                <Stat etiqueta="Rojas" valor={totalRojas} tamano="lg" sub={`En ${conRoja} partidos`} />
                <Stat etiqueta="Penaltis" valor={totalPenaltis} tamano="lg" sub={`${formatNumero(totalPenaltis / partidos.length, 2)} por partido`} />
                <Stat etiqueta="Partidos con roja" valor={formatPct(conRoja / partidos.length, 0)} tamano="lg" sub={`${conRoja} de ${partidos.length}`} />
              </dl>
            </Panel>
          ) : null}
        </div>
        <Panel
          titulo={
            <>
              Partidos pitados <span className="font-normal text-t3" data-num>· {etiquetaTemporada(temporada)} · {partidos.length}</span>
            </>
          }
          subtitulo="Faltas, tarjetas y penaltis de ambos equipos; en negrita, por encima de la media de la liga"
          relleno={false}
          cuerpoClassName="px-4 pb-2 lg:px-5"
        >
          <ListaPartidosArbitro partidos={partidos} liga={mediasLiga} />
        </Panel>
      </div>
    </div>
  );
}
