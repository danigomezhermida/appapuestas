import type { Metadata } from "next";
import Link from "next/link";
import { BotonReintentar } from "@/components/pwa/BotonReintentar";
import { Tarjeta } from "@/components/ui/basicos";

export const metadata: Metadata = { title: "Sin conexión", robots: { index: false, follow: false } };

/** Página de respaldo del service worker cuando no hay red y la URL no está en caché. */
export default function OfflinePage() {
  return (
    <Tarjeta className="mx-auto max-w-md p-8 text-center">
      <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-superficie-3 text-texto-2" aria-hidden="true">
        <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 8.8a15 15 0 0 1 20 0M5 12.6a10 10 0 0 1 14 0M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" />
        </svg>
      </span>
      <h1 className="text-lg font-semibold text-texto">Sin conexión</h1>
      <p className="mt-1 text-sm text-texto-2">
        Esta página no está guardada en el dispositivo. Tus líneas seguidas y tu banca sí funcionan sin conexión.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <BotonReintentar />
        <Link
          href="/seguimiento"
          className="inline-flex h-10 items-center rounded-lg border border-borde-fuerte px-4 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento"
        >
          Mis líneas
        </Link>
      </div>
    </Tarjeta>
  );
}
