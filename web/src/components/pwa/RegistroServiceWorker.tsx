"use client";

import { useEffect } from "react";

/**
 * Registra /sw.js sólo en producción. En desarrollo elimina cualquier registro previo para que
 * la caché del service worker no oculte cambios (HMR).
 */
export function RegistroServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (process.env.NODE_ENV !== "production") {
      void navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => void r.unregister()));
      return;
    }
    const registrar = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {
        /* navegadores sin soporte o modo privado: la web sigue funcionando sin PWA */
      });
    };
    if (document.readyState === "complete") registrar();
    else {
      window.addEventListener("load", registrar, { once: true });
      return () => window.removeEventListener("load", registrar);
    }
  }, []);
  return null;
}
