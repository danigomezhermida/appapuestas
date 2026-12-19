import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { mediasArbitrosCacheadas, proximoDiaConPartidosCacheado } from "@/components/jornada/datos";
import { EsqueletoJornada } from "@/components/jornada/EsqueletoJornada";
import { FilaPartido } from "@/components/jornada/FilaPartido";
import { GrupoLiga } from "@/components/jornada/GrupoLiga";
import { ResumenDia, type AccesoTendencias, type ArbitroDelDia } from "@/components/jornada/ResumenDia";
import { SelectorFecha } from "@/components/jornada/SelectorFecha";
import { etiquetaDiaCorta, ladoPrevia } from "@/components/jornada/util";
import { claseChip } from "@/components/ui/clasesChip";
import { Boton, cx, EmptyState } from "@/components/ui";
import { IconoFlecha, IconoJornada } from "@/components/ui/Iconos";
import type { PartidoDetalle } from "@/lib/data";
import { jornadaCacheada } from "@/lib/data/cache";
import { claveVista } from "@/lib/data/jornada";
import { diferenciaDias, fechaMadrid, sumarDias } from "@/lib/fechas";
import { etiquetaDia, formatFechaLarga, formatLinea } from "@/lib/format";
import { metaPagina } from "@/lib/sitio";
import {
  cambiarFiltros,
  filtrosPorDefecto,
  lineaDefecto,
  serializarFiltrosTendencias,
  type RangoDias,
  type VistaTendencias,
} from "@/lib/tendencias";

export const metadata: Metadata = metaPagina({
  titulo: "Jornada",
  descripcion:
    "Partidos de hoy y de los próximos días de 7 ligas, ordenados por liga y hora, con goles, córners y tarjetas de local en casa y visitante fuera. Estimaciones estadísticas, no garantías.",
  ruta: "/",
  absoluto: true,
});

export default function JornadaPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<EsqueletoJornada />}>
      <Jornada searchParams={searchParams} />
    </Suspense>
  );
}

/** Rango de Tendencias que corresponde al día mostrado (null si ya pasó o queda lejos). */
function rangoTendencias(hoy: string, dia: string): RangoDias | null {
  const d = diferenciaDias(hoy, dia);
  if (d === 0) return "hoy";
  if (d === 1) return "manana";
  if (d > 1 && d < 7) return "7d";
  return null;
}

function accesosTendencias(rango: RangoDias): AccesoTendencias[] {
  const accesos: { vista: VistaTendencias; mercado: string; etiqueta: string; quien: string }[] = [
    { vista: "jugadores", mercado: "remates", etiqueta: "Remates", quien: "jugadores" },
    { vista: "jugadores", mercado: "tarjetas", etiqueta: "Tarjetas", quien: "jugadores" },
    { vista: "equipos", mercado: "corners", etiqueta: "Córners", quien: "equipos" },
    { vista: "equipos", mercado: "goles", etiqueta: "Goles", quien: "equipos" },
  ];
  return accesos.map((a) => {
    const f = cambiarFiltros(filtrosPorDefecto(a.vista), { dias: rango, mercado: a.mercado as never });
    const qs = serializarFiltrosTendencias(f);
    return {
      etiqueta: a.etiqueta,
      detalle: `${a.quien} · ${formatLinea(lineaDefecto(a.vista, a.mercado)).toLowerCase()}`,
      href: qs ? `/tendencias?${qs}` : "/tendencias",
    };
  });
}

