import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoPartido } from "@/components/ui/esqueletos";
import { ListaPartidosArbitro, MediasArbitro } from "@/components/arbitro/PanelArbitro";
import { BarrasEnfrentadas } from "@/components/partido/BarrasEnfrentadas";
import { CabeceraPartido } from "@/components/partido/CabeceraPartido";
import { CalculadorasPartido } from "@/components/partido/CalculadorasPartido";
import { ComparativaEquipos, type DatosVistaComparativa } from "@/components/partido/ComparativaEquipos";
import { PestanasPartido } from "@/components/partido/PestanasPartido";
import { TablaJugadoresPartido } from "@/components/partido/TablaJugadoresPartido";
import { LeyendaXG, TendenciaXG } from "@/components/partido/TendenciaXG";
import { EmptyState, Panel } from "@/components/ui";
import { IconoChevron, IconoSilbato } from "@/components/ui/Iconos";
import type { PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import { fichaPartidoCacheada } from "@/lib/data/cache";
import type { DatosPartido } from "@/lib/data/partido";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { comparativaEquipos, metricasDelPartido, tendenciaXG } from "@/lib/partido";
import { etiquetaTemporada } from "@/lib/temporada";
import type { VLigaMedias } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/partido/[id]">): Promise<Metadata> {
  const num = idValido((await params).id);
  const d = num ? await fichaPartidoCacheada(num) : null;
  if (!d) notFound();
  const p = d.partido;
  const cruce = `${p.local.nombre} – ${p.visitante.nombre}`;
  return metaPagina({
    titulo: cruce,
    descripcion: `${cruce} (${p.liga.nombre}${p.jornada ? `, jornada ${p.jornada}` : ""}): comparativa local en casa vs visitante fuera, tendencia de xG, jugadores del partido y árbitro. Estimaciones estadísticas, no garantías.`,
    ruta: `/partido/${p.id}`,
  });
}

