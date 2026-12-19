import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { SupabaseDataSource } from "./supabase";

type Ruta = (url: URL) => unknown;

function fuente(rutas: Record<string, Ruta>) {
  const llamadas: URL[] = [];
  const f = async (input: RequestInfo | URL) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    llamadas.push(url);
    const h = rutas[url.pathname.split("/").pop() as string];
    return new Response(JSON.stringify(h ? h(url) : []), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const cliente = createClient("https://demo.supabase.co", "anon", {
    auth: { persistSession: false },
    global: { fetch: f as typeof fetch },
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
  actualizado_en: "x",
});

describe("SupabaseDataSource · árbitros (fetch simulado)", () => {
  it("getMediasArbitrajeLiga: filtra liga/temporada/stats_completas y promedia por partido", async () => {
    const { ds, llamadas } = fuente({
      partidos: () => [
        { id: 1, temporada: "2026-27", stats_completas: true, penaltis_local: 1, penaltis_visitante: 0 },
        { id: 2, temporada: "2026-27", stats_completas: true, penaltis_local: 0, penaltis_visitante: 0 },
      ],
      stats_equipo_partido: () => [
        { partido_id: 1, faltas_cometidas: 10, amarillas: 2, rojas: 0 },
        { partido_id: 1, faltas_cometidas: 12, amarillas: 1, rojas: 1 },
        { partido_id: 2, faltas_cometidas: "8", amarillas: 1, rojas: 0 },
        { partido_id: 2, faltas_cometidas: 10, amarillas: 2, rojas: 0 },
      ],
    });
    const m = await ds.getMediasArbitrajeLiga(1, "2026-27");
    expect(m).toEqual({
      liga_id: 1,
      temporada: "2026-27",
      partidos: 2,
      faltas_pp: 20,
      amarillas_pp: 3,
      rojas_pp: 0.5,
      tarjetas_pp: 3.5,
      penaltis_pp: 0.5,
    });
    const qp = llamadas.find((u) => u.pathname.endsWith("/partidos"))!;
    expect(qp.searchParams.get("liga_id")).toBe("eq.1");
    expect(qp.searchParams.get("temporada")).toBe("eq.2026-27");
    expect(qp.searchParams.get("stats_completas")).toBe("eq.true");
    const qs = llamadas.find((u) => u.pathname.endsWith("/stats_equipo_partido"))!;
    expect(qs.searchParams.get("liga_id")).toBe("eq.1");
    // caché: la segunda llamada no vuelve a consultar
    const antes = llamadas.length;
    await ds.getMediasArbitrajeLiga(1, "2026-27");
    expect(llamadas.length).toBe(antes);
  });

  it("getMediasArbitrajeLiga sin partidos ⇒ null", async () => {
    const { ds } = fuente({});
    expect(await ds.getMediasArbitrajeLiga(2, "2026-27")).toBeNull();
  });

  it("getUltimosPartidosArbitro: filtro opcional de temporada, límite y totales del partido", async () => {
    const partido = {
      id: 9,
      liga_id: 1,
      temporada: "2025-26",
      fecha_utc: "2026-03-01T20:00:00Z",
      local_id: 10,
      visitante_id: 11,
      arbitro_id: 5,
      estado: "finalizado",
      tipo_once: "oficial",
      stats_completas: true,
      penaltis_local: 1,
      penaltis_visitante: 1,
    };
    const { ds, llamadas } = fuente({
      partidos: () => [partido],
      ligas: () => [liga],
      equipos: () => [equipo(10), equipo(11)],
      arbitros: () => [{ id: 5, fuente_id: "fotmob:ref:5", nombre: "Árbitro", pais: null }],
      stats_equipo_partido: () => [
        { partido_id: 9, faltas_cometidas: 11, amarillas: 3, rojas: 0 },
        { partido_id: 9, faltas_cometidas: null, amarillas: 1, rojas: 1 },
      ],
    });
    const r = await ds.getUltimosPartidosArbitro(5, 20, "2025-26");
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ faltas: 11, amarillas: 4, rojas: 1, penaltis: 2 });
    expect(r[0].partido.local.nombre).toBe("Equipo 10");
    const q = llamadas.find((u) => u.pathname.endsWith("/partidos"))!;
    expect(q.searchParams.get("arbitro_id")).toBe("eq.5");
    expect(q.searchParams.get("temporada")).toBe("eq.2025-26");
    expect(q.searchParams.get("limit")).toBe("20");

    await ds.getUltimosPartidosArbitro(5, 3);
    const q2 = llamadas.filter((u) => u.pathname.endsWith("/partidos")).pop()!;
    expect(q2.searchParams.get("temporada")).toBeNull();
  });
});