async function Jornada({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  // «Hoy» se resuelve fuera de la caché: a medianoche cambia la clave y no se sirve el día anterior.
  const { ahora: ahoraIso, hoy, fecha: pedida, partidos, vistas, vistasAFecha } = await jornadaCacheada(
    typeof sp.fecha === "string" ? sp.fecha : null,
    fechaMadrid(new Date()),
  );
  const ahora = new Date(ahoraIso);
  const ahoraMs = new Date().getTime();

  // Agrupado por liga (orden de ligas.orden) y, dentro, por hora de inicio.
  const porLiga = new Map<number, PartidoDetalle[]>();
  for (const p of [...partidos].sort((a, b) => a.liga.orden - b.liga.orden || a.fecha_utc.localeCompare(b.fecha_utc) || a.id - b.id)) {
    const l = porLiga.get(p.liga_id);
    if (l) l.push(p);
    else porLiga.set(p.liga_id, [p]);
  }

  // Carril: hoy + 6 días; si el día pedido queda fuera, se añade en su sitio.
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, i));
  if (!dias.includes(pedida)) {
    if (pedida < hoy) dias.unshift(pedida);
    else dias.push(pedida);
  }

  // Medias de los árbitros del día (amarillas/p) para la fila y el resumen.
  const clavesArb = [...new Set(partidos.filter((p) => p.arbitro).map((p) => `${p.arbitro!.id}|${p.temporada}`))].sort();
  const [arbitros, proximoDia] = await Promise.all([
    clavesArb.length ? mediasArbitrosCacheadas(clavesArb) : Promise.resolve({} as Awaited<ReturnType<typeof mediasArbitrosCacheadas>>),
    partidos.length === 0 ? proximoDiaConPartidosCacheado(pedida) : Promise.resolve(null),
  ]);
  const amarillasDe = (p: PartidoDetalle) => (p.arbitro ? (arbitros[`${p.arbitro.id}|${p.temporada}`]?.amarillas_pp ?? null) : null);

  const vistosArb = new Set<number>();
  const tarjeteros: ArbitroDelDia[] = [];
  for (const p of partidos) {
    const a = p.arbitro;
    const m = a ? arbitros[`${a.id}|${p.temporada}`] : undefined;
    if (!a || !m || m.amarillas_pp === null || vistosArb.has(a.id)) continue;
    vistosArb.add(a.id);
    tarjeteros.push({ id: a.id, nombre: a.nombre, amarillas_pp: m.amarillas_pp, partidos: m.partidos, partido: p });
  }
  tarjeteros.sort((a, b) => b.amarillas_pp - a.amarillas_pp);

  const rango = rangoTendencias(hoy, pedida);
  const fechaLarga = formatFechaLarga(`${pedida}T12:00:00Z`);

  return (
    <>
      <header className="mb-4 lg:mb-5">
        <h1 className="text-title text-t1 lg:text-display">Jornada</h1>
        <p className="mt-1 text-body text-t2">
          <span className="inline-block first-letter:uppercase">{fechaLarga}</span>
          <span className="text-t3"> · </span>
          <span data-num>{partidos.length}</span> {partidos.length === 1 ? "partido" : "partidos"}
        </p>
      </header>

      <nav aria-label="Elegir día" className="carril mascara-carril-fin -mx-4 mb-5 flex scroll-px-4 gap-1.5 px-4 py-0.5 lg:mx-0 lg:mb-6 lg:px-0 lg:[mask-image:none]">
        {dias.map((d) => {
          const activo = d === pedida;
          const rel = etiquetaDia(d, ahora);
          const corta = rel === "Hoy" || rel === "Mañana" || rel === "Ayer" ? null : etiquetaDiaCorta(d);
          return (
            <Link
              key={d}
              href={d === hoy ? "/" : `/?fecha=${d}`}
              aria-current={activo ? "date" : undefined}
              aria-label={corta ? formatFechaLarga(`${d}T12:00:00Z`) : undefined}
              className={cx(claseChip(activo), "min-w-12 focus-visible:outline-offset-[-2px]")}
            >
              {corta ? (
                <>
                  <span>{corta.semana}</span>
                  <span data-num className={activo ? "text-pos" : "text-t1"}>
                    {corta.dia}
                  </span>
                  {/* Fuera de la semana del carril: también el mes («Lun 20 jul»). */}
                  {d < hoy || d > sumarDias(hoy, 6) ? <span>{corta.mes}</span> : null}
                </>
              ) : (
                rel
              )}
            </Link>
          );
        })}
        <SelectorFecha valor={pedida} hoy={hoy} activo={false} />
      </nav>

      {partidos.length === 0 ? (
        <EmptyState
          icono={<IconoJornada />}
          titulo="No hay partidos de estas ligas este día"
          descripcion={
            proximoDia
              ? `El próximo día con partidos es ${etiquetaDia(proximoDia, ahora).toLowerCase() === "mañana" ? "mañana" : formatFechaLarga(`${proximoDia}T12:00:00Z`)}.`
              : "No hay partidos programados en las próximas semanas."
          }
          accion={
            proximoDia ? (
              <Boton variante="primario" href={proximoDia === hoy ? "/" : `/?fecha=${proximoDia}`} iconoFin={<IconoFlecha />}>
                Ver próximo día con partidos
              </Boton>
            ) : pedida !== hoy ? (
              <Boton variante="secundario" href="/">
                Volver a hoy
              </Boton>
            ) : null
          }
        />
      ) : (
        <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
          <div className="space-y-3 lg:col-span-8 lg:space-y-4">
            {[...porLiga.values()].map((lista) => {
              const filas = vistas[claveVista(lista[0].liga_id, lista[0].temporada)];
              return (
                <GrupoLiga key={lista[0].liga_id} liga={lista[0].liga} n={lista.length}>
                  {lista.map((p) => (
                    <li key={p.id}>
                      <FilaPartido
                        p={p}
                        local={ladoPrevia(filas, p.local_id, "local")}
                        visitante={ladoPrevia(filas, p.visitante_id, "visitante")}
                        arbitroAmarillas={amarillasDe(p)}
                        ahora={ahoraMs}
                      />
                    </li>
                  ))}
                </GrupoLiga>
              );
            })}
            <p className="pt-1 text-small text-t3">
              Medias por partido de la temporada (solo liga): el local jugando en casa y el visitante fuera
              {vistasAFecha ? ", con lo jugado antes de este día" : ""}. Estimaciones estadísticas, no garantías.
            </p>
          </div>
          <div className="hidden lg:sticky lg:top-8 lg:col-span-4 lg:block">
            <ResumenDia
              fechaTexto={fechaLarga}
              partidos={partidos}
              porLiga={[...porLiga.values()].map((l) => ({ liga: l[0].liga, n: l.length }))}
              arbitros={tarjeteros.slice(0, 3)}
              accesos={rango ? accesosTendencias(rango) : null}
            />
          </div>
        </div>
      )}
    </>
  );
}
