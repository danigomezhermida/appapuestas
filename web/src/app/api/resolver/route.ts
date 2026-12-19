import type { NextRequest } from "next/server";
import { fuenteDatos } from "@/lib/data";
import { claveCliente, crearLimitador } from "@/lib/servidor/limites";

/** Máximo de ids por petición (evita consultas desmesuradas). */
const MAX_IDS = 200;

function ids(valor: string | null): number[] {
  if (!valor) return [];
  return [
    ...new Set(
      valor
        .split(",")
        .map((x) => Number(x))
        .filter((x) => Number.isInteger(x) && x > 0),
    ),
  ].slice(0, MAX_IDS);
}

/** Ruta pública: tope de peticiones por cliente e instancia (el cliente la llama al cargar páginas). */
const limitador = crearLimitador({ max: 30, ventanaMs: 60_000 });

/** Datos para resolver líneas locales: GET /api/resolver?partidos=1,2&jugadores=3,4 */
export async function GET(req: NextRequest) {
  if (!limitador.permitir(claveCliente(req))) {
    return Response.json({ error: "Demasiadas peticiones. Prueba en un minuto." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const partidos = ids(req.nextUrl.searchParams.get("partidos"));
  const jugadores = ids(req.nextUrl.searchParams.get("jugadores"));
  const ds = await fuenteDatos();
  try {
    return Response.json(await ds.getDatosResolucion(partidos, jugadores), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudieron obtener los datos." }, { status: 502 });
  }
}
