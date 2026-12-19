"use client";

/**
 * Pantallas de error y "no encontrado" compartidas por las rutas (error.tsx / not-found.tsx).
 * El error se registra en consola sólo en desarrollo; en producción se muestra el `digest`
 * (identificador del registro del servidor) para poder reportarlo.
 */
import Link from "next/link";
import { useEffect } from "react";
import { IconoAviso } from "@/components/ui/Iconos";
import { Tarjeta } from "@/components/ui/basicos";

const BOTON_PRIMARIO =
  "inline-flex h-10 items-center rounded-lg bg-acento px-4 text-sm font-semibold text-fondo transition-colors hover:bg-acento-fuerte";
const BOTON_SECUNDARIO =
  "inline-flex h-10 items-center rounded-lg border border-borde-fuerte px-4 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento";

export interface PropsErrorRuta {
  error: Error & { digest?: string };
  reset: () => void;
  /** Qué no se pudo cargar, p. ej. "la ficha del jugador". */
  que?: string;
  volver?: { href: string; texto: string };
}

export function ErrorRuta({ error, reset, que = "los datos", volver = { href: "/", texto: "Ir a la jornada" } }: PropsErrorRuta) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") console.warn(error);
  }, [error]);
  return (
    <Tarjeta className="mx-auto max-w-md p-8 text-center">
      <span className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-aviso/10 text-aviso" aria-hidden="true">
        <IconoAviso />
      </span>
      <h1 className="text-lg font-semibold text-texto">No se pudo cargar {que}</h1>
      <p className="mt-1 text-sm text-texto-2">
        Puede ser un corte momentáneo de la conexión o de la fuente de datos. Inténtalo de nuevo en unos segundos.
      </p>
      {error.digest ? <p className="num mt-2 text-xs text-texto-3">Código: {error.digest}</p> : null}
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={reset} className={BOTON_PRIMARIO}>
          Reintentar
        </button>
        <Link href={volver.href} className={BOTON_SECUNDARIO}>
          {volver.texto}
        </Link>
      </div>
    </Tarjeta>
  );
}

export function NoEncontradoRuta({
  titulo = "Página no encontrada",
  texto = "La página o el elemento que buscas no existe o ya no está disponible.",
  volver = { href: "/", texto: "Volver a la jornada" },
  buscar = true,
}: {
  titulo?: string;
  texto?: string;
  volver?: { href: string; texto: string };
  buscar?: boolean;
}) {
  return (
    <Tarjeta className="mx-auto max-w-md p-8 text-center">
      <p className="num text-xs font-semibold tracking-widest text-texto-3">404</p>
      <h1 className="mt-1 text-lg font-semibold text-texto">{titulo}</h1>
      <p className="mt-1 text-sm text-texto-2">{texto}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link href={volver.href} className={BOTON_PRIMARIO}>
          {volver.texto}
        </Link>
        {buscar ? (
          <Link href="/buscar" className={BOTON_SECUNDARIO}>
            Buscar
          </Link>
        ) : null}
      </div>
    </Tarjeta>
  );
}
