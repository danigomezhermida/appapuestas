"use client";

import Link from "next/link";
import { cx } from "@/components/ui/basicos";
import { useEstadoCuenta } from "./PanelCuenta";

/** Acceso a /cuenta en la cabecera (sólo con Supabase configurado), con un punto de estado. */
export function BotonCuenta() {
  const e = useEstadoCuenta();
  const conSesion = !!e.userId;
  const etiqueta = conSesion
    ? `Cuenta: ${e.email ?? "sesión iniciada"}${e.fase === "error" ? " (error de sincronización)" : e.fase === "sincronizando" ? " (sincronizando)" : ""}`
    : "Entrar para sincronizar";
  return (
    <Link
      href="/cuenta"
      aria-label={etiqueta}
      title={etiqueta}
      className="relative flex size-10 lg:size-9 shrink-0 items-center justify-center rounded-lg border border-borde bg-superficie text-texto-2 transition-colors hover:border-borde-fuerte hover:text-texto"
    >
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="8.5" r="3.5" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </svg>
      {conSesion ? (
        <span
          aria-hidden="true"
          className={cx(
            "absolute -right-0.5 -top-0.5 size-2.5 rounded-full ring-2 ring-fondo",
            e.fase === "error" ? "bg-rojo" : e.fase === "sincronizando" ? "bg-info" : "bg-acento",
          )}
        />
      ) : null}
    </Link>
  );
}
