import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { SupabaseDataSource } from "./supabase";

type Ruta = (url: URL) => unknown;

/** fetch falso que responde según la tabla/vista pedida y registra las URLs. */
function fakeFetch(rutas: Record<string, Ruta>) {
  const llamadas: URL[] = [];
  const f = async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    llamadas.push(url);
    const tabla = url.pathname.split("/").pop() as string;
    const h = rutas[tabla];
    const body = h ? h(url) : [];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { f: f as typeof fetch, llamadas };
}

function fuente(rutas: Record<string, Ruta>) {
  const { f, llamadas } = fakeFetch(rutas);
  const cliente = createClient("https://demo.supabase.co", "anon", {
    auth: { persistSession: false },
    global: { fetch: f },
  });
  return { ds: new SupabaseDataSource("https://demo.supabase.co", "anon", cliente), llamadas };
}

const liga = {
  id: 1,
  slug: "premier-league",
  nombre: "Premier League",
  pais: "Inglaterra",
  nivel: 1,
  tipo: "liga",
  fuente_id: "fotmob:47",
  activa: true,
  orden: 1,
};
const equipo = (id: number) => ({
  id,
  fuente_id: `fotmob:${id}`,
  nombre: `Equipo ${id}`,
  nombre_corto: null,
  escudo_url: null,
  liga_id: 1,
  actualizado_en: "2026-12-01T00:00:00Z",
});

