/**
 * Imágenes de terceros (escudos y fotos del proveedor). Nunca se enlazan directamente desde el
 * navegador: eso enviaría la IP y el User-Agent de cada visitante al CDN ajeno. Se sirven a
 * través del optimizador de imágenes de Next (`/_next/image`), que las descarga en el servidor;
 * las de hosts no permitidos no se muestran (se usa el escudo/avatar generado).
 */
export const HOSTS_IMAGEN: readonly string[] = ["images.fotmob.com"];

/** La URL si es https y de un host permitido (se servirá desde nuestro dominio); si no, null. */
export function urlImagenPermitida(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && HOSTS_IMAGEN.includes(u.hostname) ? u.toString() : null;
  } catch {
    return null;
  }
}
