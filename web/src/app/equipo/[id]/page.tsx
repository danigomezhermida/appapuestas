import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Badge, Panel } from "@/components/ui";
import { EsqueletoEquipo } from "@/components/ui/esqueletos";
import { FichaEquipoInteractiva } from "@/components/equipo/FichaEquipoInteractiva";
import { CabeceraFicha } from "@/components/jugador/CabeceraFicha";
import { cx, Escudo } from "@/components/ui/basicos";
import { IconoChevron } from "@/components/ui/Iconos";
import { fichaEquipoCacheada } from "@/lib/data/cache";
import type { DatosEquipo } from "@/lib/data/equipo";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { parsearFiltrosEquipo, resultadoDe, tablaMedias, type FilaMedias, type Resultado } from "@/lib/equipo";
import { formatFechaCorta, formatNumero, formatPct, NOMBRE_POSICION } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";
import type { Jugador, Posicion } from "@/lib/types";

export async function generateMetadata({ params }: PageProps<"/equipo/[id]">): Promise<Metadata> {
  const num = idValido((await params).id);
  const d = num ? await fichaEquipoCacheada(num) : null;
  if (!d) notFound();
  const e = d.equipo;
  return metaPagina({
    titulo: e.nombre,
    descripcion: `${e.nombre}${d.liga ? ` (${d.liga.nombre})` : ""}: goles, xG, córners, tarjetas y remates en casa y fuera, mercados por línea, próximo partido y plantilla. Estimaciones estadísticas, no garantías.`,
    ruta: `/equipo/${e.id}`,
  });
}

