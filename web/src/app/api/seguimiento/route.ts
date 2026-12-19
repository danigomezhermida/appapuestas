import type { NextRequest } from "next/server";
import { fuenteDatos } from "@/lib/data";
import { cargarContextoLineas, parsearObjetivos } from "@/lib/data/seguimiento";

/** Tamaño máximo del cuerpo (≈ 200 líneas con margen). */
const MAX_BYTES = 128 * 1024;

/**
 * Contexto en vivo de las líneas seguidas (partido, once, hit rate, últimos 5).
 * POST /api/seguimiento { lineas: [{ client_id, modo, tipo_objetivo, partido_id, jugador_id, equipo_id, mercado, linea, lado }] }
 */
export async function POST(req: NextRequest) {
  const texto = await req.text();
  if (texto.length > MAX_BYTES) return Response.json({ error: "Demasiadas líneas." }, { status: 413 });
  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return Response.json({ error: "JSON no válido." }, { status: 400 });
  }
  const objetivos = parsearObjetivos(cuerpo);
  const ds = await fuenteDatos();
  try {
    const datos = await cargarContextoLineas(ds, objetivos);
    return Response.json(datos, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "No se pudieron obtener los datos." }, { status: 502 });
  }
}
