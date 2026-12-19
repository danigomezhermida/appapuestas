import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EsqueletoEquipo } from "@/components/ui/esqueletos";
import { FichaEquipoInteractiva } from "@/components/equipo/FichaEquipoInteractiva";
import { cx, Escudo, Insignia, Tarjeta } from "@/components/ui/basicos";
import { fichaEquipoCacheada } from "@/lib/data/cache";
import { fechaMadrid } from "@/lib/fechas";
import type { DatosEquipo } from "@/lib/data/equipo";
import { idValido } from "@/lib/ids";
import { metaPagina } from "@/lib/sitio";
import { parsearFiltrosEquipo, resultadoDe, tablaMedias, type FilaMedias, type Resultado } from "@/lib/equipo";
import { etiquetaDia, formatFechaCorta, formatHora, formatNumero, formatPct, NOMBRE_POSICION } from "@/lib/format";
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
    <div className="space-y-5">
      <Cabecera d={d} ahora={d.ahora} />
      <Medias d={d} />
      <section aria-labelledby="titulo-mercados" className="space-y-3">
        <h2 id="titulo-mercados" className="text-base font-semibold text-texto">
          Mercados de equipo
        </h2>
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
      </section>
      <div className="grid items-start gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <UltimosPartidos d={d} />
        <Plantilla jugadores={d.plantilla} />
      </div>
    </div>
  );
}

function Cabecera({ d, ahora }: { d: DatosEquipo; ahora: string }) {
  const p = d.proximo;
  return (
    <Tarjeta as="div" className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-4">
        <Escudo nombre={d.equipo.nombre} id={d.equipo.id} url={d.equipo.escudo_url} size={48} />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight text-texto sm:text-2xl">{d.equipo.nombre}</h1>
          <p className="mt-0.5 text-sm text-texto-2">
            {d.liga ? d.liga.nombre : "Sin liga"} · Temporada {etiquetaTemporada(d.temporadaActual)}
          </p>
        </div>
        <a
          href="#plantilla"
          className="inline-flex h-10 lg:h-9 basis-full items-center justify-center rounded-lg sm:basis-auto border border-borde-fuerte px-3 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento"
        >
          Ver plantilla ({d.plantilla.length})
        </a>
      </div>
      {p ? (
        <Link
          href={`/partido/${p.partido_id}`}
          className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-borde bg-superficie-2 px-3 py-2.5 transition-colors hover:border-acento/60"
        >
          <span className="text-xs font-medium tracking-wide text-texto-3 uppercase">Próximo partido</span>
          <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-texto">
            <Escudo nombre={p.rival.nombre} id={p.rival.id} url={p.rival.escudo_url} size={20} />
            <span className="truncate">
              {p.es_local ? "vs" : "en"} {p.rival.nombre}
            </span>
          </span>
          <Insignia tono={p.es_local ? "info" : "neutro"}>{p.es_local ? "Casa" : "Fuera"}</Insignia>
          <span className="num ml-auto text-sm text-texto-2">
            {etiquetaDia(fechaMadrid(p.fecha_utc), ahora)} · {formatHora(p.fecha_utc)}
            {p.jornada ? ` · J${p.jornada}` : ""}
          </span>
        </Link>
      ) : (
        <p className="mt-4 text-sm text-texto-3">Sin próximo partido de liga programado.</p>
      )}
    </Tarjeta>
  );
}

function celda(v: number | null, f: FilaMedias) {
  if (v === null) return "—";
  return f.pct ? formatPct(v, 0) : formatNumero(v, f.decimales);
}

