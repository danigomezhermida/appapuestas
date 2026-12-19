import type { NextRequest } from "next/server";
import { compactarBusqueda } from "@/lib/busqueda";
import { busquedaCacheada } from "@/lib/data/cache";

export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  try {
    // Normalizar la clave de caché: mismas letras ⇒ misma entrada.
    const r = await busquedaCacheada(q.trim().toLowerCase());
    return Response.json(compactarBusqueda(r), { headers: { "Cache-Control": "public, max-age=60, stale-while-revalidate=300" } });
  } catch {
    return Response.json({ error: "No se pudo completar la búsqueda." }, { status: 502 });
  }
}
