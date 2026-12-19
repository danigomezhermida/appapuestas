/**
 * Esqueleto de Tendencias (DISENO §3.2 · §4): controles + 6 tarjetas con la silueta real
 * (cabecera, números, tira de 10 y pie).
 */
import { Skeleton } from "@/components/ui";

function Tarjeta() {
  return (
    <div className="rounded-panel border border-line bg-s1">
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <Skeleton forma="circulo" className="size-10" />
        <div className="flex-1 space-y-2 pt-0.5">
          <div className="flex justify-between gap-3">
            <Skeleton forma="linea" className="h-3.5 w-36" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton forma="linea" className="h-2.5 w-28" />
          <Skeleton forma="linea" className="h-2.5 w-48 max-w-full" />
        </div>
      </div>
      <div className="flex items-end justify-between border-t border-line px-4 py-3">
        <div className="flex items-end gap-4">
          <div className="space-y-1.5">
            <Skeleton className="h-8 w-16" />
            <Skeleton forma="linea" className="h-2 w-12" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-10" />
            <Skeleton forma="linea" className="h-2 w-10" />
          </div>
        </div>
        <div className="flex gap-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex flex-col items-end space-y-1.5">
              <Skeleton className="h-4 w-8" />
              <Skeleton forma="linea" className="h-2 w-7" />
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-10 gap-1 border-t border-line px-4 py-3">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="flex flex-col items-center gap-1">
            <Skeleton forma="circulo" className="size-4" />
            <Skeleton className="h-6 w-full rounded-[4px]" />
            <Skeleton forma="linea" className="h-2 w-4" />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between border-t border-line py-2.5 pr-2.5 pl-4">
        <Skeleton forma="linea" className="h-2.5 w-40" />
        <Skeleton className="h-9 w-20 lg:h-8" />
      </div>
    </div>
  );
}

export function EsqueletoTarjetas({ n = 6 }: { n?: number }) {
  return (
    <div className="grid gap-3 md:grid-cols-2 lg:gap-4 xl:grid-cols-3">
      {Array.from({ length: n }, (_, i) => (
        <Tarjeta key={i} />
      ))}
    </div>
  );
}

export function EsqueletoTendencias() {
  return (
    <div role="status" aria-busy="true" aria-label="Cargando tendencias" className="space-y-3">
      <span className="sr-only">Cargando tendencias…</span>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
        <Skeleton className="h-10 w-full sm:w-60 lg:h-9" />
        <Skeleton className="h-9 w-full sm:w-80 lg:h-8" />
      </div>
      <div className="-mx-4 flex gap-4 overflow-hidden border-b border-line px-4 py-3.5 lg:mx-0 lg:px-0">
        {[72, 64, 52, 112, 64, 60, 88].map((w, i) => (
          <Skeleton key={i} forma="linea" className="shrink-0" style={{ width: w }} />
        ))}
      </div>
      <div className="flex gap-2 overflow-hidden">
        <Skeleton className="h-11 w-32 shrink-0 lg:h-9" />
        <Skeleton className="h-9 w-36 shrink-0 lg:h-8" />
        <Skeleton className="h-9 w-36 shrink-0 lg:h-8" />
        <Skeleton className="h-9 w-24 shrink-0 lg:h-8" />
      </div>
      <Skeleton forma="linea" className="mt-2 mb-4 w-72 max-w-full" />
      <EsqueletoTarjetas />
    </div>
  );
}