function Medias({ d }: { d: DatosEquipo }) {
  const t = tablaMedias(d.temporadaVistas, d.ligaMedias);
  const hayDatos = t.partidos.total > 0;
  return (
    <Tarjeta className="p-4">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-texto">Medias por partido · {etiquetaTemporada(d.temporadaActual)}</h2>
        <p className="num text-xs text-texto-3">
          {t.partidos.total} PJ · {t.partidos.local} en casa · {t.partidos.visitante} fuera · solo liga
        </p>
      </header>
      {hayDatos ? (
        <div className="relative overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <caption className="sr-only">
              Medias por partido de {d.equipo.nombre} en total, en casa y fuera, comparadas con la media de la liga
            </caption>
            <thead>
              <tr className="border-b border-borde text-xs text-texto-3">
                <th scope="col" className="py-2 pr-2 sm:pr-3 text-left font-medium">
                  Métrica
                </th>
                <th scope="col" className="px-1.5 sm:px-2 py-2 text-right font-medium">
                  Total
                </th>
                <th scope="col" className="px-1.5 sm:px-2 py-2 text-right font-medium">
                  Casa
                </th>
                <th scope="col" className="px-1.5 sm:px-2 py-2 text-right font-medium">
                  Fuera
                </th>
                <th scope="col" className="py-2 pl-1.5 sm:pl-2 text-right font-medium">
                  Liga
                </th>
              </tr>
            </thead>
            <tbody>
              {t.filas.map((f) => {
                const max = Math.max(f.casa ?? -Infinity, f.fuera ?? -Infinity);
                return (
                  <tr key={f.clave} className="border-b border-borde/60 last:border-0">
                    <th scope="row" className="py-1.5 pr-2 sm:pr-3 text-left font-normal text-texto-2">
                      {f.etiqueta}
                    </th>
                    <td className="num px-1.5 sm:px-2 py-1.5 text-right font-semibold text-texto">{celda(f.total, f)}</td>
                    <td
                      className={cx(
                        "num px-1.5 sm:px-2 py-1.5 text-right",
                        f.casa !== null && f.casa === max && f.casa !== f.fuera ? "text-texto" : "text-texto-2",
                      )}
                    >
                      {celda(f.casa, f)}
                    </td>
                    <td
                      className={cx(
                        "num px-1.5 sm:px-2 py-1.5 text-right",
                        f.fuera !== null && f.fuera === max && f.casa !== f.fuera ? "text-texto" : "text-texto-2",
                      )}
                    >
                      {celda(f.fuera, f)}
                    </td>
                    <td className="num py-1.5 pl-1.5 sm:pl-2 text-right text-texto-3">{celda(f.liga, f)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-texto-3">Aún no hay partidos con estadísticas completas esta temporada.</p>
      )}
      <p className="mt-2 text-xs text-texto-3">«Liga» es la media por equipo y partido de la liga en la misma temporada.</p>
    </Tarjeta>
  );
}

const TONO_RESULTADO: Record<Resultado, "verde" | "neutro" | "rojo"> = { G: "verde", E: "neutro", P: "rojo" };
const NOMBRE_RESULTADO: Record<Resultado, string> = { G: "Victoria", E: "Empate", P: "Derrota" };

function UltimosPartidos({ d }: { d: DatosEquipo }) {
  return (
    <Tarjeta className="p-4">
      <h2 className="mb-3 text-base font-semibold text-texto">Últimos partidos</h2>
      {d.ultimos.length === 0 ? (
        <p className="text-sm text-texto-3">Sin partidos jugados esta temporada.</p>
      ) : (
        <ul className="divide-y divide-borde/60">
          {d.ultimos.map((p) => {
            const local = p.local_id === d.equipo.id;
            const rival = local ? p.visitante : p.local;
            const gf = local ? p.goles_local : p.goles_visitante;
            const gc = local ? p.goles_visitante : p.goles_local;
            const r = resultadoDe(gf, gc);
            return (
              <li key={p.id}>
                <Link
                  href={`/partido/${p.id}`}
                  className="-mx-2 flex items-center gap-3 rounded-lg px-1.5 sm:px-2 py-2 transition-colors hover:bg-superficie-2"
                >
                  {r ? (
                    <span title={NOMBRE_RESULTADO[r]}>
                      <Insignia tono={TONO_RESULTADO[r]} className="w-6 justify-center">
                        {r}
                        <span className="sr-only"> ({NOMBRE_RESULTADO[r]})</span>
                      </Insignia>
                    </span>
                  ) : (
                    <Insignia className="w-6 justify-center">–</Insignia>
                  )}
                  <span className="num w-[4.5rem] shrink-0 text-xs whitespace-nowrap text-texto-3">{formatFechaCorta(p.fecha_utc)}</span>
                  <span className="w-9 shrink-0 text-xs text-texto-3">{local ? "Casa" : "Fuera"}</span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 text-sm text-texto">
                    <Escudo nombre={rival.nombre} id={rival.id} url={rival.escudo_url} size={18} />
                    <span className="truncate">{rival.nombre}</span>
                  </span>
                  <span className="num shrink-0 text-sm font-semibold text-texto">
                    {gf ?? "–"}–{gc ?? "–"}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Tarjeta>
  );
}

const ORDEN_POSICION: Posicion[] = ["POR", "DEF", "MED", "DEL"];

function Plantilla({ jugadores }: { jugadores: Jugador[] }) {
  const grupos = ORDEN_POSICION.map((pos) => ({
    pos,
    lista: jugadores.filter((j) => j.posicion === pos).sort((a, b) => (a.dorsal ?? 999) - (b.dorsal ?? 999)),
  }));
  const sinPos = jugadores.filter((j) => !j.posicion || !ORDEN_POSICION.includes(j.posicion));
  if (sinPos.length) grupos.push({ pos: null as unknown as Posicion, lista: sinPos });
  return (
    <section id="plantilla" aria-labelledby="titulo-plantilla" className="scroll-mt-20 rounded-xl border border-borde bg-superficie p-4">
      <h2 id="titulo-plantilla" className="mb-3 text-base font-semibold text-texto">
        Plantilla <span className="num text-sm font-normal text-texto-3">({jugadores.length})</span>
      </h2>
      {jugadores.length === 0 ? (
        <p className="text-sm text-texto-3">Sin jugadores registrados.</p>
      ) : (
        <div className="space-y-3">
          {grupos
            .filter((g) => g.lista.length > 0)
            .map((g) => (
              <div key={g.pos ?? "otros"}>
                <h3 className="mb-1 text-xs font-medium tracking-wide text-texto-3 uppercase">
                  {g.pos ? NOMBRE_POSICION[g.pos] : "Sin posición"}
                </h3>
                <ul className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
                  {g.lista.map((j) => (
                    <li key={j.id}>
                      <Link
                        href={`/jugador/${j.id}`}
                        className="-mx-2 flex min-h-10 items-center gap-2 rounded-md px-1.5 py-1.5 text-sm transition-colors hover:bg-superficie-2 sm:px-2 lg:min-h-0"
                      >
                        <span className="num w-6 text-right text-xs text-texto-3">{j.dorsal ?? ""}</span>
                        <span className="truncate text-texto-2">{j.nombre}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
    </section>
  );
}
