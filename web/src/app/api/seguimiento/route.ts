import type { NextRequest } from "next/server";
import { fuenteDatos } from "@/lib/data";
import { cargarContextoLineas, parsearObjetivos } from "@/lib/data/seguimiento";
import { claveCliente, crearLimitador, leerCuerpoLimitado } from "@/lib/servidor/limites";

/** Tamaño máximo del cuerpo (≈ 200 líneas con margen). */
const MAX_BYTES = 128 * 1024;

/**
 * Ruta pública y cara (varias consultas por línea): tope de peticiones por cliente e instancia.
 * La página la llama al abrir /seguimiento y al cambiar las líneas, muy por debajo de esto.
 */
const limitador = crearLimitador({ max: 30, ventanaMs: 60_000 });

/**
 * Contexto en vivo de las líneas seguidas (partido, once, hit rate, últimos 5).
 * POST /api/seguimiento { lineas: [{ client_id, modo, tipo_objetivo, partido_id, jugador_id, equipo_id, mercado, linea, lado }] }
 */
export async function POST(req: NextRequest) {
  if (!limitador.permitir(claveCliente(req))) {
    return Response.json({ error: "Demasiadas peticiones. Prueba en un minuto." }, { status: 429, headers: { "Retry-After": "60" } });
  }
  // El tamaño se comprueba al leer (no se carga entero un cuerpo enorme en memoria).
  const texto = await leerCuerpoLimitado(req, MAX_BYTES);
  if (texto === null) return Response.json({ error: "Demasiadas líneas." }, { status: 413 });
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
