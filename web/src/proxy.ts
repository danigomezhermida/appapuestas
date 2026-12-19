import { NextResponse, type NextRequest } from "next/server";
import { existeEntidad, type TipoEntidad } from "@/lib/data/existencia";
import { idValido } from "@/lib/ids";

/**
 * 404 de verdad para fichas inexistentes. Con Partial Prerendering el shell estático sale con
 * 200 antes de que la página llegue a `notFound()`, así que la comprobación se hace aquí:
 * id mal formado o inexistente → se reescribe a una ruta inexistente (/_no-encontrado/<tipo>), que Next responde con
 * app/not-found.tsx y estado 404.
 * Si la comprobación falla (red, timeout), la petición sigue normalmente.
 */
export async function proxy(req: NextRequest) {
  // /cuenta no existe en modo demo: misma respuesta 404 (y mismo título) que cualquier ruta
  // inexistente. La página prerenderizada con notFound() saldría con 404 pero sin <title>.
  if (/^\/cuenta\/?$/.test(req.nextUrl.pathname)) {
    const demo = !process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
    return demo ? NextResponse.rewrite(new URL("/_no-encontrado/cuenta", req.url)) : NextResponse.next();
  }
  const m = /^\/(jugador|equipo|partido|arbitro)\/([^/]+)\/?$/.exec(req.nextUrl.pathname);
  if (!m) return NextResponse.next();
  const tipo = m[1] as TipoEntidad;
  const id = idValido(m[2]);
  const existe = id === null ? false : await existeEntidad(tipo, id);
  if (existe === false) {
    // Ruta sin página: Next sirve app/not-found.tsx con estado 404 (la URL visible no cambia).
    return NextResponse.rewrite(new URL(`/_no-encontrado/${tipo}`, req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/jugador/:id", "/equipo/:id", "/partido/:id", "/arbitro/:id", "/cuenta"],
};
