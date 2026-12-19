/** Id numérico positivo de una ruta dinámica (`/jugador/[id]`…) o null si no es válido. */
export function idValido(id: string | undefined | null): number | null {
  if (!id || !/^\d{1,15}$/.test(id)) return null;
  const n = Number(id);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}
