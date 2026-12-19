import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { ID_RESULTADOS } from "@/components/tendencias/constantes";
import { EsqueletoTendencias } from "@/components/tendencias/EsqueletoTendencias";
import { FiltrosTendencias } from "@/components/tendencias/FiltrosTendencias";
import { TarjetaTendencia } from "@/components/tendencias/TarjetaTendencia";
import { LeyendaTira } from "@/components/tendencias/TiraPartidos";
import { Boton, EmptyState } from "@/components/ui";
import { IconoFiltro, IconoTendencias } from "@/components/ui/Iconos";
import { tendenciasCacheadas } from "@/lib/data/cache";
import { sinPartidosEmpezados } from "@/lib/data/tendencias";
import { ALCANCES } from "@/lib/engine/ventanas";
import { fechaMadrid } from "@/lib/fechas";
import { formatFechaHora, formatLinea, formatNumeroCompacto, formatPct } from "@/lib/format";
import { metaPagina } from "@/lib/sitio";
import {
  cambiarFiltros,
  CONDICIONES_TENDENCIAS,
  filtrosPorDefecto,
  HIT_RATES_MIN,
  LINEA_MIN,
  MERCADOS_TENDENCIA_EQUIPO,
  MERCADOS_TENDENCIA_JUGADOR,
  parsearFiltrosTendencias,
  pasoLinea,
  POR_PAGINA,
  RANGOS_DIAS,
  serializarFiltrosTendencias,
  type FiltrosTendencias as Filtros,
} from "@/lib/tendencias";

export const metadata: Metadata = metaPagina({
  titulo: "Tendencias",
  descripcion:
    "Jugadores y equipos con mejor hit rate por mercado y línea en los próximos partidos de 7 ligas: remates, faltas, tarjetas, córners, goles y BTTS. Estimaciones estadísticas, no garantías.",
  ruta: "/tendencias",
});

export default function TendenciasPage({ searchParams }: PageProps<"/tendencias">) {
  return (
    <>
      <header className="mb-4 lg:mb-5">
        <h1 className="text-title text-t1 lg:text-display">Tendencias</h1>
        {/* En móvil se omite: el primer hit rate sube por encima del pliegue. */}
        <p className="mt-1 hidden text-body text-t2 sm:block">Quién supera la línea con más frecuencia antes de su próximo partido.</p>
      </header>
      <Suspense fallback={<EsqueletoTendencias />}>
        <Tendencias searchParams={searchParams} />
      </Suspense>
    </>
  );
}

function url(f: Filtros): string {
  const qs = serializarFiltrosTendencias(f);
  return qs ? `/tendencias?${qs}` : "/tendencias";
}

/** Acción del vacío: el cambio más pequeño que relaja el filtro más restrictivo. */
function relajar(f: Filtros): { etiqueta: string; f: Filtros } | null {
  const hrPct = Math.round(f.hrMin * 100);
  const inferior = [...HIT_RATES_MIN].reverse().find((h) => Math.round(h * 100) < hrPct);
  if (hrPct > 50 && inferior !== undefined) return { etiqueta: `Bajar a hit ≥ ${Math.round(inferior * 100)} %`, f: cambiarFiltros(f, { hrMin: inferior }) };
  if (f.mercado !== "btts" && f.linea > LINEA_MIN) {
    const l = pasoLinea(f.linea, -1);
    return { etiqueta: `Bajar la línea a ${formatNumeroCompacto(l, 1)}`, f: cambiarFiltros(f, { linea: l }) };
  }
  if (f.titulares) return { etiqueta: "Quitar «Solo titulares»", f: cambiarFiltros(f, { titulares: false }) };
  if (f.cond !== "todos") return { etiqueta: "Contar casa y fuera", f: cambiarFiltros(f, { cond: "todos" }) };
  if (inferior !== undefined) return { etiqueta: inferior === 0 ? "Quitar el hit rate mínimo" : `Bajar a hit ≥ ${Math.round(inferior * 100)} %`, f: cambiarFiltros(f, { hrMin: inferior }) };
  return null;
}

