"use client";

/**
 * Menú «…» de una línea (DISENO §3.5): botón con aria-haspopup y lista role="menu".
 * ↑/↓ recorren, Esc cierra y devuelve el foco, clic fuera cierra.
 */
import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/components/ui";
import { IconoPuntos } from "@/components/ui/Iconos";

export interface AccionMenu {
  clave: string;
  etiqueta: string;
  icono?: ReactNode;
  href?: string;
  onClick?: () => void;
  peligro?: boolean;
}

export function MenuAcciones({ etiqueta, acciones, id }: { etiqueta: string; acciones: AccionMenu[]; id?: string }) {
  const [abierto, setAbierto] = useState(false);
  const uid = useId();
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    if (!abierto) return;
    items.current[0]?.focus();
    const fuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);

  function cerrar(devolverFoco = true) {
    setAbierto(false);
    if (devolverFoco) boton.current?.focus();
  }

  function teclado(e: KeyboardEvent<HTMLDivElement>) {
    const i = items.current.findIndex((el) => el === document.activeElement);
    if (e.key === "Escape") {
      e.preventDefault();
      cerrar();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = acciones.length;
      const j = e.key === "ArrowDown" ? (i + 1) % n : (i - 1 + n) % n;
      items.current[j]?.focus();
    } else if (e.key === "Tab") {
      setAbierto(false);
    }
  }

  const clase = (peligro?: boolean) =>
    cx(
      "flex min-h-11 w-full items-center gap-2.5 rounded-[5px] px-2.5 text-left text-body whitespace-nowrap outline-none transition-colors duration-120 lg:min-h-9 lg:text-small [&_svg]:size-4 [&_svg]:shrink-0",
      peligro ? "text-neg hover:bg-neg-soft focus-visible:bg-neg-soft" : "text-t1 hover:bg-s3 focus-visible:bg-s3",
    );

  return (
    <div ref={raiz} className="relative" onKeyDown={abierto ? teclado : undefined}>
      <button
        ref={boton}
        id={id}
        type="button"
        aria-label={etiqueta}
        aria-haspopup="menu"
        aria-expanded={abierto}
        aria-controls={abierto ? `${uid}-menu` : undefined}
        onClick={() => setAbierto((v) => !v)}
        className={cx(
          "flex size-11 items-center justify-center rounded-ctl text-t3 transition-colors duration-120 hover:bg-s3 hover:text-t1 lg:size-8",
          abierto && "bg-s3 text-t1",
        )}
      >
        <IconoPuntos width={18} height={18} />
      </button>
      {abierto ? (
        <div
          id={`${uid}-menu`}
          role="menu"
          aria-label={etiqueta}
          className="absolute top-full right-0 z-30 mt-1 min-w-48 rounded-panel p-1 capa-flotante animate-aparece"
        >
          {acciones.map((a, i) =>
            a.href ? (
              <Link
                key={a.clave}
                ref={(el) => {
                  items.current[i] = el;
                }}
                role="menuitem"
                tabIndex={-1}
                href={a.href}
                onClick={() => cerrar(false)}
                className={clase(a.peligro)}
              >
                {a.icono}
                {a.etiqueta}
              </Link>
            ) : (
              <button
                key={a.clave}
                ref={(el) => {
                  items.current[i] = el;
                }}
                role="menuitem"
                tabIndex={-1}
                type="button"
                onClick={() => {
                  cerrar(false);
                  a.onClick?.();
                }}
                className={clase(a.peligro)}
              >
                {a.icono}
                {a.etiqueta}
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
