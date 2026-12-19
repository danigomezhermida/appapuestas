import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { Suspense } from "react";
import { AvisoDemo, AvisoResponsable } from "@/components/shell/Avisos";
import { CommandBar } from "@/components/shell/comandos/CommandBar";
import { BarraInferior, BarraLateral, CabeceraMovil } from "@/components/shell/Navegacion";
import { COLOR_BARRA, SCRIPT_INICIAL } from "@/components/shell/preferenciasShell";
import { ResolverLineasLocales } from "@/components/shell/ResolverLineasLocales";
import { SincronizarTema } from "@/components/shell/SincronizarTema";
import { Toaster } from "@/components/ui/Toast";
import { isDemo } from "@/lib/data";
import { NOMBRE_APP } from "@/lib/navegacion";
import { DESCRIPCION_APP, urlSitio } from "@/lib/sitio";
import { BotonCuenta } from "@/components/cuenta/BotonCuenta";
import { ControladorCuenta } from "@/components/cuenta/ControladorCuenta";
import { AvisoConexion } from "@/components/pwa/AvisoConexion";
import { RegistroServiceWorker } from "@/components/pwa/RegistroServiceWorker";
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

// theme-color va como <meta> propio en <head> (antes del script de tema, que lo ajusta al tema guardado).
export const viewport: Viewport = {
  colorScheme: "dark light",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      data-tema="oscuro"
      suppressHydrationWarning
      className={`${GeistSans.variable} ${GeistMono.variable} h-full antialiased`}
    >
      <head>
        <meta name="theme-color" content={COLOR_BARRA.oscuro} />
        {/* Tema y barra lateral antes del primer pintado (sin parpadeo). */}
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_INICIAL }} />
      </head>
      <body className="min-h-full bg-bg text-t1">
        <a
          href="#contenido"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[70] focus:rounded-ctl focus:bg-cta focus:px-3 focus:py-2 focus:text-body focus:font-semibold focus:text-on-cta"
        >
          Saltar al contenido
        </a>
        <BarraLateral cuenta={!isDemo} />
        <div className="flex min-h-dvh flex-col pb-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom))] lg:pb-0 lg:pl-[var(--ancho-lateral)]">
          {isDemo ? <AvisoDemo /> : null}
          <AvisoConexion />
          <CabeceraMovil cuenta={isDemo ? null : <BotonCuenta />} />
          <main id="contenido" tabIndex={-1} className="mx-auto w-full max-w-[var(--ancho-max)] flex-1 px-4 pt-5 pb-6 outline-none lg:px-8 lg:pt-8">
            {children}
          </main>
          <AvisoResponsable />
        </div>
        <BarraInferior />
        <Suspense>
          <CommandBar />
        </Suspense>
        <Toaster />
        <SincronizarTema />
        <ResolverLineasLocales />
        <RegistroServiceWorker />
        {isDemo ? null : <ControladorCuenta />}
      </body>
    </html>
  );
}