async function Tendencias({ searchParams }: { searchParams: PageProps<"/tendencias">["searchParams"] }) {
  const f = parsearFiltrosTendencias(await searchParams);
  await connection();
  // El día civil entra en la clave de caché y los partidos ya empezados se filtran con la hora real.
  const ahora = new Date();
  const r = sinPartidosEmpezados(await tendenciasCacheadas(f, fechaMadrid(ahora)), ahora);
  const ligaPorId = new Map(r.ligas.map((l) => [l.id, l]));
  const nombre = (id: number) => r.equipos[id]?.nombre ?? "—";
  const opcionesPartido = r.partidos.map((p) => ({
    id: p.id,
    liga_id: p.liga_id,
    etiqueta: `${nombre(p.local_id)} – ${nombre(p.visitante_id)} · ${formatFechaHora(p.fecha_utc)}`,
  }));
  const mercado =
    (f.vista === "equipos" ? MERCADOS_TENDENCIA_EQUIPO : MERCADOS_TENDENCIA_JUGADOR).find((m) => m.clave === f.mercado)?.etiqueta ?? f.mercado;
  const ventana = f.ventana === "temporada" ? "Temporada" : f.ventana;
  const rango = RANGOS_DIAS.find((x) => x.clave === f.dias)?.etiqueta.toLowerCase();
  const cond = CONDICIONES_TENDENCIAS.find((c) => c.clave === f.cond);
  const sujeto = f.vista === "jugadores" ? (r.total === 1 ? "jugador" : "jugadores") : r.total === 1 ? "equipo" : "equipos";
  const lineaTxt = f.mercado === "btts" ? "(sí)" : formatLinea(f.linea).toLowerCase();
  const extras = [
    f.hrMin > 0 ? `hit ≥ ${formatPct(f.hrMin, 0)}` : null,
    f.titulares ? "solo titulares" : null,
    cond && cond.clave !== "todos" ? cond.descripcion.toLowerCase() : null,
    f.alcance !== "liga" ? ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta.toLowerCase() : null,
    f.liga !== null ? ligaPorId.get(f.liga)?.nombre : null,
    `${r.partidosAnalizados} ${r.partidosAnalizados === 1 ? "partido" : "partidos"} (${rango})`,
  ].filter(Boolean);
  const relajado = relajar(f);
  const porDefecto = cambiarFiltros(filtrosPorDefecto(f.vista), { mercado: f.mercado, dias: f.dias });

  return (
    <div className="group">
      <FiltrosTendencias filtros={f} ligas={r.ligas.map((l) => ({ id: l.id, nombre: l.nombre }))} partidos={opcionesPartido} total={r.total} />

      <div
        id={ID_RESULTADOS}
        role="tabpanel"
        aria-labelledby={`${ID_RESULTADOS}-tab-${f.mercado}`}
        className="transition-opacity duration-180 group-has-[[data-pending]]:pointer-events-none group-has-[[data-pending]]:opacity-50"
      >
        {r.partidosAnalizados === 0 ? (
          <EmptyState
            icono={<IconoTendencias />}
            titulo="No quedan partidos por jugar en este rango"
            descripcion={f.liga !== null ? "Amplía el rango de días o mira todas las ligas." : "Amplía el rango de días para ver los próximos partidos."}
            accion={
              <>
                {f.dias !== "7d" ? (
                  <Boton variante="primario" href={url(cambiarFiltros(f, { dias: "7d" }))}>
                    Ver los próximos 7 días
                  </Boton>
                ) : null}
                {f.liga !== null ? <Boton href={url(cambiarFiltros(f, { liga: null }))}>Todas las ligas</Boton> : null}
              </>
            }
          />
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 lg:mb-4">
              <p className="text-body text-t2" aria-live="polite">
                <strong className="font-semibold text-t1">
                  <span data-num>{r.total}</span> {sujeto}
                </strong>
                <span className="text-t3"> · </span>
                <span className="text-t1">
                  {mercado} {lineaTxt}
                </span>
                <span className="text-t3"> · </span>
                <span className="text-t1">{ventana}</span>
                <span className="text-small text-t3"> · {extras.join(" · ")}</span>
              </p>
              {r.items.length ? <LeyendaTira minutos={f.vista === "jugadores"} /> : null}
            </div>

            {r.items.length === 0 ? (
              <EmptyState
                icono={<IconoFiltro />}
                titulo="Nadie llega a ese hit rate con estos filtros"
                descripcion="Baja el hit rate mínimo o cambia la línea."
                accion={
                  <>
                    {relajado ? (
                      <Boton variante="primario" href={url(relajado.f)}>
                        {relajado.etiqueta}
                      </Boton>
                    ) : null}
                    <Boton href={url(porDefecto)}>Restablecer filtros</Boton>
                  </>
                }
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
                {r.items.map((t) => (
                  <li key={t.clave} className="flex">
                    <TarjetaTendencia t={t} filtros={f} equipos={r.equipos} ligaNombre={ligaPorId.get(t.proximo.liga_id)?.nombre ?? ""} />
                  </li>
                ))}
              </ul>
            )}

            {r.total > r.items.length ? (
              <div className="mt-6 flex flex-col items-center gap-1.5">
                <Boton href={url({ ...f, n: f.n + POR_PAGINA })}>Mostrar {Math.min(POR_PAGINA, r.total - r.items.length)} más</Boton>
                <p data-num className="text-small text-t3">
                  {r.items.length} de {r.total}
                </p>
              </div>
            ) : null}
            <p className="mt-8 max-w-3xl text-small text-t3">
              Hit rate = partidos en los que superó la línea / partidos con dato en la ventana (mínimo 3); con «Solo titulares» los
              partidos como suplente no cuentan. «Temp.» es la temporada completa con los mismos filtros; «p modelo» es la estimación
              estadística para su próximo partido y «Desde» la cuota mínima rentable según tus filtros de{" "}
              <Link href="/seguimiento/banca" className="text-t2 underline decoration-line-2 underline-offset-2 hover:text-t1">
                banca
              </Link>
              . Rachas pasadas no garantizan resultados futuros.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
