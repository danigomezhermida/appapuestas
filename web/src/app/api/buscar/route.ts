import type { NextRequest } from "next/server";
import { fechaMadrid } from "@/lib/fechas";
import { buscarTodo } from "./catalogo";

/**
 * Búsqueda global: jugadores, equipos, partidos (hoy y próximos 7 días, por nombre de equipo)
 * y árbitros. Coincidencia sin acentos ni mayúsculas.
 */
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  try {
    const r = await buscarTodo(q.trim().toLowerCase(), fechaMadrid(new Date()));
    return Response.json(r, { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
  } catch {
    return Response.json({ error: "No se pudo completar la búsqueda." }, { status: 502 });
  }
}