export default function EquipoPage({ params, searchParams }: PageProps<"/equipo/[id]">) {
  return (
    <Suspense fallback={<EsqueletoEquipo />}>
      <Ficha params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Ficha({
  params,
  searchParams,
}: {
  params: PageProps<"/equipo/[id]">["params"];
  searchParams: PageProps<"/equipo/[id]">["searchParams"];
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const num = idValido(id);
  if (!num) notFound();
  const d = await fichaEquipoCacheada(num);
  if (!d) notFound();
  const filtros = parsearFiltrosEquipo(sp);

  return (
    <>
      <Cabecera d={d} />
      <FichaEquipoInteractiva
        inicial={filtros}
        datos={{
          equipo: d.equipo,
          temporadaActual: d.temporadaActual,
          temporadaAnterior: d.temporadaAnterior,
          filas: d.filas,
          ligaMedias: d.ligaMedias,
          temporadaVistas: d.temporadaVistas,
          proximo: d.proximo,
          equipos: d.equipos,
          tiposCompeticion: d.tiposCompeticion,
        }}
      />
      <div className="mt-3 grid items-start gap-3 lg:mt-4 lg:grid-cols-12 lg:gap-4">
        <Medias d={d} className="lg:col-span-7" />
        <div className="grid gap-3 lg:col-span-5 lg:gap-4">
          <UltimosPartidos d={d} />
          <Plantilla jugadores={d.plantilla} />
        </div>
      </div>
    </>
  );
}

function Cabecera({ d }: { d: DatosEquipo }) {
  const e = d.equipo;
  const p = d.proximo;
  return (
    <CabeceraFicha
      nombre={e.nombre}
      visual={
        <>
          <span className="lg:hidden">
            <Escudo nombre={e.nombre} id={e.id} url={e.escudo_url} size={52} />
          </span>
          <span className="hidden lg:inline-flex">
            <Escudo nombre={e.nombre} id={e.id} url={e.escudo_url} size={64} />
          </span>
        </>
      }
      visualCompacto={<Escudo nombre={e.nombre} id={e.id} url={e.escudo_url} size={28} />}
      meta={
        <>
          <span>{d.liga ? d.liga.nombre : "Sin liga"}</span>
          <span aria-hidden="true" className="text-t3">
            ·
          </span>
          <span className="text-t3 tabular-nums">{etiquetaTemporada(d.temporadaActual)}</span>
          <span aria-hidden="true" className="text-t3">
            ·
          </span>
          <a href="#plantilla" className="-my-2 inline-flex min-h-11 items-center font-medium text-t1 transition-colors hover:text-pos lg:my-0 lg:min-h-0">
            Plantilla <span className="ml-1 text-t3 tabular-nums">{d.plantilla.length}</span>
          </a>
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
              badge: p.empezado ? <Badge variante="neg">En juego</Badge> : null,
            }
          : null
      }
      reciente={{
        clave: `equipo-${e.id}`,
        titulo: e.nombre,
        detalle: d.liga?.nombre ?? "Equipo",
        href: `/equipo/${e.id}`,
        visual: { tipo: "equipo", id: e.id, nombre: e.nombre, escudo_url: e.escudo_url },
      }}
    />
  );
}

function celda(v: number | null, f: FilaMedias) {
  if (v === null) return "—";
  return f.pct ? formatPct(v, 0) : formatNumero(v, f.decimales);
}

function Medias({ d, className }: { d: DatosEquipo; className?: string }) {
  const t = tablaMedias(d.temporadaVistas, d.ligaMedias);
  const hayDatos = t.partidos.total > 0;
  return (
    <Panel
      titulo="Medias por partido"
      subtitulo={
        <span className="tabular-nums">
          {etiquetaTemporada(d.temporadaActual)} · {t.partidos.total} PJ · {t.partidos.local} en casa · {t.partidos.visitante} fuera · solo liga
        </span>
      }
      relleno={false}
      className={className}
    >
      {hayDatos ? (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-small">
            <caption className="sr-only">Medias por partido de {d.equipo.nombre} en total, en casa y fuera, comparadas con la media de la liga</caption>
            <thead className="bg-s2">
              <tr className="border-y border-line text-label text-t3">
                <th scope="col" className="py-2 pr-2 pl-4 text-left font-[550] lg:pl-5">
                  Métrica
                </th>
                <th scope="col" className="px-2 py-2 text-right font-[550]">
                  Total
                </th>
                <th scope="col" className="px-2 py-2 text-right font-[550]">
                  Casa
                </th>
                <th scope="col" className="px-2 py-2 text-right font-[550]">
                  Fuera
                </th>
                <th scope="col" className="py-2 pr-4 pl-2 text-right font-[550] lg:pr-5">
                  Liga
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {t.filas.map((f) => {
                const max = Math.max(f.casa ?? -Infinity, f.fuera ?? -Infinity);
                const fuerte = (v: number | null) => v !== null && v === max && f.casa !== f.fuera;
                return (
                  <tr key={f.clave}>
                    <th scope="row" className="py-1.5 pr-2 pl-4 text-left font-normal text-t2 lg:pl-5">
                      {f.etiqueta}
                    </th>
                    <td className="px-2 py-1.5 text-right font-semibold text-t1">{celda(f.total, f)}</td>
                    <td className={cx("px-2 py-1.5 text-right", fuerte(f.casa) ? "text-t1" : "text-t2")}>{celda(f.casa, f)}</td>
                    <td className={cx("px-2 py-1.5 text-right", fuerte(f.fuera) ? "text-t1" : "text-t2")}>{celda(f.fuera, f)}</td>
                    <td className="py-1.5 pr-4 pl-2 text-right text-t3 lg:pr-5">{celda(f.liga, f)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 pt-3 text-small text-t3 lg:px-5">Aún no hay partidos con estadísticas completas esta temporada.</p>
      )}
      <p className="border-t border-line px-4 py-3 text-small text-t3 lg:px-5">«Liga» es la media por equipo y partido de la liga en la misma temporada.</p>
    </Panel>
  );
}

const VARIANTE_RESULTADO: Record<Resultado, "pos" | "suplente" | "neg"> = { G: "pos", E: "suplente", P: "neg" };
const NOMBRE_RESULTADO: Record<Resultado, string> = { G: "Victoria", E: "Empate", P: "Derrota" };

function UltimosPartidos({ d }: { d: DatosEquipo }) {
  return (
    <Panel titulo="Últimos partidos" relleno={false}>
      {d.ultimos.length === 0 ? (
        <p className="px-4 pt-3 pb-4 text-small text-t3 lg:px-5">Sin partidos jugados esta temporada.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line border-t border-line">
          {d.ultimos.map((p) => {
            const local = p.local_id === d.equipo.id;
            const rival = local ? p.visitante : p.local;
            const gf = local ? p.goles_local : p.goles_visitante;
            const gc = local ? p.goles_visitante : p.goles_local;
            const r = resultadoDe(gf, gc);
            return (
              <li key={p.id}>
                <Link href={`/partido/${p.id}`} className="group flex min-h-12 items-center gap-3 px-4 py-2 transition-colors hover:bg-s2 lg:px-5">
                  {r ? (
                    <Badge variante={VARIANTE_RESULTADO[r]} title={NOMBRE_RESULTADO[r]} className="w-6 justify-center px-0">
                      {r}
                      <span className="sr-only"> ({NOMBRE_RESULTADO[r]})</span>
                    </Badge>
                  ) : (
                    <Badge className="w-6 justify-center px-0">–</Badge>
                  )}
                  <span className="w-16 shrink-0 text-small whitespace-nowrap text-t3 tabular-nums">{formatFechaCorta(p.fecha_utc)}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-body text-t1">
                    <Escudo nombre={rival.nombre} id={rival.id} url={rival.escudo_url} size={18} />
                    <span className="truncate">{rival.nombre}</span>
                    <span className="shrink-0 text-small text-t3">{local ? "L" : "V"}</span>
                  </span>
                  <span className="shrink-0 text-data-md text-t1">
                    {gf ?? "–"}–{gc ?? "–"}
                  </span>
                  <IconoChevron width={14} height={14} className="shrink-0 text-t3 group-hover:text-t1" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

const ORDEN_POSICION: Posicion[] = ["POR", "DEF", "MED", "DEL"];

function Plantilla({ jugadores }: { jugadores: Jugador[] }) {
  const grupos = ORDEN_POSICION.map((pos) => ({
    pos: pos as Posicion | null,
    lista: jugadores.filter((j) => j.posicion === pos).sort((a, b) => (a.dorsal ?? 999) - (b.dorsal ?? 999)),
  }));
  const sinPos = jugadores.filter((j) => !j.posicion || !ORDEN_POSICION.includes(j.posicion));
  if (sinPos.length) grupos.push({ pos: null, lista: sinPos });
  return (
    <Panel id="plantilla" titulo={`Plantilla · ${jugadores.length}`} className="scroll-mt-[calc(var(--alto-cabecera)+72px)] lg:scroll-mt-8">
      {jugadores.length === 0 ? (
        <p className="text-small text-t3">Sin jugadores registrados.</p>
      ) : (
        <div className="space-y-4">
          {grupos
            .filter((g) => g.lista.length > 0)
            .map((g) => (
              <div key={g.pos ?? "otros"}>
                <h3 className="mb-1 text-label text-t3">{g.pos ? NOMBRE_POSICION[g.pos] : "Sin posición"}</h3>
                <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                  {g.lista.map((j) => (
                    <li key={j.id}>
                      <Link
                        href={`/jugador/${j.id}`}
                        className="-mx-2 flex min-h-11 items-center gap-2.5 rounded-ctl px-2 text-body transition-colors hover:bg-s2 lg:min-h-9"
                      >
                        <span className="w-6 text-right text-small text-t3 tabular-nums">{j.dorsal ?? ""}</span>
                        <span className="truncate text-t1">{j.nombre}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
    </Panel>
  );
}
