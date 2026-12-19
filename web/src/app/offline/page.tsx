import type { Metadata } from "next";
import Link from "next/link";
import { BotonReintentar } from "@/components/pwa/BotonReintentar";
import { claseBoton } from "@/components/ui/Boton";
import { IconoSinConexion } from "@/components/ui/Iconos";

export const metadata: Metadata = { title: "Sin conexión", robots: { index: false, follow: false } };

/** Página de respaldo del service worker cuando no hay red y la URL no está en caché. */
export default function OfflinePage() {
  return (
    <div className="mx-auto flex max-w-lg flex-col items-center px-2 pt-10 pb-6 text-center lg:pt-16">
      <span aria-hidden="true" className="flex size-12 items-center justify-center rounded-full border border-line bg-s2 text-t2">
        <IconoSinConexion width={22} height={22} />
      </span>
      <h1 className="mt-4 text-title text-t1">Sin conexión</h1>
      <p className="mt-2 max-w-md text-body text-t2">
        Esta página no está guardada en el dispositivo. Tus líneas seguidas y tu banca sí funcionan sin conexión.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <BotonReintentar />
        <Link href="/seguimiento" className={claseBoton("secundario")}>
          Mis líneas
        </Link>
      </div>
    </div>
  );
}
