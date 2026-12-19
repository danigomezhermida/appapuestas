import type { MetadataRoute } from "next";
import { NOMBRE_APP } from "@/lib/navegacion";
import { COLOR_TEMA } from "@/lib/sitio";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: `${NOMBRE_APP} · Estadísticas y análisis de valor`,
    short_name: NOMBRE_APP,
    description:
      "Estadísticas de fútbol de 7 ligas, tendencias, seguimiento de líneas y calculadora de valor con tu propia cuota. Estimaciones estadísticas, no garantías. +18.",
    lang: "es-ES",
    dir: "ltr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: COLOR_TEMA,
    theme_color: COLOR_TEMA,
    categories: ["sports", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Jornada de hoy", short_name: "Jornada", url: "/", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Tendencias", url: "/tendencias", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Mis líneas seguidas", short_name: "Seguimiento", url: "/seguimiento", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
