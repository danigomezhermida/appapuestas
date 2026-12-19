import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { AvisoDemo, AvisoResponsable } from "@/components/shell/Avisos";
import { BuscadorGlobal } from "@/components/shell/BuscadorGlobal";
import { BarraInferior, BarraLateral } from "@/components/shell/Navegacion";
import { ResolverLineasLocales } from "@/components/shell/ResolverLineasLocales";
import { IconoBalon } from "@/components/ui/Iconos";
import { isDemo } from "@/lib/data";
import { NOMBRE_APP } from "@/lib/navegacion";
import { COLOR_TEMA, DESCRIPCION_APP, urlSitio } from "@/lib/sitio";
import { BotonCuenta } from "@/components/cuenta/BotonCuenta";
import { ControladorCuenta } from "@/components/cuenta/ControladorCuenta";
import { AvisoConexion } from "@/components/pwa/AvisoConexion";
import { RegistroServiceWorker } from "@/components/pwa/RegistroServiceWorker";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: urlSitio(),
  title: { default: `${NOMBRE_APP} · Estadísticas y análisis de valor`, template: `%s · ${NOMBRE_APP}` },
  description: DESCRIPCION_APP,
  applicationName: NOMBRE_APP,
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
  },
  appleWebApp: { capable: true, title: NOMBRE_APP, statusBarStyle: "black-translucent" },
  openGraph: {
    type: "website",
    locale: "es_ES",
    siteName: NOMBRE_APP,
    title: `${NOMBRE_APP} · Estadísticas y análisis de valor`,
    description: DESCRIPCION_APP,
    images: [{ url: "/og.png", width: 1200, height: 630, alt: `${NOMBRE_APP} · estadísticas y análisis de valor en fútbol` }],
  },
  twitter: { card: "summary_large_image", images: ["/og.png"] },
};

export const viewport: Viewport = {
  themeColor: COLOR_TEMA,
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}>
      <body className="min-h-full bg-fondo text-texto">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-acento focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-fondo"
        >
          Saltar al contenido
        </a>
        <BarraLateral />
        <div className="flex min-h-dvh flex-col pb-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-60">
          <header className="sticky top-0 z-20 border-b border-borde bg-fondo/85 backdrop-blur">
            {isDemo ? <AvisoDemo /> : null}
            <AvisoConexion />
            <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 lg:px-6">
              <Link href="/" aria-label={NOMBRE_APP} className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-acento-suave text-acento lg:hidden">
                <IconoBalon />
              </Link>
              <div className="w-full max-w-xl">
                <BuscadorGlobal />
              </div>
              {isDemo ? null : (
                <div className="ml-auto">
                  <BotonCuenta />
                </div>
              )}
            </div>
          </header>
          <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 outline-none lg:px-6 lg:py-6">
            {children}
          </main>
          <AvisoResponsable />
        </div>
        <BarraInferior />
        <ResolverLineasLocales />
        <RegistroServiceWorker />
        {isDemo ? null : <ControladorCuenta />}
      </body>
    </html>
  );
}
