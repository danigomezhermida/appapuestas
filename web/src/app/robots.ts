import type { MetadataRoute } from "next";
import { urlSitio } from "@/lib/sitio";

export default function robots(): MetadataRoute.Robots {
  const base = urlSitio();
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Rutas personales (datos del dispositivo/cuenta) y API: no aportan nada indexado.
        disallow: ["/api/", "/seguimiento", "/cuenta", "/offline"],
      },
    ],
    sitemap: new URL("/sitemap.xml", base).toString(),
    host: base.origin,
  };
}
