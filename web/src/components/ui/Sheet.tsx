"use client";

/**
 * Sheet (DISENO §1.5): en móvil, hoja inferior con asa (máx. 88 vh); en PC, panel lateral
 * derecho de 420 px (`lado="derecha"`, por defecto) o diálogo centrado (`lado="centro"`).
 * Usa <dialog> modal nativo: foco atrapado, Esc cierra, el foco vuelve al disparador, velo
 * rgb(0 0 0 / .55) y scroll del fondo bloqueado. Clic en el velo cierra.
 *
 *   const [abierta, setAbierta] = useState(false);
 *   <Sheet abierta={abierta} onCerrar={() => setAbierta(false)} titulo="Seguir línea"
 *     pie={<Boton variante="primario" bloque>Guardar</Boton>}>…</Sheet>
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cx } from "./cx";
import { IconoCerrar } from "./Iconos";

export interface PropsSheet {
  abierta: boolean;
  onCerrar: () => void;
  titulo: ReactNode;
  descripcion?: ReactNode;
  children: ReactNode;
  /** Zona fija inferior (acciones). */
  pie?: ReactNode;
  /** PC: panel derecho 420 px o diálogo centrado 480 px. */
  lado?: "derecha" | "centro";
  className?: string;
}

export function Sheet({ abierta, onCerrar, titulo, descripcion, children, pie, lado = "derecha", className }: PropsSheet) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const cerrarRef = useRef(onCerrar);
  useEffect(() => {
    cerrarRef.current = onCerrar;
  }, [onCerrar]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    else if (!abierta && d.open) d.close();
  }, [abierta]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    const alCerrar = () => cerrarRef.current();
    const cancelar = (e: Event) => {
      e.preventDefault();
      cerrarRef.current();
    };
    d.addEventListener("close", alCerrar);
    d.addEventListener("cancel", cancelar);
    return () => {
      d.removeEventListener("close", alCerrar);
      d.removeEventListener("cancel", cancelar);
    };
  }, []);

  return (
    <dialog
      ref={ref}
      data-modal
      aria-labelledby={`${id}-titulo`}
      aria-describedby={descripcion ? `${id}-desc` : undefined}
      onClick={(e) => {
        // Clic fuera del contenido (en el velo): el target es el propio <dialog>.
        if (e.target === e.currentTarget) onCerrar();
      }}
      className={cx(
        "m-0 mt-auto flex max-h-[88dvh] w-full max-w-none flex-col overflow-hidden rounded-t-capa border-x-0 border-b-0 p-0 text-t1 capa-flotante not-open:hidden",
        "animate-hoja-arriba pb-[env(safe-area-inset-bottom)]",
        lado === "derecha"
          ? "lg:ml-auto lg:h-dvh lg:max-h-none lg:w-[420px] lg:animate-hoja-derecha lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l lg:pb-0"
          : "lg:m-auto lg:max-h-[80vh] lg:w-[480px] lg:animate-aparece lg:rounded-capa lg:border",
        className,
      )}
    >
      <div aria-hidden="true" className="mx-auto mt-2 h-1 w-9 shrink-0 rounded-full bg-line-2 lg:hidden" />
      <header className="flex shrink-0 items-start justify-between gap-3 border-b border-line px-4 pt-3 pb-3 lg:px-5 lg:pt-5 lg:pb-4">
        <div className="min-w-0">
          <h2 id={`${id}-titulo`} className="text-heading text-t1">
            {titulo}
          </h2>
          {descripcion ? (
            <p id={`${id}-desc`} className="mt-0.5 text-small text-t3">
              {descripcion}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onCerrar}
          aria-label="Cerrar"
          className="-mt-1.5 -mr-2 flex size-10 shrink-0 items-center justify-center rounded-ctl text-t3 transition-colors hover:bg-s3 hover:text-t1 lg:size-8"
        >
          <IconoCerrar width={18} height={18} />
        </button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 lg:px-5">{abierta ? children : null}</div>
      {pie ? <footer className="shrink-0 border-t border-line bg-s2 px-4 py-3 lg:px-5">{pie}</footer> : null}
    </dialog>
  );
}
