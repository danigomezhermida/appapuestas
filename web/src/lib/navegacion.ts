/** Navegación principal: 5 entradas (barra inferior en móvil, lateral en escritorio). */
export type IconoNav = "jornada" | "tendencias" | "buscar" | "seguimiento" | "banca";

export interface ItemNav {
  href: string;
  etiqueta: string;
  icono: IconoNav;
  /** Rutas que marcan el item como activo. */
  activo: (pathname: string) => boolean;
}

export const NAV: ItemNav[] = [
  { href: "/", etiqueta: "Jornada", icono: "jornada", activo: (p) => p === "/" || p.startsWith("/partido") },
  {
    href: "/tendencias",
    etiqueta: "Tendencias",
    icono: "tendencias",
    activo: (p) => p.startsWith("/tendencias") || p.startsWith("/jugador") || p.startsWith("/equipo"),
  },
  { href: "/buscar", etiqueta: "Buscar", icono: "buscar", activo: (p) => p.startsWith("/buscar") },
  {
    href: "/seguimiento",
    etiqueta: "Seguimiento",
    icono: "seguimiento",
    activo: (p) => p.startsWith("/seguimiento") && !p.startsWith("/seguimiento/banca"),
  },
  { href: "/seguimiento/banca", etiqueta: "Banca", icono: "banca", activo: (p) => p.startsWith("/seguimiento/banca") },
];

export const NOMBRE_APP = "Fútbol Valor";
export const AVISO_RESPONSABLE = "+18 · Juega con responsabilidad · Estimaciones estadísticas, no garantías";
