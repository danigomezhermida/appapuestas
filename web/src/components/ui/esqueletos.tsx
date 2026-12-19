/**
 * Esqueletos de carga por ruta (DISENO §4). Se usan en `loading.tsx` (navegación) y como
 * fallback de <Suspense> dentro de cada página, con la silueta del contenido final (sin
 * spinners, sin saltos de maquetación).
 */
import type { ReactNode } from "react";
import { cx } from "./cx";
import { Skeleton } from "./Estados";

function Contenedor({ etiqueta, children, className = "space-y-4" }: { etiqueta: string; children: ReactNode; className?: string }) {
  return (
    <div aria-busy="true" aria-label={etiqueta} role="status" className={className}>
      <span className="sr-only">{etiqueta}…</span>
      {children}
    </div>
  );
}

function Caja({ children, className }: { children?: ReactNode; className?: string }) {
  return <div className={cx("rounded-panel border border-line bg-s1", className)}>{children}</div>;
}

/* Jornada y Tendencias: esqueletos propios en components/jornada y components/tendencias. */

/** Pestañas subrayadas (ui/Tabs): carril de etiquetas sobre un divisor. */
function PestanasEsqueleto({ anchos }: { anchos: string[] }) {
  return (
    <div className="-mx-4 flex h-11 items-center gap-6 overflow-hidden border-b border-line px-4 lg:mx-0 lg:px-3">
      {anchos.map((a, i) => (
        <Skeleton key={i} forma="linea" className={cx("h-3 shrink-0", a)} />
      ))}
    </div>
  );
}

/** Cabecera de ficha (components/jugador/CabeceraFicha): avatar + nombre | tarjeta «Próximo partido». */
function CabeceraFicha() {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-4">
        <Skeleton forma="circulo" className="size-14 lg:size-16" />
        <div className="flex-1 space-y-2.5">
          <Skeleton className="h-6 w-56 max-w-[70vw] lg:h-7" />
          <Skeleton forma="linea" className="w-48 max-w-[55vw]" />
        </div>
      </div>
      <Caja className="space-y-2.5 px-4 py-3 lg:w-[360px]">
        <Skeleton forma="linea" className="h-2.5 w-24" />
        <div className="flex items-center gap-2">
          <Skeleton forma="circulo" className="size-5" />
          <Skeleton forma="linea" className="w-40" />
          <Skeleton className="ml-auto h-5 w-16 rounded-full" />
        </div>
        <Skeleton forma="linea" className="h-2.5 w-32" />
      </Caja>
    </div>
  );
}

/** Panel del gráfico: título + stepper, héroe, filtros y barras. */
function PanelGraficoEsqueleto() {
  return (
    <Caja className="p-4 lg:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton forma="linea" className="w-36" />
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <Skeleton className="h-10 w-32 lg:h-9" />
      </div>
      <div className="mt-5 flex items-end justify-between">
        <div className="space-y-2">
          <Skeleton forma="linea" className="h-2.5 w-24" />
          <Skeleton className="h-9 w-28" />
        </div>
        <div className="flex gap-4">
          <Skeleton className="h-8 w-10" />
          <Skeleton className="h-8 w-10" />
          <Skeleton className="h-8 w-10" />
        </div>
      </div>
      <div className="mt-4 flex gap-2 overflow-hidden">
        <Skeleton className="h-10 w-64 shrink-0 lg:h-9" />
        <Skeleton className="h-10 w-44 shrink-0 lg:h-9" />
      </div>
      <div className="mt-6 flex h-[200px] items-end justify-around gap-1.5 border-b border-line lg:h-[240px]">
        {[55, 30, 70, 45, 85, 20, 60, 40, 75, 50].map((h, i) => (
          <Skeleton key={i} className="w-full max-w-7 rounded-b-none" style={{ height: `${h}%` }} />
        ))}
      </div>
      <Skeleton forma="linea" className="mt-5 w-2/3" />
    </Caja>
  );
}

