"use client";

/**
 * Tabs (DISENO §1.5): subrayado 2 px pos bajo la activa; carril desplazable con máscara de
 * borde en móvil (sólo máscara, no color). La activa se desplaza a la vista al cambiar.
 *
 * Controlado (tablist con ←/→, Inicio, Fin):
 *   <Tabs etiqueta="Mercado" items={[{clave:"remates",etiqueta:"Remates"},…]} valor={m} onCambio={setM} idPanel="panel-mercado" />
 *   <div id="panel-mercado" role="tabpanel">…</div>
 * Enlaces (navegación por URL, sin tablist):
 *   <Tabs etiqueta="Seguimiento" items={[{clave:"hoy",etiqueta:"Hoy",href:"/seguimiento"},…]} valor="hoy" />
 */
import Link from "next/link";
import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "./cx";

export interface ItemTab<T extends string = string> {
  clave: T;
  etiqueta: ReactNode;
  /** Número pequeño tras la etiqueta (p. ej. pendientes). */
  contador?: number | null;
  href?: string;
  disabled?: boolean;
}

export interface PropsTabs<T extends string> {
  etiqueta: string;
  items: readonly ItemTab<T>[];
  valor: T;
  onCambio?: (v: T) => void;
  /**
   * Prefijo de id de paneles: cada pestaña controla `${idPanel}-${clave}` (o `idPanel` si `panelUnico`)
   * y su botón tiene id `${idPanel}-tab-${clave}` (para aria-labelledby del panel).
   */
  idPanel?: string;
  panelUnico?: boolean;
  /** Pegajosa bajo la cabecera móvil. */
  pegajosa?: boolean;
  tamano?: "sm" | "md";
  className?: string;
}

export function Tabs<T extends string>({ etiqueta, items, valor, onCambio, idPanel, panelUnico = false, pegajosa = false, tamano = "md", className }: PropsTabs<T>) {
  const uid = useId();
  const refs = useRef<(HTMLElement | null)[]>([]);
  const carril = useRef<HTMLDivElement>(null);
  const idx = Math.max(
    0,
    items.findIndex((i) => i.clave === valor),
  );
  const enlaces = items.some((i) => i.href);

  useEffect(() => {
    const el = refs.current[idx];
    const c = carril.current;
    if (!el || !c || c.scrollWidth <= c.clientWidth) return;
    const izq = el.offsetLeft - 24;
    const der = el.offsetLeft + el.offsetWidth + 24 - c.clientWidth;
    if (c.scrollLeft > izq) c.scrollTo({ left: izq, behavior: "smooth" });
    else if (c.scrollLeft < der) c.scrollTo({ left: der, behavior: "smooth" });
  }, [idx]);

  function teclado(e: KeyboardEvent<HTMLElement>, i: number) {
    let j: number | null = null;
    if (e.key === "ArrowRight") j = (i + 1) % items.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + items.length) % items.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = items.length - 1;
    if (j === null) return;
    e.preventDefault();
    onCambio?.(items[j].clave);
    refs.current[j]?.focus();
  }

  const clase = (activo: boolean) =>
    cx(
      "relative inline-flex shrink-0 items-center gap-1.5 px-3 font-medium whitespace-nowrap transition-colors duration-120 focus-visible:outline-offset-[-2px] disabled:opacity-40",
      tamano === "md" ? "h-11 text-body" : "h-10 text-small",
      activo ? "text-t1" : "text-t3 hover:text-t1",
    );
  const contenido = (it: ItemTab<T>, activo: boolean) => (
    <>
      {it.etiqueta}
      {it.contador ? (
        <span data-num className={cx("rounded-full px-1.5 text-[11px] leading-4 font-semibold", activo ? "bg-pos-soft text-pos" : "bg-s3 text-t2")}>
          {it.contador}
        </span>
      ) : null}
      <span
        aria-hidden="true"
        className={cx("absolute inset-x-3 -bottom-px h-0.5 rounded-full transition-colors duration-180", activo ? "bg-pos" : "bg-transparent")}
      />
    </>
  );

  const Contenedor = enlaces ? "nav" : "div";
  return (
    <Contenedor
      aria-label={enlaces ? etiqueta : undefined}
      className={cx(
        "-mx-4 border-b border-line lg:mx-0",
        pegajosa && "sticky top-[var(--alto-cabecera)] z-10 bg-bg lg:top-0",
        className,
      )}
    >
      <div
        ref={carril}
        role={enlaces ? undefined : "tablist"}
        aria-label={enlaces ? undefined : etiqueta}
        className="carril mascara-carril flex gap-1 px-2 lg:px-0 lg:[mask-image:none]"
      >
        {items.map((it, i) => {
          const activo = i === idx;
          if (it.href) {
            return (
              <Link
                key={it.clave}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                href={it.href}
                aria-current={activo ? "page" : undefined}
                className={clase(activo)}
                scroll={false}
              >
                {contenido(it, activo)}
              </Link>
            );
          }
          return (
            <button
              key={it.clave}
              ref={(el) => {
                refs.current[i] = el;
              }}
              id={`${idPanel ?? uid}-tab-${it.clave}`}
              type="button"
              role="tab"
              aria-selected={activo}
              aria-controls={idPanel ? (panelUnico ? idPanel : `${idPanel}-${it.clave}`) : undefined}
              tabIndex={activo ? 0 : -1}
              disabled={it.disabled}
              onClick={() => onCambio?.(it.clave)}
              onKeyDown={(e) => teclado(e, i)}
              className={clase(activo)}
            >
              {contenido(it, activo)}
            </button>
          );
        })}
      </div>
    </Contenedor>
  );
}
