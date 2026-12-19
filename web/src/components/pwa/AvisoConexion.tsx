"use client";

import { useSyncExternalStore } from "react";

function suscribir(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

/** Banda discreta cuando el navegador pierde la conexión (los datos mostrados pueden ser de caché). */
export function AvisoConexion() {
  const offline = useSyncExternalStore(
    suscribir,
    () => !navigator.onLine,
    () => false,
  );
  if (!offline) return null;
  return (
    <div role="status" className="border-b border-info/25 bg-info/10 px-4 py-1.5 text-center text-xs text-info">
      Sin conexión · se muestran datos guardados en el dispositivo cuando existen.
    </div>
  );
}
