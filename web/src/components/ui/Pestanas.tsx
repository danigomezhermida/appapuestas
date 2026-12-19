"use client";

/**
 * Pestañas accesibles (tablist con flechas, Inicio y Fin). La pestaña activa se refleja en la
 * URL (`?tab=`) con history.replaceState, sin ida y vuelta al servidor. Los paneles se montan
 * la primera vez que se visitan y se conservan (no pierden su estado al cambiar de pestaña).
 */
import { useId, useState, type ReactNode } from "react";
import { Tabs } from "./Tabs";

export interface Pestana {
  clave: string;
  etiqueta: ReactNode;
  contenido: ReactNode;
}

export function Pestanas({
  pestanas,
  inicial,
  parametro = "tab",
  etiqueta,
  pegajosa = false,
}: {
  pestanas: Pestana[];
  inicial?: string | null;
  parametro?: string;
  etiqueta: string;
  /** Carril de pestañas pegajoso bajo la cabecera. */
  pegajosa?: boolean;
}) {
  const uid = useId();
  const primera = pestanas[0]?.clave ?? "";
  const [activa, setActiva] = useState(pestanas.some((p) => p.clave === inicial) ? (inicial as string) : primera);
  const [visitadas, setVisitadas] = useState<Set<string>>(() => new Set([activa]));

  function elegir(clave: string) {
    setActiva(clave);
    setVisitadas((v) => (v.has(clave) ? v : new Set(v).add(clave)));
    const url = new URL(window.location.href);
    if (clave === primera) url.searchParams.delete(parametro);
    else url.searchParams.set(parametro, clave);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <div>
      <Tabs
        etiqueta={etiqueta}
        items={pestanas.map((p) => ({ clave: p.clave, etiqueta: p.etiqueta }))}
        valor={activa}
        onCambio={elegir}
        idPanel={`${uid}-panel`}
        pegajosa={pegajosa}
        className="mb-4 lg:mb-5"
      />
      {pestanas.map((p) =>
        visitadas.has(p.clave) ? (
          <div
            key={p.clave}
            id={`${uid}-panel-${p.clave}`}
            role="tabpanel"
            aria-labelledby={`${uid}-panel-tab-${p.clave}`}
            hidden={p.clave !== activa}
            tabIndex={0}
            className="focus-visible:outline-offset-4"
          >
            {p.contenido}
          </div>
        ) : null,
      )}
    </div>
  );
}
