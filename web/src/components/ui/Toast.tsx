"use client";

/**
 * Toast (DISENO §2.1): confirmación breve con acción opcional («Línea guardada · Ver»).
 * `toast()` se puede llamar desde cualquier componente de cliente; <Toaster /> está montado una
 * sola vez en el layout raíz (abajo, sobre la barra inferior en móvil; abajo a la derecha en PC).
 *
 *   toast({ mensaje: "Línea guardada", accion: { etiqueta: "Ver en Seguimiento", href: "/seguimiento" } });
 *   toast({ mensaje: "No se pudo guardar", tono: "error", accion: { etiqueta: "Reintentar", onClick: reintentar } });
 */
import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { cx } from "./cx";
import { IconoAviso, IconoCerrar, IconoCheck, IconoInfo } from "./Iconos";

export interface AccionToast {
  etiqueta: string;
  href?: string;
  onClick?: () => void;
}

export interface OpcionesToast {
  mensaje: string;
  /** Línea secundaria (t2). */
  detalle?: string;
  accion?: AccionToast;
  /** exito: check pos · info: neutro · error: aviso (no coral: el coral es fallo de línea). */
  tono?: "exito" | "info" | "error";
  /** ms (por defecto 4 500; 7 000 con acción). */
  duracion?: number;
}

interface ToastVivo extends OpcionesToast {
  id: number;
}

let lista: ToastVivo[] = [];
let siguiente = 1;
const oyentes = new Set<() => void>();
const emitir = () => oyentes.forEach((f) => f());

export function toast(op: OpcionesToast | string): number {
  const o: OpcionesToast = typeof op === "string" ? { mensaje: op } : op;
  const id = siguiente++;
  // Máximo 3 a la vez: el más antiguo sale.
  lista = [...lista, { ...o, tono: o.tono ?? "exito", id }].slice(-3);
  emitir();
  return id;
}

export function cerrarToast(id: number) {
  lista = lista.filter((t) => t.id !== id);
  emitir();
}

const VACIA: ToastVivo[] = [];
function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

function Elemento({ t }: { t: ToastVivo }) {
  useEffect(() => {
    const ms = t.duracion ?? (t.accion ? 7000 : 4500);
    const h = setTimeout(() => cerrarToast(t.id), ms);
    return () => clearTimeout(h);
  }, [t]);
  const Icono = t.tono === "error" ? IconoAviso : t.tono === "info" ? IconoInfo : IconoCheck;
  return (
    <li
      role={t.tono === "error" ? "alert" : "status"}
      className="pointer-events-auto flex w-full animate-toast items-center gap-3 rounded-panel py-2.5 pr-2 pl-3.5 capa-flotante lg:w-[380px]"
    >
      <Icono
        width={18}
        height={18}
        className={cx("shrink-0", t.tono === "error" ? "text-warn" : t.tono === "info" ? "text-t2" : "text-pos")}
      />
      <div className="min-w-0 flex-1">
        <p className="text-body font-medium text-t1">{t.mensaje}</p>
        {t.detalle ? <p className="text-small text-t2">{t.detalle}</p> : null}
      </div>
      {t.accion ? (
        t.accion.href ? (
          <Link
            href={t.accion.href}
            onClick={() => cerrarToast(t.id)}
            className="inline-flex h-9 shrink-0 items-center rounded-ctl px-2.5 text-body font-semibold text-pos transition-colors hover:bg-pos-soft"
          >
            {t.accion.etiqueta}
          </Link>
        ) : (
          <button
            type="button"
            onClick={() => {
              t.accion?.onClick?.();
              cerrarToast(t.id);
            }}
            className="inline-flex h-9 shrink-0 items-center rounded-ctl px-2.5 text-body font-semibold text-pos transition-colors hover:bg-pos-soft"
          >
            {t.accion.etiqueta}
          </button>
        )
      ) : null}
      <button
        type="button"
        aria-label="Cerrar aviso"
        onClick={() => cerrarToast(t.id)}
        className="flex size-9 shrink-0 items-center justify-center rounded-ctl text-t3 transition-colors hover:bg-s3 hover:text-t1"
      >
        <IconoCerrar width={16} height={16} />
      </button>
    </li>
  );
}

/** Región de toasts (una por app, en el layout raíz). */
export function Toaster() {
  const toasts = useSyncExternalStore(
    suscribir,
    () => lista,
    () => VACIA,
  );
  return (
    <ol
      aria-live="polite"
      aria-label="Avisos"
      className="pointer-events-none fixed inset-x-3 bottom-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom)+12px)] z-[60] flex flex-col items-center gap-2 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:items-end"
    >
      {toasts.map((t) => (
        <Elemento key={t.id} t={t} />
      ))}
    </ol>
  );
}
