"use client";

/**
 * Command Bar global (DISENO §2.3). Se abre con ⌘K / Ctrl+K o «/» (fuera de campos de texto),
 * con el campo de búsqueda de la cabecera móvil o el botón «Buscar» de la barra lateral.
 * PC: modal centrado de 640 px (r-lg). Móvil: pantalla completa.
 * También registra los atajos «G J/T/S/B» (ir a Jornada/Tendencias/Seguimiento/Banca) y «[»
 * (plegar la barra lateral).
 */
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { cambiarLateral } from "../tema";
import { alternarComandos, abrirComandos, cerrarComandos, useComandosAbierta } from "./estado";
import { PanelComandos } from "./PanelComandos";

function escribiendo(t: EventTarget | null): boolean {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable;
}

const DESTINOS: Record<string, string> = { j: "/", t: "/tendencias", s: "/seguimiento", b: "/seguimiento/banca" };

export function CommandBar() {
  const abierta = useComandosAbierta();
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  // Cerrar al cambiar de ruta (p. ej. navegación con atrás/adelante).
  useEffect(() => {
    cerrarComandos();
  }, [pathname]);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (abierta && !d.open) d.showModal();
    else if (!abierta && d.open) d.close();
  }, [abierta]);

  useEffect(() => {
    let g = 0;
    function tecla(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        alternarComandos();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || escribiendo(e.target) || ref.current?.open) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "/") {
        e.preventDefault();
        abrirComandos();
        return;
      }
      const k = e.key.toLowerCase();
      if (k === "g") {
        g = Date.now();
        return;
      }
      if (g && Date.now() - g < 900 && DESTINOS[k]) {
        e.preventDefault();
        g = 0;
        router.push(DESTINOS[k]);
        return;
      }
      g = 0;
      if (e.key === "[" && window.matchMedia("(min-width: 1024px)").matches) {
        cambiarLateral(document.documentElement.getAttribute("data-lateral") !== "plegada");
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [router]);

  return (
    <dialog
      ref={ref}
      data-modal
      aria-label="Buscar y acciones"
      onClose={() => cerrarComandos()}
      onCancel={(e) => {
        e.preventDefault();
        cerrarComandos();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) cerrarComandos();
      }}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden bg-s2 p-0 text-t1 not-open:hidden open:flex open:flex-col lg:mx-auto lg:mt-[12vh] lg:h-fit lg:max-h-[76vh] lg:w-[640px] lg:animate-aparece lg:rounded-capa lg:capa-flotante"
    >
      {abierta ? <PanelComandos modo="modal" onCerrar={cerrarComandos} /> : null}
    </dialog>
  );
}
