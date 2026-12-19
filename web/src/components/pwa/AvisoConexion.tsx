"use client";

import { useSyncExternalStore } from "react";
import { IconoSinConexion } from "@/components/ui/Iconos";

function suscribir(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Banda superior discreta (t2) cuando el navegador pierde la conexión (DISENO §4). */
export function AvisoConexion() {
  const offline = useSyncExternalStore(
    suscribir,
    () => !navigator.onLine,
    () => false,
  );
  if (!offline) return null;
  return (
    <div role="status" className="flex min-h-7 items-center justify-center gap-1.5 border-b border-line bg-s2 px-4 py-1 text-small text-t2">
      <IconoSinConexion width={14} height={14} className="shrink-0 text-t3" />
      <span>
        <strong className="font-medium text-t1">Sin conexión</strong> · mostrando datos guardados
      </span>
    </div>
  );
}
