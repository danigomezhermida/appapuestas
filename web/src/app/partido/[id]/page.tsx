import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoPartido } from "@/components/ui/esqueletos";
import { ListaPartidosArbitro, MediasArbitro } from "@/components/arbitro/PanelArbitro";
import { BarrasEnfrentadas, FilaEnfrentada, LeyendaEnfrentadas } from "@/components/partido/BarrasEnfrentadas";
import { CalculadorasPartido } from "@/components/partido/CalculadorasPartido";
import { TablaJugadoresPartido } from "@/components/partido/TablaJugadoresPartido";
import { LeyendaXG, TendenciaXG } from "@/components/partido/TendenciaXG";
import { Pestanas } from "@/components/ui/Pestanas";
import { Escudo, Insignia, InsigniaOnce, Tarjeta } from "@/components/ui/basicos";
import type { PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import { fichaPartidoCacheada } from "@/lib/data/cache";
import type { DatosPartido } from "@/lib/data/partido";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { formatFechaLarga, formatHora } from "@/lib/format";
import { comparativaEquipos, metricasDelPartido, tendenciaXG } from "@/lib/partido";
import { etiquetaTemporada } from "@/lib/temporada";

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
    <>
      <Cabecera d={d} />
      <Pestanas
        etiqueta="Secciones del partido"
        inicial={tab}
        pestanas={[
          {
            clave: "equipos",
            etiqueta: "Equipos",
            contenido: <PanelEquipos d={d} partido={partidoCalc} />,
          },
          {
            clave: "jugadores",
            etiqueta: (
              <>
                Jugadores <span className="num text-xs text-texto-3">{d.jugadores.length}</span>
              </>
            ),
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
    </>
  );
}

function Cabecera({ d }: { d: DatosPartido }) {
  const p = d.partido;
  const conMarcador = (p.estado === "finalizado" || p.estado === "en_juego") && p.goles_local !== null && p.goles_visitante !== null;
  const descanso = p.goles_local_1p !== null && p.goles_visitante_1p !== null;
  return (
    <Tarjeta className="mb-4 overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-b border-borde bg-superficie-2/50 px-4 py-2.5 text-xs text-texto-3">
        <span className="font-medium text-texto-2">{p.liga.nombre}</span>
        {p.jornada ? <span>· Jornada {p.jornada}</span> : null}
        <span>· {etiquetaTemporada(p.temporada)}</span>
        <span className="ml-auto flex items-center gap-1.5">
          {p.estado === "programado" ? <InsigniaOnce tipo={p.tipo_once} /> : null}
          {p.estado === "en_juego" ? <Insignia tono="rojo">En juego</Insignia> : null}
          {p.estado === "finalizado" ? <Insignia>Finalizado</Insignia> : null}
          {p.estado === "aplazado" ? <Insignia tono="aviso">Aplazado</Insignia> : null}
          {p.estado === "cancelado" ? <Insignia tono="rojo">Cancelado</Insignia> : null}
        </span>
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-3 py-5 sm:gap-6 sm:px-6">
        <Link href={`/equipo/${p.local.id}`} className="group flex min-w-0 flex-col items-center gap-2 text-center">
          <Escudo nombre={p.local.nombre} id={p.local.id} url={p.local.escudo_url} size={52} />
          <h1 className="line-clamp-2 text-sm font-semibold text-texto group-hover:text-acento sm:text-lg">{p.local.nombre}</h1>
          <span className="text-[11px] text-texto-3">Local</span>
        </Link>
        <div className="flex flex-col items-center gap-1 text-center">
          {conMarcador ? (
            <>
              <span className="num text-3xl font-semibold tracking-tight text-texto sm:text-4xl">
                {p.goles_local}
                <span className="mx-1 text-texto-3">–</span>
                {p.goles_visitante}
              </span>
              {descanso ? (
                <span className="num text-xs text-texto-3">
                  Descanso {p.goles_local_1p}–{p.goles_visitante_1p}
                </span>
              ) : null}
            </>
          ) : (
            <>
              <span className="num text-2xl font-semibold tracking-tight text-texto sm:text-3xl">{formatHora(p.fecha_utc)}</span>
              <span className="text-xs text-texto-3">vs</span>
            </>
          )}
          <span className="text-[11px] text-texto-3 first-letter:uppercase">{formatFechaLarga(p.fecha_utc)}</span>
        </div>
        <Link href={`/equipo/${p.visitante.id}`} className="group flex min-w-0 flex-col items-center gap-2 text-center">
          <Escudo nombre={p.visitante.nombre} id={p.visitante.id} url={p.visitante.escudo_url} size={52} />
          <h2 className="line-clamp-2 text-sm font-semibold text-texto group-hover:text-acento sm:text-lg">{p.visitante.nombre}</h2>
          <span className="text-[11px] text-texto-3">Visitante</span>
        </Link>
      </div>
      <div className="border-t border-borde px-4 py-2.5 text-center text-xs text-texto-3">
        Árbitro:{" "}
        {p.arbitro ? (
          <Link
            href={`/arbitro/${p.arbitro.id}`}
            className="-my-3 inline-flex min-h-10 items-center font-medium text-texto-2 underline-offset-2 hover:text-acento hover:underline lg:my-0 lg:min-h-0"
          >
            {p.arbitro.nombre}
          </Link>
        ) : (
          <span>sin designar</span>
        )}
      </div>
    </Tarjeta>
  );
}

function PanelEquipos({ d, partido }: { d: DatosPartido; partido: PartidoCalculadora }) {
  const loc = d.tempLocal.find((v) => v.condicion === "local") ?? null;
  const vis = d.tempVisitante.find((v) => v.condicion === "visitante") ?? null;
  const grupos = comparativaEquipos(loc, vis, d.ligaMedias);
  const xgL = tendenciaXG(d.filasLocal, d.temporada);
  const xgV = tendenciaXG(d.filasVisitante, d.temporada);
  const maxXG = Math.max(1, ...[...xgL, ...xgV].flatMap((x) => [x.xg ?? 0, x.xga ?? 0]));
  const techo = Math.ceil(maxXG * 2) / 2;
  const stats = metricasDelPartido(
    d.statsPartido.find((s) => s.equipo_id === d.local.id),
    d.statsPartido.find((s) => s.equipo_id === d.visitante.id),
  );
  return (
    <div className="space-y-4">
      {stats.length ? (
        <Tarjeta className="p-4">
          <h2 className="mb-1 text-sm font-semibold text-texto">Estadísticas del partido</h2>
          <div className="mx-auto max-w-xl divide-y divide-borde/60">
            {stats.map((m) => (
              <FilaEnfrentada
                key={m.etiqueta}
                m={{
                  clave: m.etiqueta,
                  etiqueta: m.etiqueta,
                  local: m.local,
                  visitante: m.visitante,
                  ligaLocal: null,
                  ligaVisitante: null,
                  decimales: m.decimales,
                }}
              />
            ))}
          </div>
        </Tarjeta>
      ) : null}

      <Tarjeta className="p-4">
        <header className="mb-3">
          <h2 className="text-sm font-semibold text-texto">Local en casa vs visitante fuera</h2>
          <p className="text-xs text-texto-3">
            Media por partido · temporada {etiquetaTemporada(d.temporada)} · solo liga
            {d.empezado ? " · solo partidos anteriores a este" : ""}
          </p>
        </header>
        <div className="mb-3">
          <LeyendaEnfrentadas
            local={d.local.nombre}
            visitante={d.visitante.nombre}
            partidosLocal={loc?.partidos ?? 0}
            partidosVisitante={vis?.partidos ?? 0}
          />
        </div>
        {loc || vis ? (
          <BarrasEnfrentadas grupos={grupos} local={d.local.nombre} visitante={d.visitante.nombre} />
        ) : (
          <p className="rounded-lg border border-dashed border-borde p-6 text-center text-sm text-texto-3">
            Aún no hay partidos esta temporada.
          </p>
        )}
      </Tarjeta>

      <Tarjeta className="p-4">
        <header className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-texto">Tendencia de xG · últimos 10</h2>
            <p className="text-xs text-texto-3">xG generado frente a xG concedido en cada partido de liga (misma escala en ambos)</p>
          </div>
          <LeyendaXG />
        </header>
        <div className="grid gap-6 md:grid-cols-2">
          <TendenciaXG equipo={d.local} puntos={xgL} equipos={d.equipos} techo={techo} />
          <TendenciaXG equipo={d.visitante} puntos={xgV} equipos={d.equipos} techo={techo} />
        </div>
      </Tarjeta>

      <CalculadorasPartido
        partido={partido}
        temporada={d.temporada}
        local={d.local}
        visitante={d.visitante}
        filasLocal={d.filasLocal}
        filasVisitante={d.filasVisitante}
        ligaMedias={d.ligaMedias}
        totalLocal={d.tempLocal.find((v) => v.condicion === "total") ?? null}
        totalVisitante={d.tempVisitante.find((v) => v.condicion === "total") ?? null}
      />
    </div>
  );
}

function PanelArbitro({ d }: { d: DatosPartido }) {
  const a = d.arbitro;
  if (!a) {
    return (
      <Tarjeta className="p-6 text-center">
        <p className="text-sm font-medium text-texto">Árbitro sin designar</p>
        <p className="mt-1 text-sm text-texto-2">Las medias del colegiado aparecerán cuando se publique la designación.</p>
      </Tarjeta>
    );
  }
  return (
    <div className="space-y-4">
      <Tarjeta className="p-4">
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-texto">{a.arbitro.nombre}</h2>
          <Link
            href={`/arbitro/${a.arbitro.id}`}
            className="-my-2 inline-flex min-h-10 items-center text-xs font-medium text-texto-2 underline-offset-2 hover:text-acento hover:underline lg:my-0 lg:min-h-0"
          >
            Perfil completo
          </Link>
        </header>
        <MediasArbitro temporada={d.temporada} datos={a.temporada} liga={a.liga} ligaNombre={d.partido.liga.nombre} />
        {d.empezado ? (
          <p className="mt-2 text-[11px] text-texto-3">Medias con los partidos anteriores a este (sin este ni los posteriores).</p>
        ) : null}
      </Tarjeta>
      <Tarjeta className="p-4">
        <h2 className="mb-2 text-sm font-semibold text-texto">{d.empezado ? "Partidos pitados antes de este" : "Últimos partidos pitados"}</h2>
        <ListaPartidosArbitro partidos={a.ultimos} />
      </Tarjeta>
    </div>
  );
}
