import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { EsqueletoJornada } from "@/components/ui/esqueletos";
import { CabeceraPagina, cx, Escudo, InsigniaOnce, Insignia, Tarjeta } from "@/components/ui/basicos";
import type { PartidoDetalle } from "@/lib/data";
import { jornadaCacheada } from "@/lib/data/cache";
import { metaPagina } from "@/lib/sitio";
import { claveVista } from "@/lib/data/jornada";
import { fechaMadrid, sumarDias } from "@/lib/fechas";
import { metricasCruce, type MetricasCruce, type MetricasLado } from "@/lib/contexto";
import { etiquetaDia, formatFechaLarga, formatHora, formatNumero } from "@/lib/format";

export const metadata: Metadata = metaPagina({
  titulo: "Jornada",
  descripcion:
    "Partidos de hoy y de los próximos días de 7 ligas, ordenados por liga y hora, con goles, xG, córners y BTTS de local en casa y visitante fuera. Estimaciones estadísticas, no garantías.",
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


async function Jornada({ searchParams }: { searchParams: PageProps<"/">["searchParams"] }) {
  const sp = await searchParams;
  await connection();
  // «Hoy» se resuelve fuera de la caché: a medianoche cambia la clave y no se sirve el día anterior.
  const { ahora: ahoraIso, hoy, fecha: pedida, partidos, vistas, vistasAFecha } = await jornadaCacheada(
    typeof sp.fecha === "string" ? sp.fecha : null,
    fechaMadrid(new Date()),
  );
  const ahora = new Date(ahoraIso);

  // Agrupado por liga (orden de ligas.orden) y, dentro, por hora de inicio.
  const porLiga = new Map<number, PartidoDetalle[]>();
  for (const p of [...partidos].sort((a, b) => a.liga.orden - b.liga.orden || a.fecha_utc.localeCompare(b.fecha_utc) || a.id - b.id)) {
    const l = porLiga.get(p.liga_id);
    if (l) l.push(p);
    else porLiga.set(p.liga_id, [p]);
  }
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(hoy, i));

  return (
    <>
      <CabeceraPagina
        titulo="Jornada"
        subtitulo={
          <span className="first-letter:uppercase">
            {formatFechaLarga(`${pedida}T12:00:00Z`)} · {partidos.length} {partidos.length === 1 ? "partido" : "partidos"}
          </span>
        }
      />
      <nav aria-label="Elegir día" className="-mx-4 mb-5 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
        {dias.map((d) => (
          <Link
            key={d}
            href={d === hoy ? "/" : `/?fecha=${d}`}
            aria-current={d === pedida ? "date" : undefined}
            className={cx(
              "flex h-10 shrink-0 items-center rounded-lg border px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-offset-[-2px] lg:h-[34px]",
              d === pedida
                ? "border-acento/40 bg-acento-suave text-acento"
                : "border-borde bg-superficie text-texto-2 hover:border-borde-fuerte hover:text-texto",
            )}
          >
            <span className="first-letter:uppercase">{etiquetaDia(d, ahora)}</span>
          </Link>
        ))}
        <form action="/" className="relative flex shrink-0 items-center gap-1.5">
          <label htmlFor="fecha-jornada" className="sr-only">
            Otra fecha
          </label>
          <input
            id="fecha-jornada"
            type="date"
            name="fecha"
            defaultValue={pedida}
            className="h-10 lg:h-[34px] rounded-lg border border-borde bg-superficie px-2 text-base lg:text-sm text-texto-2 [color-scheme:dark]"
          />
          <button type="submit" className="h-10 min-w-10 lg:h-[34px] lg:min-w-0 rounded-lg border border-borde bg-superficie px-3 text-sm font-medium text-texto-2 hover:text-texto">
            Ir
          </button>
        </form>
      </nav>

      {partidos.length === 0 ? (
        <Tarjeta className="p-8 text-center">
          <p className="font-medium text-texto">No hay partidos de las 7 ligas este día.</p>
          <p className="mt-1 text-sm text-texto-2">Prueba con otra fecha del selector.</p>
        </Tarjeta>
      ) : (
        <div className="grid items-start gap-4">
          {[...porLiga.values()].map((lista) => (
            <Tarjeta key={lista[0].liga_id} className="overflow-hidden">
              <h2 className="flex items-center justify-between border-b border-borde bg-superficie-2/60 px-4 py-2.5 text-sm">
                <span className="font-semibold text-texto">{lista[0].liga.nombre}</span>
                <span className="text-xs text-texto-3">
                  {lista[0].liga.pais} · {lista.length} {lista.length === 1 ? "partido" : "partidos"}
                </span>
              </h2>
              <CabeceraMetricas />
              <ul className="divide-y divide-borde">
                {lista.map((p) => (
                  <li key={p.id}>
                    <FilaPartido p={p} m={metricasCruce(vistas[claveVista(p.liga_id, p.temporada)] ?? [], p.local_id, p.visitante_id)} />
                  </li>
                ))}
              </ul>
            </Tarjeta>
          ))}
          <p className="text-[11px] text-texto-3">
            Medias por partido de la temporada (solo liga)
            {vistasAFecha ? ", con los partidos jugados antes de este día" : ""}. Estimaciones estadísticas, no garantías.
          </p>
        </div>
      )}
    </>
  );
}

function Marcador({ p }: { p: PartidoDetalle }) {
  if (p.estado === "finalizado" && p.goles_local !== null && p.goles_visitante !== null) {
    return (
      <span className="num text-[15px] font-semibold text-texto">
        {p.goles_local}–{p.goles_visitante}
      </span>
    );
  }
  if (p.estado === "en_juego") return <Insignia tono="rojo">En juego</Insignia>;
  if (p.estado === "aplazado") return <Insignia tono="aviso">Aplazado</Insignia>;
  if (p.estado === "cancelado") return <Insignia tono="aviso">Cancelado</Insignia>;
  return <span className="num text-[15px] font-semibold text-texto">{formatHora(p.fecha_utc)}</span>;
}

/** Columnas de métricas (local en casa · visitante fuera, temporada actual). */
const COLUMNAS: { clave: keyof MetricasLado; corta: string; larga: string; dec: number; pct?: boolean; movil: boolean }[] = [
  { clave: "goles", corta: "GF", larga: "Goles a favor por partido", dec: 1, movil: true },
  { clave: "goles_encajados", corta: "GC", larga: "Goles en contra por partido", dec: 1, movil: true },
  { clave: "xg", corta: "xG", larga: "xG a favor por partido", dec: 2, movil: false },
  { clave: "xga", corta: "xGA", larga: "xG en contra por partido", dec: 2, movil: false },
  { clave: "corners", corta: "Cór.", larga: "Córners a favor por partido", dec: 1, movil: false },
  { clave: "btts_rate", corta: "BTTS", larga: "% de partidos en que marcaron ambos", dec: 0, pct: true, movil: true },
];

const REJILLA =
  "grid grid-cols-[3.25rem_minmax(0,1fr)_repeat(3,2.25rem)] sm:grid-cols-[3.5rem_minmax(0,1fr)_repeat(6,3rem)] items-center gap-x-1.5 sm:gap-x-2";

function CabeceraMetricas() {
  return (
    <div className={cx(REJILLA, "border-b border-borde px-4 py-1.5 text-[11px] font-medium text-texto-3")} aria-hidden="true">
      <span>Hora</span>
      <span className="truncate" title="Local: medias jugando en casa · Visitante: medias jugando fuera (temporada actual)">
        <span className="sm:hidden">Local · Visitante</span>
        <span className="hidden sm:inline">Local en casa · Visitante fuera</span>
      </span>
      {COLUMNAS.map((c) => (
        <span key={c.clave} title={c.larga} className={cx("text-right", !c.movil && "hidden sm:block")}>
          {c.corta}
        </span>
      ))}
    </div>
  );
}

function valorMetrica(m: MetricasLado | null, c: (typeof COLUMNAS)[number]): string {
  const v = m ? m[c.clave] : null;
  if (v === null || v === undefined) return "—";
  return c.pct ? `${Math.round(v * 100)}%` : formatNumero(v, c.dec);
}

function LineaEquipo({ e, m, rol }: { e: PartidoDetalle["local"]; m: MetricasLado | null; rol: string }) {
  return (
    <>
      <p className="flex min-w-0 items-center gap-2 text-sm">
        <Escudo nombre={e.nombre} id={e.id} url={e.escudo_url} size={20} />
        <span className="truncate font-medium text-texto">{e.nombre}</span>
      </p>
      {COLUMNAS.map((c) => (
        <span key={c.clave} className={cx("num text-right text-[13px] text-texto-2", !c.movil && "hidden sm:block")}>
          <span className="sr-only">
            {c.larga} ({rol}):{" "}
          </span>
          {valorMetrica(m, c)}
        </span>
      ))}
    </>
  );
}

function FilaPartido({ p, m }: { p: PartidoDetalle; m: MetricasCruce }) {
  const pie = [
    p.arbitro ? `Árb.: ${p.arbitro.nombre}` : "Árbitro sin designar",
    p.jornada ? `J${p.jornada}` : null,
    m.local && m.visitante ? `${m.local.partidos} PJ en casa · ${m.visitante.partidos} PJ fuera` : null,
  ].filter(Boolean);
  return (
    <Link
      href={`/partido/${p.id}`}
      className="block px-4 py-3 transition-colors duration-150 hover:bg-superficie-2 focus-visible:bg-superficie-2 focus-visible:outline-offset-[-2px]"
    >
      <div className={cx(REJILLA, "gap-y-1.5")}>
        <div className="row-span-2 flex flex-col items-start gap-1 self-start">
          <Marcador p={p} />
          {p.estado === "finalizado" ? <span className="text-[11px] text-texto-3">Final</span> : null}
        </div>
        <LineaEquipo e={p.local} m={m.local} rol="local en casa" />
        <LineaEquipo e={p.visitante} m={m.visitante} rol="visitante fuera" />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 pl-[calc(3.25rem+0.375rem)] text-[11px] text-texto-3 sm:pl-[calc(3.5rem+0.5rem)]">
        {p.estado === "programado" ? <InsigniaOnce tipo={p.tipo_once} /> : null}
        <span className="min-w-0 truncate">{pie.join(" · ")}</span>
      </div>
    </Link>
  );
}