export default function PartidoPage({ params, searchParams }: PageProps<"/partido/[id]">) {
  return (
    <Suspense fallback={<EsqueletoPartido />}>
      <Ficha params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Ficha({
  params,
  searchParams,
}: {
  params: PageProps<"/partido/[id]">["params"];
  searchParams: PageProps<"/partido/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const num = idValido(id);
  if (!num) notFound();
  const d = await fichaPartidoCacheada(num);
  if (!d) notFound();
  const tab = typeof sp.tab === "string" ? sp.tab : null;
  const p = d.partido;
  const partidoCalc: PartidoCalculadora = {
    id: p.id,
    titulo: `${p.local.nombre} – ${p.visitante.nombre}`,
    fecha_utc: p.fecha_utc,
    liga_id: p.liga_id,
    empezado: d.empezado,
  };
  const totalLocal = d.tempLocal.find((v) => v.condicion === "total") ?? null;
  const totalVisitante = d.tempVisitante.find((v) => v.condicion === "total") ?? null;
  const ligaTotal = d.ligaMedias.find((m) => m.condicion === "total") ?? null;

  return (
    <div className="space-y-4 lg:space-y-5">
      <CabeceraPartido d={d} />
      <PestanasPartido
        inicial={tab}
        pestanas={[
          { clave: "equipos", etiqueta: "Equipos", contenido: <PanelEquipos d={d} partido={partidoCalc} /> },
          {
            clave: "jugadores",
            etiqueta: "Jugadores",
            contador: d.jugadores.length,
            contenido: (
              <TablaJugadoresPartido
                partido={partidoCalc}
                ligaId={p.liga_id}
                temporada={d.temporada}
                local={d.local}
                visitante={d.visitante}
                jugadores={d.jugadores}
                origenOnce={d.origenOnce}
                filasJugador={d.filasJugador}
                filasAnteriorJugador={d.filasAnteriorJugador}
                filasReales={d.filasReales}
                prior={d.prior}
                ligaTotal={ligaTotal}
                totalLocal={totalLocal}
                totalVisitante={totalVisitante}
                antesDe={d.empezado ? p.fecha_utc : null}
                finalizado={d.finalizado && Object.keys(d.filasReales).length > 0}
              />
            ),
          },
          { clave: "arbitro", etiqueta: "Árbitro", contenido: <PanelArbitro d={d} /> },
        ]}
      />
    </div>
  );
}

/** Medias de liga «total» usadas como referencia en ambos lados (vista Temporada completa). */
function ligaComoTotal(ligaMedias: readonly VLigaMedias[]): VLigaMedias[] {
  const t = ligaMedias.find((m) => m.condicion === "total");
  return t ? [{ ...t, condicion: "local" }, { ...t, condicion: "visitante" }] : [];
}

function PanelEquipos({ d, partido }: { d: DatosPartido; partido: PartidoCalculadora }) {
  const loc = d.tempLocal.find((v) => v.condicion === "local") ?? null;
  const vis = d.tempVisitante.find((v) => v.condicion === "visitante") ?? null;
  const totL = d.tempLocal.find((v) => v.condicion === "total") ?? null;
  const totV = d.tempVisitante.find((v) => v.condicion === "total") ?? null;
  const condicion: DatosVistaComparativa = {
    grupos: comparativaEquipos(loc, vis, d.ligaMedias),
    partidosLocal: loc?.partidos ?? 0,
    partidosVisitante: vis?.partidos ?? 0,
  };
  const temporada: DatosVistaComparativa = {
    grupos: comparativaEquipos(totL, totV, ligaComoTotal(d.ligaMedias)),
    partidosLocal: totL?.partidos ?? 0,
    partidosVisitante: totV?.partidos ?? 0,
  };
  const xgL = tendenciaXG(d.filasLocal, d.temporada);
  const xgV = tendenciaXG(d.filasVisitante, d.temporada);
  const maxXG = Math.max(1, ...[...xgL, ...xgV].flatMap((x) => [x.xg ?? 0, x.xga ?? 0]));
  const techo = Math.ceil(maxXG * 2) / 2;
  const stats = metricasDelPartido(
    d.statsPartido.find((s) => s.equipo_id === d.local.id),
    d.statsPartido.find((s) => s.equipo_id === d.visitante.id),
  );
  const nota = `${etiquetaTemporada(d.temporada)} · solo liga${d.empezado ? " · antes de este partido" : ""}`;
  return (
    <div className="space-y-4 lg:space-y-5">
      {stats.length ? (
        <Panel titulo="Estadísticas del partido" subtitulo="Final · datos del propio partido">
          <div className="mx-auto max-w-2xl">
            <BarrasEnfrentadas
              local={d.local.nombre}
              visitante={d.visitante.nombre}
              descripcionLocal=""
              descripcionVisitante=""
              grupos={[
                {
                  titulo: "Partido",
                  metricas: stats.map((m) => ({
                    clave: m.etiqueta,
                    etiqueta: m.etiqueta,
                    local: m.local,
                    visitante: m.visitante,
                    ligaLocal: null,
                    ligaVisitante: null,
                    decimales: m.decimales,
                  })),
                },
              ]}
              unaColumna
            />
          </div>
        </Panel>
      ) : null}

      <ComparativaEquipos local={d.local} visitante={d.visitante} condicion={condicion} temporada={temporada} nota={nota} />

      <Panel titulo="Tendencia de xG · U10" subtitulo="xG a favor y en contra en cada partido de liga (misma escala)">
        <div className="mb-3">
          <LeyendaXG />
        </div>
        <div className="grid gap-6 md:grid-cols-2 md:gap-8">
          <TendenciaXG equipo={d.local} puntos={xgL} equipos={d.equipos} techo={techo} />
          <TendenciaXG equipo={d.visitante} puntos={xgV} equipos={d.equipos} techo={techo} />
        </div>
      </Panel>

      <CalculadorasPartido
        partido={partido}
        temporada={d.temporada}
        local={d.local}
        visitante={d.visitante}
        filasLocal={d.filasLocal}
        filasVisitante={d.filasVisitante}
        ligaMedias={d.ligaMedias}
        totalLocal={totL}
        totalVisitante={totV}
      />
    </div>
  );
}

function PanelArbitro({ d }: { d: DatosPartido }) {
  const a = d.arbitro;
  if (!a) {
    return (
      <EmptyState
        icono={<IconoSilbato />}
        titulo="Árbitro sin designar"
        descripcion="Las medias del colegiado aparecerán aquí cuando se publique la designación."
      />
    );
  }
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-5">
      <Panel
        titulo={
          <span className="flex items-center gap-2">
            <IconoSilbato width={18} height={18} className="text-t3" />
            {a.arbitro.nombre}
          </span>
        }
        subtitulo={d.empezado ? "Medias con los partidos anteriores a este" : "Medias de la temporada frente a la liga"}
        accion={
          <Link
            href={`/arbitro/${a.arbitro.id}`}
            className="-mr-2 inline-flex min-h-11 items-center gap-0.5 rounded-ctl px-2 text-small font-medium text-t2 hover:bg-s3 hover:text-t1 lg:min-h-8"
          >
            Perfil
            <IconoChevron width={14} height={14} />
          </Link>
        }
      >
        <MediasArbitro temporada={d.temporada} datos={a.temporada} liga={a.liga} ligaNombre={d.partido.liga.nombre} />
      </Panel>
      <Panel
        titulo={d.empezado ? "Partidos pitados antes de este" : "Últimos 10 partidos pitados"}
        subtitulo="Totales de ambos equipos"
        relleno={false}
        cuerpoClassName="px-4 pb-2 lg:px-5"
      >
        <ListaPartidosArbitro partidos={a.ultimos} liga={a.liga} limite={10} />
      </Panel>
    </div>
  );
}