/** Calculadora de valor: p héroe, justa/desde, Tu cuota y CTA. */
function CalculadoraEsqueleto() {
  return (
    <Caja className="space-y-4 p-4 lg:p-5">
      <Skeleton forma="linea" className="w-36" />
      <div className="space-y-2">
        <Skeleton forma="linea" className="h-2.5 w-28" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Skeleton className="h-[68px]" />
        <Skeleton className="h-[68px]" />
      </div>
      <Skeleton className="h-12" />
      <Skeleton className="h-12" />
    </Caja>
  );
}

function RachaEsqueleto() {
  return (
    <Caja className="p-4 lg:p-5">
      <Skeleton forma="linea" className="w-36" />
      <div className="mt-4 grid grid-cols-3 gap-4">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton forma="linea" className="h-2.5 w-12" />
            <Skeleton className="h-6 w-16" />
            <Skeleton className="h-1.5 w-full" />
          </div>
        ))}
      </div>
    </Caja>
  );
}

function FichaEsqueleto({ etiqueta, pestanas }: { etiqueta: string; pestanas: number }) {
  return (
    <Contenedor etiqueta={etiqueta} className="space-y-4 lg:space-y-5">
      <CabeceraFicha />
      <PestanasEsqueleto anchos={["w-16", "w-14", "w-12", "w-24", "w-16", "w-14", "w-12", "w-20"].slice(0, pestanas)} />
      <div className="grid gap-3 lg:grid-cols-12 lg:gap-4">
        <div className="space-y-3 lg:col-span-8 lg:space-y-4">
          <PanelGraficoEsqueleto />
          <div className="hidden lg:block">
            <RachaEsqueleto />
          </div>
        </div>
        <div className="space-y-3 lg:col-span-4 lg:space-y-4">
          <CalculadoraEsqueleto />
          <div className="lg:hidden">
            <RachaEsqueleto />
          </div>
          <Caja className="h-48" />
        </div>
      </div>
    </Contenedor>
  );
}

export function EsqueletoFichaJugador() {
  return <FichaEsqueleto etiqueta="Cargando ficha" pestanas={8} />;
}

export function EsqueletoEquipo() {
  return <FichaEsqueleto etiqueta="Cargando equipo" pestanas={6} />;
}

/** Cabecera de partido (components/partido/CabeceraPartido): liga · escudos + marcador · árbitro. */
function CabeceraPartidoEsqueleto() {
  return (
    <Caja className="overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-4 py-3 lg:px-5">
        <Skeleton forma="linea" className="w-48" />
        <Skeleton className="h-5 w-14 rounded-full" />
      </div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-5 lg:py-8">
        {[0, 1].map((i) => (
          <div key={i} className={cx("flex flex-col items-center gap-2.5", i === 1 && "order-3")}>
            <Skeleton forma="circulo" className="size-12 lg:size-16" />
            <Skeleton forma="linea" className="w-24 lg:w-40" />
          </div>
        ))}
        <div className="order-2 flex flex-col items-center gap-2">
          <Skeleton className="h-9 w-20 lg:h-11 lg:w-24" />
          <Skeleton forma="linea" className="h-2.5 w-24" />
        </div>
      </div>
      <div className="flex justify-center border-t border-line py-3">
        <Skeleton forma="linea" className="w-40" />
      </div>
    </Caja>
  );
}

export function EsqueletoPartido() {
  return (
    <Contenedor etiqueta="Cargando partido" className="space-y-4 lg:space-y-5">
      <CabeceraPartidoEsqueleto />
      <PestanasEsqueleto anchos={["w-16", "w-20", "w-14"]} />
      <Caja className="space-y-4 p-4 lg:p-5">
        <div className="flex items-center justify-between">
          <Skeleton forma="linea" className="w-40" />
          <Skeleton className="hidden h-9 w-52 sm:block" />
        </div>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <Skeleton forma="linea" className="w-8" />
            <Skeleton className="h-1.5 flex-1" />
            <Skeleton className="h-1.5 flex-1" />
            <Skeleton forma="linea" className="w-8" />
          </div>
        ))}
      </Caja>
    </Contenedor>
  );
}

