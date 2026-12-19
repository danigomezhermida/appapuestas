/**
 * Esqueletos de carga por ruta. Se usan en `loading.tsx` (navegación) y como fallback de
 * <Suspense> dentro de cada página, con la misma silueta que el contenido final para
 * evitar saltos de maquetación.
 */
import { CabeceraPagina, Esqueleto, EsqueletoLista } from "./basicos";

function Contenedor({ etiqueta, children, className = "space-y-4" }: { etiqueta: string; children: React.ReactNode; className?: string }) {
  return (
    <div aria-busy="true" aria-label={etiqueta} role="status" className={className}>
      <span className="sr-only">{etiqueta}…</span>
      {children}
    </div>
  );
}

export function EsqueletoJornada() {
  return (
    <>
      <CabeceraPagina titulo="Jornada" subtitulo="Cargando partidos…" />
      <Contenedor etiqueta="Cargando partidos" className="space-y-4">
        <div className="flex gap-1.5 overflow-hidden">
          {Array.from({ length: 7 }, (_, i) => (
            <Esqueleto key={i} className="h-[34px] w-20 shrink-0" />
          ))}
        </div>
        <EsqueletoLista filas={8} />
      </Contenedor>
    </>
  );
}

export function EsqueletoTendencias() {
  return (
    <Contenedor etiqueta="Cargando tendencias" className="">
      <div className="mb-5 space-y-3">
        <Esqueleto className="h-8 w-64" />
        <Esqueleto className="h-8 w-full" />
        <Esqueleto className="h-8 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Esqueleto key={i} className="h-[300px]" />
        ))}
      </div>
    </Contenedor>
  );
}

export function EsqueletoFichaJugador() {
  return (
    <Contenedor etiqueta="Cargando ficha">
      <Esqueleto className="h-28" />
      <Esqueleto className="h-24" />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Esqueleto className="h-[420px]" />
        <Esqueleto className="h-[420px]" />
      </div>
    </Contenedor>
  );
}

export function EsqueletoPartido() {
  return (
    <Contenedor etiqueta="Cargando partido">
      <Esqueleto className="h-44" />
      <Esqueleto className="h-11" />
      <Esqueleto className="h-[520px]" />
    </Contenedor>
  );
}

export function EsqueletoEquipo() {
  return (
    <Contenedor etiqueta="Cargando equipo">
      <Esqueleto className="h-28" />
      <Esqueleto className="h-80" />
      <Esqueleto className="h-[480px]" />
    </Contenedor>
  );
}

export function EsqueletoArbitro() {
  return (
    <Contenedor etiqueta="Cargando árbitro">
      <Esqueleto className="h-24" />
      <Esqueleto className="h-40" />
      <Esqueleto className="h-96" />
    </Contenedor>
  );
}

export function EsqueletoSeguimiento() {
  return (
    <Contenedor etiqueta="Cargando seguimiento">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Esqueleto key={i} className="h-20" />
        ))}
      </div>
      <EsqueletoLista filas={5} />
    </Contenedor>
  );
}

export function EsqueletoFormulario() {
  return (
    <Contenedor etiqueta="Cargando">
      <Esqueleto className="h-40" />
      <Esqueleto className="h-56" />
      <Esqueleto className="h-40" />
    </Contenedor>
  );
}
