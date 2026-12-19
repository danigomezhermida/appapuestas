"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { IconoBalon, IconoNavegacion } from "@/components/ui/Iconos";
import { cx } from "@/components/ui/basicos";
import { NAV, NOMBRE_APP } from "@/lib/navegacion";

/*
 * usePathname() es "dato de URL": con Cache Components debe ir dentro de <Suspense>.
 * El fallback (sin item activo) forma parte del shell estático y se hidrata al instante.
 */

export function BarraLateral() {
  return (
    <Suspense fallback={<BarraLateralVista pathname={null} />}>
      <BarraLateralActiva />
    </Suspense>
  );
}

function BarraLateralActiva() {
  return <BarraLateralVista pathname={usePathname()} />;
}

function BarraLateralVista({ pathname }: { pathname: string | null }) {
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-borde bg-superficie/80 backdrop-blur lg:flex">
      <Link href="/" className="flex h-14 items-center gap-2.5 px-5 text-texto">
        <span className="flex size-8 items-center justify-center rounded-lg bg-acento-suave text-acento">
          <IconoBalon />
        </span>
        <span className="text-[15px] font-semibold tracking-tight">{NOMBRE_APP}</span>
      </Link>
      <nav aria-label="Principal" className="mt-2 flex flex-col gap-0.5 px-3">
        {NAV.map((item) => {
          const activo = pathname !== null && item.activo(pathname);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={activo ? "page" : undefined}
              className={cx(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150",
                activo ? "bg-superficie-3 text-texto" : "text-texto-2 hover:bg-superficie-2 hover:text-texto",
              )}
            >
              <IconoNavegacion icono={item.icono} className={activo ? "text-acento" : undefined} />
              {item.etiqueta}
            </Link>
          );
        })}
      </nav>
      <p className="mt-auto px-5 pb-5 text-xs leading-relaxed text-texto-3">
        Estadísticas de 7 ligas. Las probabilidades son estimaciones del modelo, nunca garantías.
      </p>
    </aside>
  );
}

export function BarraInferior() {
  return (
    <Suspense fallback={<BarraInferiorVista pathname={null} />}>
      <BarraInferiorActiva />
    </Suspense>
  );
}

function BarraInferiorActiva() {
  return <BarraInferiorVista pathname={usePathname()} />;
}

function BarraInferiorVista({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Principal"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-borde bg-superficie/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <ul className="grid h-[var(--alto-nav-movil)] grid-cols-5">
        {NAV.map((item) => {
          const activo = pathname !== null && item.activo(pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={activo ? "page" : undefined}
                className={cx(
                  "flex h-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors duration-150",
                  activo ? "text-acento" : "text-texto-3 hover:text-texto",
                )}
              >
                <IconoNavegacion icono={item.icono} />
                {item.etiqueta}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
