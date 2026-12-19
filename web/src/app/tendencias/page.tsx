import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EsqueletoTendencias } from "@/components/ui/esqueletos";
import { FiltrosTendencias } from "@/components/tendencias/FiltrosTendencias";
import { TarjetaTendencia } from "@/components/tendencias/TarjetaTendencia";
import { LeyendaTira } from "@/components/tendencias/TiraPartidos";
import { CabeceraPagina, Tarjeta } from "@/components/ui/basicos";
import { tendenciasCacheadas } from "@/lib/data/cache";
import { sinPartidosEmpezados } from "@/lib/data/tendencias";
import { fechaMadrid } from "@/lib/fechas";
import { ALCANCES } from "@/lib/engine/ventanas";
import { metaPagina } from "@/lib/sitio";
import { formatFechaHora, formatLinea, formatPct } from "@/lib/format";
import {
  cambiarFiltros,
  CONDICIONES_TENDENCIAS,
  MERCADOS_TENDENCIA_EQUIPO,
  MERCADOS_TENDENCIA_JUGADOR,
  parsearFiltrosTendencias,
  POR_PAGINA,
  RANGOS_DIAS,
  serializarFiltrosTendencias,
  VENTANAS_TENDENCIAS,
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
      <CabeceraPagina
        titulo="Tendencias"
        subtitulo="Quién supera la línea con más frecuencia antes de su próximo partido. Temporada actual y solo liga por defecto."
      />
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
  const ventana = VENTANAS_TENDENCIAS.find((v) => v.clave === f.ventana)?.etiqueta;
  const rango = RANGOS_DIAS.find((x) => x.clave === f.dias)?.etiqueta.toLowerCase();
  const cond = CONDICIONES_TENDENCIAS.find((c) => c.clave === f.cond);
  const sujeto = f.vista === "jugadores" ? (r.total === 1 ? "jugador" : "jugadores") : r.total === 1 ? "equipo" : "equipos";

  return (
    <div className="group">
      <FiltrosTendencias filtros={f} ligas={r.ligas.map((l) => ({ id: l.id, nombre: l.nombre }))} partidos={opcionesPartido} />

      <div className="transition-opacity duration-200 group-has-[[data-pending]]:pointer-events-none group-has-[[data-pending]]:opacity-50">
        {r.partidosAnalizados === 0 ? (
          <Tarjeta className="p-8 text-center">
            <p className="font-medium text-texto">No quedan partidos por jugar en este rango.</p>
            <p className="mt-1 text-sm text-texto-2">
              Prueba con{" "}
              <Link className="font-medium text-acento hover:underline" href={url(cambiarFiltros(f, { dias: "7d" }))} scroll={false}>
                los próximos 7 días
              </Link>
              {f.liga !== null ? (
                <>
                  {" "}o con{" "}
                  <Link className="font-medium text-acento hover:underline" href={url(cambiarFiltros(f, { liga: null }))} scroll={false}>
                    todas las ligas
                  </Link>
                </>
              ) : null}
              .
            </p>
          </Tarjeta>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <p className="text-sm text-texto-2" aria-live="polite">
                <strong className="num font-semibold text-texto">{r.total}</strong> {sujeto} con hit rate{" "}
                {f.hrMin > 0 ? `≥ ${formatPct(f.hrMin, 0)}` : "cualquiera"} en{" "}
                <strong className="font-semibold text-texto">
                  {mercado} {f.mercado === "btts" ? "(Sí)" : formatLinea(f.linea).toLowerCase()}
                </strong>{" "}
                · {ventana}
                {f.titulares ? " · solo titulares" : ""}
                {f.alcance !== "liga" ? ` · ${ALCANCES.find((a) => a.clave === f.alcance)?.etiqueta.toLowerCase()}` : ""}
                {cond && cond.clave !== "todos" ? ` · ${cond.descripcion.toLowerCase()}` : ""} · {r.partidosAnalizados}{" "}
                {r.partidosAnalizados === 1 ? "partido" : "partidos"} ({rango})
              </p>
              <LeyendaTira minutos={f.vista === "jugadores"} />
            </div>

            {r.items.length === 0 ? (
              <Tarjeta className="p-8 text-center">
                <p className="font-medium text-texto">Nadie llega a ese hit rate con estos filtros.</p>
                <p className="mt-1 text-sm text-texto-2">
                  Baja el{" "}
                  <Link className="font-medium text-acento hover:underline" href={url(cambiarFiltros(f, { hrMin: 0.5 }))} scroll={false}>
                    hit rate mínimo
                  </Link>{" "}
                  o la línea, o amplía la ventana.
                </p>
              </Tarjeta>
            ) : (
              <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {r.items.map((t) => (
                  <li key={t.clave} className="flex">
                    <TarjetaTendencia t={t} filtros={f} equipos={r.equipos} ligaNombre={ligaPorId.get(t.proximo.liga_id)?.nombre ?? ""} />
                  </li>
                ))}
              </ul>
            )}

            {r.total > r.items.length ? (
              <div className="mt-5 flex flex-col items-center gap-1">
                <Link
                  href={url({ ...f, n: f.n + POR_PAGINA })}
                  scroll={false}
                  className="inline-flex h-10 items-center rounded-lg border border-borde-fuerte bg-superficie-2 px-4 text-sm font-semibold text-texto hover:border-acento/50 hover:text-acento"
                >
                  Mostrar {Math.min(POR_PAGINA, r.total - r.items.length)} más
                </Link>
                <p className="num text-xs text-texto-3">
                  {r.items.length} de {r.total}
                </p>
              </div>
            ) : null}
            <p className="mt-6 text-xs leading-relaxed text-texto-3">
              Hit rate = partidos en los que superó la línea / partidos con dato en la ventana (mínimo 3); con «Solo
              titulares» los partidos como suplente no cuentan. Debajo, la temporada completa con los mismos filtros. «Modelo» es la
              estimación estadística del modelo para su próximo partido y la cuota mínima rentable usa tus filtros de{" "}
              <Link href="/seguimiento/banca" className="underline underline-offset-2 hover:text-acento">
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
