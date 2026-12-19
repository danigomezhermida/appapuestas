/**
 * Esqueleto de la Jornada (DISENO §3.1 · §4): carril de días + 3 grupos × 3 filas con la
 * silueta real (hora, escudos, nombres, 3 columnas) y el panel «Resumen del día» en PC.
 */
import { Skeleton } from "@/components/ui";
import { REJILLA_FILA } from "./FilaPartido";

function Fila() {
  return (
    <div className={`${REJILLA_FILA} items-center gap-y-2 border-t border-line px-4 py-3`}>
      <Skeleton forma="linea" className="row-span-2 h-3.5 w-9" />
      {[0, 1].map((i) => (
        <div key={i} className="contents">
          <div className="col-start-2 flex items-center gap-2">
            <Skeleton forma="circulo" className="size-5" />
            <Skeleton forma="linea" className={i ? "w-24" : "w-32"} />
          </div>
          {[0, 1, 2].map((c) => (
            <Skeleton key={c} forma="linea" className="ml-auto w-6" />
          ))}
        </div>
      ))}
      <Skeleton forma="linea" className="col-span-3 col-start-2 mt-1 h-2.5 w-40" />
    </div>
  );
}

export function EsqueletoListaJornada() {
  return (
    <div className="space-y-3 lg:space-y-4">
      {Array.from({ length: 3 }, (_, g) => (
        <div key={g} className="-mx-4 border-y border-line bg-s1 sm:mx-0 sm:rounded-panel sm:border">
          <div className="flex h-11 items-center gap-2.5 px-4 lg:h-10">
            <Skeleton className="size-5 rounded-[5px]" />
            <Skeleton forma="linea" className="w-28" />
          </div>
          <Fila />
          <Fila />
          <Fila />
        </div>
      ))}
    </div>
  );
}

export function EsqueletoResumen() {
  return (
    <div className="rounded-panel border border-line bg-s1 p-5">
      <Skeleton forma="linea" className="w-32" />
      <div className="mt-5 grid grid-cols-3 gap-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-2">
            <Skeleton forma="linea" className="h-2.5 w-14" />
            <Skeleton className="h-6 w-8" />
          </div>
        ))}
      </div>
      <div className="mt-5 space-y-3 border-t border-line pt-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} forma="linea" className="w-full" />
        ))}
      </div>
    </div>
  );
}

export function EsqueletoJornada() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando partidos">
      <span className="sr-only">Cargando partidos…</span>
      <header className="mb-4 lg:mb-5">
        <p className="text-title text-t1 lg:text-display">Jornada</p>
        <Skeleton forma="linea" className="mt-2.5 mb-1 w-56" />
      </header>
      <div className="mb-5 flex gap-1.5 overflow-hidden">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-9 w-16 shrink-0 lg:h-8" />
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        <div className="lg:col-span-8">
          <EsqueletoListaJornada />
        </div>
        <div className="hidden lg:col-span-4 lg:block">
          <EsqueletoResumen />
        </div>
      </div>
    </div>
  );
}
