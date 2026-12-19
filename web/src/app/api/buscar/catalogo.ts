/**
 * Catálogos cacheados para la búsqueda global (Command Bar): partidos de hoy y los próximos
 * 7 días, y árbitros con partidos recientes o próximos. La consulta se filtra fuera de la
 * caché (clave = día civil de Madrid), así que todas las búsquedas comparten la misma entrada.
 */
import { cacheLife } from "next/cache";
import type { PartidoDetalle } from "@/lib/data";
import { busquedaCacheada } from "@/lib/data/cache";
import { getDataSource } from "@/lib/data";
import { rangoDiasMadrid, sumarDias } from "@/lib/fechas";
import { coincide, normalizar, type ArbitroBusqueda, type PartidoBusqueda, type ResultadosBusqueda } from "@/components/shell/comandos/tipos";

const DIAS_PROXIMOS = 7;
/** Ventana hacia atrás para descubrir árbitros activos. */
const DIAS_ARBITROS = 120;
const LIMITE = 8;

function compactarPartido(p: PartidoDetalle): PartidoBusqueda {
  return {
    id: p.id,
    fecha_utc: p.fecha_utc,
    estado: p.estado,
    liga: p.liga.nombre,
    local: { id: p.local.id, nombre: p.local.nombre, escudo_url: p.local.escudo_url },
    visitante: { id: p.visitante.id, nombre: p.visitante.nombre, escudo_url: p.visitante.escudo_url },
    goles_local: p.goles_local,
    goles_visitante: p.goles_visitante,
  };
}

export async function partidosProximos(hoy: string): Promise<PartidoBusqueda[]> {
  "use cache";
  cacheLife("jornada");
  const r = rangoDiasMadrid(hoy, sumarDias(hoy, DIAS_PROXIMOS));
  const ps = await getDataSource().getPartidos(r);
  return ps
    .filter((p) => p.estado !== "cancelado")
    .sort((a, b) => a.fecha_utc.localeCompare(b.fecha_utc) || a.id - b.id)
    .map(compactarPartido);
}

export async function arbitrosActivos(hoy: string): Promise<ArbitroBusqueda[]> {
  "use cache";
  cacheLife("catalogo");
  const r = rangoDiasMadrid(sumarDias(hoy, -DIAS_ARBITROS), sumarDias(hoy, DIAS_PROXIMOS));
  const ps = await getDataSource().getPartidos(r);
  const mapa = new Map<number, { a: ArbitroBusqueda; ligas: Map<string, number> }>();
  for (const p of ps) {
    if (!p.arbitro) continue;
    let e = mapa.get(p.arbitro.id);
    if (!e) {
      e = { a: { id: p.arbitro.id, nombre: p.arbitro.nombre, pais: p.arbitro.pais, liga: null, partidos: 0 }, ligas: new Map() };
      mapa.set(p.arbitro.id, e);
    }
    e.a.partidos++;
    e.ligas.set(p.liga.nombre, (e.ligas.get(p.liga.nombre) ?? 0) + 1);
  }
  return [...mapa.values()].map(({ a, ligas }) => ({ ...a, liga: [...ligas.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null }));
}

function puntuar(nombre: string, q: string): number {
  const n = normalizar(nombre);
  const t = normalizar(q);
  return n.startsWith(t) ? 0 : n.includes(` ${t}`) ? 1 : 2;
}

export async function buscarTodo(q: string, hoy: string): Promise<ResultadosBusqueda> {
  const term = normalizar(q);
  if (term.length < 2) return { jugadores: [], equipos: [], partidos: [], arbitros: [] };
  const [base, partidos, arbitros] = await Promise.all([
    busquedaCacheada(term),
    partidosProximos(hoy).catch(() => [] as PartidoBusqueda[]),
    arbitrosActivos(hoy).catch(() => [] as ArbitroBusqueda[]),
  ]);
  return {
    jugadores: base.jugadores.map((j) => ({
      id: j.id,
      nombre: j.nombre,
      posicion: j.posicion,
      dorsal: j.dorsal,
      foto_url: j.foto_url,
      equipo: j.equipo ? { id: j.equipo.id, nombre: j.equipo.nombre, escudo_url: j.equipo.escudo_url } : null,
      liga: j.liga?.nombre ?? null,
    })),
    equipos: base.equipos.map((e) => ({ id: e.id, nombre: e.nombre, escudo_url: e.escudo_url, liga: e.liga?.nombre ?? null })),
    partidos: partidos.filter((p) => coincide(`${p.local.nombre} ${p.visitante.nombre} vs ${p.liga}`, term)).slice(0, 6),
    arbitros: arbitros
      .filter((a) => coincide(a.nombre, term))
      .sort((a, b) => puntuar(a.nombre, term) - puntuar(b.nombre, term) || b.partidos - a.partidos)
      .slice(0, LIMITE),
  };
}
