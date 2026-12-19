"use client";

/**
 * Pestañas pegajosas de la ficha de partido (DISENO §3.4 y §2.2): `Equipos · Jugadores · Árbitro`.
 * La activa se refleja en `?tab=` (replaceState, sin ida y vuelta al servidor); los paneles se
 * montan al visitarlos por primera vez y conservan su estado. En móvil se puede deslizar el
 * contenido a izquierda/derecha para cambiar de pestaña (salvo sobre carriles, tablas o campos).
 */
import { useRef, useState, type ReactNode, type TouchEvent } from "react";
import { Tabs } from "@/components/ui";

export interface PestanaPartido {
  clave: string;
  etiqueta: ReactNode;
  contador?: number | null;
  contenido: ReactNode;
}

const ID = "ficha-partido";
/** Elementos sobre los que un deslizamiento horizontal es del propio control. */
const NO_DESLIZAR = ".carril, [data-sin-deslizar], input, select, textarea, [role='slider'], [role='spinbutton'], .recharts-wrapper";

export function PestanasPartido({ pestanas, inicial }: { pestanas: PestanaPartido[]; inicial?: string | null }) {
  const primera = pestanas[0]?.clave ?? "";
  const [activa, setActiva] = useState(pestanas.some((p) => p.clave === inicial) ? (inicial as string) : primera);
  const [visitadas, setVisitadas] = useState<Set<string>>(() => new Set([activa]));
  const toque = useRef<{ x: number; y: number; t: number } | null>(null);

  function elegir(clave: string, desplazar = false) {
    setActiva(clave);
    setVisitadas((v) => (v.has(clave) ? v : new Set(v).add(clave)));
    const url = new URL(window.location.href);
    if (clave === primera) url.searchParams.delete("tab");
    else url.searchParams.set("tab", clave);
    window.history.replaceState(window.history.state, "", url);
    if (desplazar) {
      // Al deslizar, el inicio del panel nuevo queda bajo las pestañas pegajosas.
      const tabs = document.getElementById(`${ID}-tabs`);
      if (tabs && tabs.getBoundingClientRect().top < 64) tabs.scrollIntoView({ block: "start" });
    }
  }

  function inicioToque(e: TouchEvent<HTMLDivElement>) {
    const objetivo = e.target as HTMLElement;
    if (e.touches.length !== 1 || objetivo.closest(NO_DESLIZAR)) {
      toque.current = null;
      return;
    }
    toque.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }

  function finToque(e: TouchEvent<HTMLDivElement>) {
    const t0 = toque.current;
    toque.current = null;
    if (!t0) return;
    const dx = e.changedTouches[0].clientX - t0.x;
    const dy = e.changedTouches[0].clientY - t0.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 2 || Date.now() - t0.t > 700) return;
    const i = pestanas.findIndex((p) => p.clave === activa);
    const j = dx < 0 ? i + 1 : i - 1;
    if (j >= 0 && j < pestanas.length) elegir(pestanas[j].clave, true);
  }

  return (
    <>
      <div id={`${ID}-tabs`} aria-hidden="true" className="scroll-mt-[var(--alto-cabecera)] lg:scroll-mt-0" />
      <Tabs
        etiqueta="Secciones del partido"
        items={pestanas.map((p) => ({ clave: p.clave, etiqueta: p.etiqueta, contador: p.contador }))}
        valor={activa}
        onCambio={(c) => elegir(c)}
        idPanel={ID}
        pegajosa
      />
      <div onTouchStart={inicioToque} onTouchEnd={finToque} className="pt-4 lg:pt-5">
        {pestanas.map((p) => (
          <div
            key={p.clave}
            id={`${ID}-${p.clave}`}
            role="tabpanel"
            aria-labelledby={`${ID}-tab-${p.clave}`}
            hidden={p.clave !== activa}
            tabIndex={-1}
            className="outline-none"
          >
            {visitadas.has(p.clave) ? p.contenido : null}
          </div>
        ))}
      </div>
    </>
  );
}
