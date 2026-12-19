"use client";

/**
 * Navegación (DISENO §2):
 *  · CabeceraMovil (< 1024 px): 52 px fija · logotipo · campo «Buscar…» (abre la Command Bar
 *    a pantalla completa) · conmutador de tema (+ cuenta si hay Supabase).
 *  · BarraInferior (< 1024 px): 5 destinos, 64 px + safe-area; activo = t1 + barra superior 2 px pos;
 *    Seguimiento con el nº de líneas pendientes de hoy.
 *  · BarraLateral (≥ 1024 px): 224 px, plegable a carril de 64 px (recordado); buscar ⌘K,
 *    5 destinos, y al pie «Mi cuenta» + tema.
 *
 * usePathname() es "dato de URL": con Cache Components va dentro de <Suspense>; el fallback
 * (sin ítem activo) forma parte del shell estático.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useSyncExternalStore, type ReactNode } from "react";
import { Kbd } from "@/components/ui/Boton";
import { cx } from "@/components/ui/cx";
import { IconoBalon, IconoBuscar, IconoNavegacion, IconoPanelLateral, IconoUsuario } from "@/components/ui/Iconos";
import { Tooltip } from "@/components/ui/Tooltip";
import { NAV, NOMBRE_APP } from "@/lib/navegacion";
import { abrirComandos } from "./comandos/estado";
import { BotonTema, SelectorTema } from "./ConmutadorTema";
import { usePendientesHoy } from "./pendientes";
import { cambiarLateral, useLateralPlegada } from "./tema";

function suscribirNada() {
  return () => {};
}
/** Mac/iOS (atajo ⌘K); en el servidor, false (se corrige tras hidratar sin desajuste). */
export function useEsMac(): boolean {
  return useSyncExternalStore(
    suscribirNada,
    () => /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent),
    () => false,
  );
}

function Marca({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cx("flex size-7 shrink-0 items-center justify-center rounded-ctl bg-pos-soft text-pos", className)}>
      <IconoBalon width={18} height={18} />
    </span>
  );
}

function ContadorPendientes({ n, className }: { n: number; className?: string }) {
  if (!n) return null;
  return (
    <span
      data-num
      aria-hidden="true"
      className={cx("inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-t1 px-1 text-[10px] leading-none font-semibold text-bg", className)}
    >
      {n > 9 ? "9+" : n}
    </span>
  );
}

// ---------- Cabecera móvil ----------

export function CabeceraMovil({ cuenta }: { cuenta?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-bg lg:hidden">
      <div className="flex h-[var(--alto-cabecera)] items-center gap-2 px-3">
        <Link href="/" aria-label={`${NOMBRE_APP} · Jornada`} className="flex size-11 shrink-0 items-center justify-center rounded-ctl">
          <Marca />
        </Link>
        <button
          type="button"
          onClick={abrirComandos}
          aria-haspopup="dialog"
          className="tactil flex h-9 min-w-0 flex-1 items-center gap-2 rounded-ctl border border-line bg-s1 px-3 text-left text-t3 transition-colors hover:border-line-2"
        >
          <IconoBuscar width={16} height={16} className="shrink-0" />
          <span className="truncate text-body">Buscar jugador, equipo, partido…</span>
        </button>
        <BotonTema />
        {cuenta}
      </div>
    </header>
  );
}

// ---------- Barra lateral ----------

export function BarraLateral({ cuenta }: { cuenta?: boolean }) {
  return (
    <Suspense fallback={<BarraLateralVista pathname={null} cuenta={cuenta} />}>
      <BarraLateralActiva cuenta={cuenta} />
    </Suspense>
  );
}

function BarraLateralActiva({ cuenta }: { cuenta?: boolean }) {
  return <BarraLateralVista pathname={usePathname()} cuenta={cuenta} />;
}