describe("SupabaseDataSource (con fetch simulado)", () => {
  it("getPartidos: filtra por rango, une liga/equipos/árbitro y ordena", async () => {
    const { ds, llamadas } = fuente({
      ligas: () => [liga],
      partidos: () => [
        {
          id: 2,
          liga_id: 1,
          temporada: "2026-27",
          fecha_utc: "2026-12-19T20:00:00Z",
          local_id: 10,
          visitante_id: 11,
          arbitro_id: 5,
          estado: "programado",
          tipo_once: "previsto",
          stats_completas: false,
        },
        {
          id: 1,
          liga_id: 1,
          temporada: "2026-27",
          fecha_utc: "2026-12-19T15:00:00Z",
          local_id: 12,
          visitante_id: 13,
          arbitro_id: null,
          estado: "programado",
          tipo_once: "ninguno",
          stats_completas: false,
        },
      ],
      equipos: () => [equipo(10), equipo(11), equipo(12), equipo(13)],
      arbitros: () => [{ id: 5, fuente_id: "fotmob:ref:x", nombre: "Árbitro X", pais: null }],
    });
    const ps = await ds.getPartidos({ desde: "2026-12-18T23:00:00.000Z", hasta: "2026-12-19T23:00:00.000Z" });
    expect(ps.map((p) => p.id)).toEqual([1, 2]);
    expect(ps[1].local.nombre).toBe("Equipo 10");
    expect(ps[1].arbitro?.nombre).toBe("Árbitro X");
    expect(ps[0].arbitro).toBeNull();
    const q = llamadas.find((u) => u.pathname.endsWith("/partidos"))!;
    expect(q.searchParams.getAll("fecha_utc")).toEqual(["gte.2026-12-18T23:00:00.000Z", "lt.2026-12-19T23:00:00.000Z"]);
  });

  it("numeric en texto se convierte a número", async () => {
    const { ds } = fuente({
      v_liga_medias: () => [
        { liga_id: 1, temporada: "2026-27", condicion: "total", filas: 300, goles: "1.412", corners: "5.100", posesion: "50.000" },
      ],
    });
    const [m] = await ds.getLigaMedias(1, "2026-27");
    expect(m.goles).toBe(1.412);
    expect(m.temporada).toBe("2026-27");
  });

  it("paginación de 1000 filas", async () => {
    const { ds, llamadas } = fuente({
      stats_jugador_partido: (url) => {
        const rango = url.searchParams.get("offset");
        const offset = Number(rango ?? 0);
        const n = Math.max(0, Math.min(1000, 1250 - offset));
        return Array.from({ length: n }, (_, i) => ({ partido_id: offset + i, jugador_id: 1, minutos: 90, posicion: "DEL", remates: 2 }));
      },
    });
    const filas = await ds.getStatsJugadoresLiga(1, "2026-27");
    expect(filas).toHaveLength(1250);
    expect(new Set(filas.map((f) => f.partido_id)).size).toBe(1250);
    // 1ª página sola; al venir llena, las siguientes 4 a la vez (en paralelo).
    expect(llamadas.filter((u) => u.pathname.endsWith("/stats_jugador_partido"))).toHaveLength(5);
  });

  it("buscar: escapa comodines y une equipo + liga", async () => {
    const { ds, llamadas } = fuente({
      ligas: () => [liga],
      jugadores: () => [
        {
          id: 7,
          fuente_id: "fotmob:7",
          nombre: "Jugador 100%",
          equipo_id: 10,
          posicion: "DEL",
          dorsal: 9,
          foto_url: null,
          activo: true,
          actualizado_en: "x",
        },
      ],
      equipos: () => [equipo(10)],
    });
    const r = await ds.buscar("100%");
    expect(r.jugadores[0].equipo?.id).toBe(10);
    expect(r.jugadores[0].liga?.nombre).toBe("Premier League");
    const q = llamadas.find((u) => u.pathname.endsWith("/jugadores"))!;
    expect(decodeURIComponent(q.search)).toContain("nombre=ilike.%100\\%%");
    expect((await ds.buscar("a")).jugadores).toEqual([]);
  });

  it("getDatosResolucion sólo pide stats de partidos completos", async () => {
    const { ds, llamadas } = fuente({
      partidos: () => [
        { id: 1, estado: "finalizado", stats_completas: true, local_id: 10, visitante_id: 11 },
        { id: 2, estado: "programado", stats_completas: false, local_id: 12, visitante_id: 13 },
      ],
      stats_equipo_partido: () => [
        { partido_id: 1, equipo_id: 10 },
        { partido_id: 1, equipo_id: 11 },
      ],
      stats_jugador_partido: () => [{ partido_id: 1, jugador_id: 7, minutos: 90 }],
    });
    const d = await ds.getDatosResolucion([1, 2], [7]);
    expect(d.partidos).toHaveLength(2);
    expect(d.statsEquipo).toHaveLength(2);
    expect(d.statsJugador).toHaveLength(1);
    const q = llamadas.find((u) => u.pathname.endsWith("/stats_equipo_partido"))!;
    expect(decodeURIComponent(q.search)).toContain("partido_id=in.(1)");
  });

  it("getStatsEquipos: filtra por equipos y temporada", async () => {
    const { ds, llamadas } = fuente({
      stats_equipo_partido: () => [{ partido_id: 1, equipo_id: 10, goles: "2", temporada: "2026-27" }],
    });
    expect(await ds.getStatsEquipos([], "2026-27")).toEqual([]);
    const filas = await ds.getStatsEquipos([10, 11], "2026-27");
    expect(filas[0].goles).toBe(2);
    const q = llamadas.find((u) => u.pathname.endsWith("/stats_equipo_partido"))!;
    expect(decodeURIComponent(q.search)).toContain("equipo_id=in.(10,11)");
    expect(q.searchParams.get("temporada")).toBe("eq.2026-27");
  });

  it("temporada actual: máxima de partidos o por fecha", async () => {
    const { ds } = fuente({ partidos: () => [{ temporada: "2026-27" }] });
    expect(await ds.getTemporadaActual(1)).toBe("2026-27");
  });

  it("propaga errores de PostgREST", async () => {
    const cliente = createClient("https://demo.supabase.co", "anon", {
      auth: { persistSession: false },
      global: {
        fetch: (async () =>
          new Response(JSON.stringify({ message: "permiso denegado", code: "42501" }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          })) as typeof fetch,
      },
    });
    const ds = new SupabaseDataSource("https://demo.supabase.co", "anon", cliente);
    await expect(ds.getLigas()).rejects.toThrow(/permiso denegado/);
  });
});