export function EsqueletoArbitro() {
  return (
    <Contenedor etiqueta="Cargando árbitro" className="space-y-4 lg:space-y-5">
      <Caja className="flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between lg:p-5">
        <div className="flex items-center gap-4">
          <Skeleton forma="circulo" className="size-12" />
          <div className="space-y-2.5">
            <Skeleton forma="linea" className="h-2.5 w-16" />
            <Skeleton className="h-6 w-48" />
            <Skeleton forma="linea" className="w-36" />
          </div>
        </div>
        <Skeleton className="h-10 w-full lg:h-9 lg:w-72" />
      </Caja>
      <div className="grid gap-3 lg:grid-cols-12 lg:gap-4">
        <Caja className="space-y-4 p-4 lg:col-span-5 lg:p-5">
          <Skeleton forma="linea" className="w-32" />
          <Skeleton className="h-9 w-24" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton forma="linea" className="w-16" />
              <Skeleton className="h-1.5 flex-1" />
              <Skeleton forma="linea" className="w-10" />
            </div>
          ))}
        </Caja>
        <Caja className="h-80 lg:col-span-7" />
      </div>
    </Contenedor>
  );
}

export function EsqueletoSeguimiento() {
  return (
    <Contenedor etiqueta="Cargando seguimiento" className="space-y-4">
      {/* Franja de KPIs */}
      <Caja className="flex overflow-hidden">
        {Array.from({ length: 7 }, (_, i) => (
          <div key={i} className="min-w-28 flex-1 space-y-2 border-r border-line p-4 last:border-r-0">
            <Skeleton forma="linea" className="h-2.5 w-16" />
            <Skeleton className="h-6 w-12" />
            <Skeleton forma="linea" className="h-2.5 w-14" />
          </div>
        ))}
      </Caja>
      <PestanasEsqueleto anchos={["w-28", "w-20", "w-16"]} />
      <div className="flex gap-2 overflow-hidden">
        <Skeleton className="h-11 w-full shrink-0 lg:h-9 lg:w-72" />
        <Skeleton className="hidden h-8 w-64 shrink-0 lg:block" />
      </div>
      <Caja className="overflow-hidden">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-4 py-3.5 last:border-b-0">
            <div className="flex-1 space-y-2">
              <Skeleton forma="linea" className="w-1/2 lg:w-1/4" />
              <Skeleton forma="linea" className="h-2.5 w-1/3 lg:w-1/5" />
            </div>
            <div className="hidden gap-8 lg:flex">
              <Skeleton forma="linea" className="w-10" />
              <Skeleton forma="linea" className="w-12" />
              <Skeleton forma="linea" className="w-10" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
        ))}
      </Caja>
    </Contenedor>
  );
}

/** Mi Banca y Reglas: ejemplo vivo + panel por secciones (etiqueta | controles en PC). */
export function EsqueletoFormulario() {
  return (
    <Contenedor etiqueta="Cargando" className="mx-auto max-w-5xl space-y-4">
      <div className="space-y-2.5 pb-2">
        <Skeleton className="h-7 w-56" />
        <Skeleton forma="linea" className="w-80 max-w-full" />
      </div>
      <Caja className="space-y-3 p-4">
        <Skeleton forma="linea" className="w-2/3" />
        <Skeleton className="h-1.5 w-full" />
      </Caja>
      <Caja className="overflow-hidden">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="grid gap-4 border-b border-line p-4 last:border-b-0 lg:grid-cols-[260px_1fr] lg:gap-8 lg:p-5">
            <div className="space-y-2">
              <Skeleton forma="linea" className="w-24" />
              <Skeleton forma="linea" className="h-2.5 w-44" />
            </div>
            <div className="space-y-2">
              <Skeleton forma="linea" className="h-2.5 w-16" />
              <Skeleton className="h-11 w-full max-w-md lg:h-9" />
            </div>
          </div>
        ))}
      </Caja>
    </Contenedor>
  );
}
