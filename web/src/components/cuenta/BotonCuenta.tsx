"use client";

import Link from "next/link";
import { cx } from "@/components/ui";
import { IconoUsuario } from "@/components/ui/Iconos";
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
      className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1 lg:size-9"
    >
      <IconoUsuario width={20} height={20} />
      {conSesion ? (
        <span
          aria-hidden="true"
          className={cx(
            "absolute top-2 right-2 size-2 rounded-full ring-2 ring-bg lg:top-1 lg:right-1",
            e.fase === "error" ? "bg-neg-fill" : e.fase === "sincronizando" ? "bg-info" : "bg-pos-fill",
          )}
        />
      ) : null}
    </Link>
  );
}