function BarraLateralVista({ pathname, cuenta = false }: { pathname: string | null; cuenta?: boolean }) {
  const plegada = useLateralPlegada();
  const pendientes = usePendientesHoy();
  const atajo = useEsMac() ? "⌘K" : "Ctrl K";
  return (
    <aside
      aria-label="Barra lateral"
      className="fixed inset-y-0 left-0 z-30 hidden w-[var(--ancho-lateral)] flex-col border-r border-line bg-s1 lg:flex"
    >
      {/* Marca */}
      <div className="flex h-14 shrink-0 items-center gap-2 px-3 plegada:justify-center plegada:px-0">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded-ctl px-1.5 py-1 text-t1">
          <Marca />
          <span className="truncate text-[15px] font-semibold tracking-[-0.01em] plegada:hidden">{NOMBRE_APP}</span>
        </Link>
        <button
          type="button"
          onClick={() => cambiarLateral(true)}
          aria-label="Plegar barra lateral"
          title="Plegar barra lateral ( [ )"
          className="ml-auto flex size-8 items-center justify-center rounded-ctl text-t3 transition-colors hover:bg-s3 hover:text-t1 plegada:hidden"
        >
          <IconoPanelLateral width={18} height={18} />
        </button>
      </div>

      {/* Buscar */}
      <div className="px-3 pb-3 plegada:px-2">
        <Tooltip texto={`Buscar · ${atajo}`} lado="derecha" desactivado={!plegada} className="w-full">
          <button
            type="button"
            onClick={abrirComandos}
            aria-haspopup="dialog"
            aria-label={plegada ? "Buscar" : undefined}
            className="flex h-9 w-full items-center gap-2 rounded-ctl border border-line bg-bg px-2.5 text-t3 transition-colors hover:border-line-2 hover:text-t2 plegada:justify-center plegada:px-0"
          >
            <IconoBuscar width={16} height={16} className="shrink-0" />
            <span className="flex-1 truncate text-left text-body plegada:hidden">Buscar…</span>
            <span className="plegada:hidden" aria-hidden="true">
              <Kbd>{atajo}</Kbd>
            </span>
          </button>
        </Tooltip>
      </div>

      <nav aria-label="Principal" className="flex flex-col gap-0.5 px-3 plegada:px-2">
        {NAV.map((item) => {
          const activo = pathname !== null && item.activo(pathname);
          const n = item.icono === "seguimiento" ? pendientes : 0;
          return (
            <Tooltip key={item.href} texto={item.etiqueta} lado="derecha" desactivado={!plegada} className="w-full">
              <Link
                href={item.href}
                aria-current={activo ? "page" : undefined}
                aria-label={plegada ? `${item.etiqueta}${n ? ` (${n} pendientes hoy)` : ""}` : undefined}
                className={cx(
                  "relative flex h-9 w-full items-center gap-3 rounded-ctl px-2.5 text-body font-medium transition-colors duration-120 plegada:justify-center plegada:px-0",
                  activo ? "bg-s3 text-t1" : "text-t2 hover:bg-s2 hover:text-t1",
                )}
              >
                <IconoNavegacion icono={item.icono} width={18} height={18} className={cx("shrink-0", activo ? "text-pos" : "text-t3")} />
                <span className="flex-1 truncate plegada:hidden">{item.etiqueta}</span>
                {n ? (
                  <>
                    <span className="sr-only plegada:hidden">{`, ${n} pendientes hoy`}</span>
                    <ContadorPendientes n={n} className="plegada:absolute plegada:top-0.5 plegada:right-1.5" />
                  </>
                ) : null}
              </Link>
            </Tooltip>
          );
        })}
      </nav>

      <div className="mt-auto space-y-1 border-t border-line px-3 py-3 plegada:px-2">
        {cuenta ? (
          <Tooltip texto="Mi cuenta" lado="derecha" desactivado={!plegada} className="w-full">
            <Link
              href="/cuenta"
              aria-current={pathname === "/cuenta" ? "page" : undefined}
              aria-label={plegada ? "Mi cuenta" : undefined}
              className={cx(
                "flex h-9 w-full items-center gap-3 rounded-ctl px-2.5 text-body font-medium transition-colors plegada:justify-center plegada:px-0",
                pathname === "/cuenta" ? "bg-s3 text-t1" : "text-t2 hover:bg-s2 hover:text-t1",
              )}
            >
              <IconoUsuario width={18} height={18} className="shrink-0 text-t3" />
              <span className="truncate plegada:hidden">Mi cuenta</span>
            </Link>
          </Tooltip>
        ) : null}
        <div className="flex items-center gap-2 px-1 pt-1 plegada:hidden">
          <span className="text-label text-t3">Tema</span>
          <SelectorTema className="ml-auto w-[120px]" />
        </div>
        <div className="hidden flex-col items-center gap-1 plegada:flex">
          <Tooltip texto="Cambiar tema" lado="derecha">
            <BotonTema />
          </Tooltip>
          <Tooltip texto="Desplegar barra lateral" lado="derecha">
            <button
              type="button"
              onClick={() => cambiarLateral(false)}
              aria-label="Desplegar barra lateral"
              className="flex size-9 items-center justify-center rounded-ctl text-t3 transition-colors hover:bg-s3 hover:text-t1"
            >
              <IconoPanelLateral width={18} height={18} />
            </button>
          </Tooltip>
        </div>
      </div>
    </aside>
  );
}

// ---------- Barra inferior ----------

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
  const pendientes = usePendientesHoy();
  return (
    <nav aria-label="Principal" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-s1 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid h-[var(--alto-nav-movil)] grid-cols-5">
        {NAV.map((item) => {
          const activo = pathname !== null && item.activo(pathname);
          const n = item.icono === "seguimiento" ? pendientes : 0;
          return (
            <li key={item.href} className="min-w-0">
              <Link
                href={item.href}
                aria-current={activo ? "page" : undefined}
                className={cx(
                  "relative flex h-full flex-col items-center justify-center gap-1 text-[11px] leading-[14px] font-medium transition-colors duration-120 focus-visible:outline-offset-[-2px]",
                  activo ? "text-t1" : "text-t3 hover:text-t1",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cx("absolute inset-x-[22%] top-0 h-0.5 rounded-b-full transition-colors duration-180", activo ? "bg-pos" : "bg-transparent")}
                />
                <span className="relative">
                  <IconoNavegacion icono={item.icono} width={22} height={22} className={activo ? "text-t1" : undefined} />
                  {n ? <ContadorPendientes n={n} className="absolute -top-1 -right-2.5 ring-2 ring-s1" /> : null}
                </span>
                <span className="max-w-full truncate px-0.5">{item.etiqueta}</span>
                {n ? <span className="sr-only">{`, ${n} pendientes hoy`}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
