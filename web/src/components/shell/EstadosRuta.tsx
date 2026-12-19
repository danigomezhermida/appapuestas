"use client";

/**
 * Pantallas de error y "no encontrado" compartidas por las rutas (error.tsx / not-found.tsx).
 * El error se registra en consola sólo en desarrollo; en producción se muestra el `digest`
 * (identificador del registro del servidor) para poder reportarlo. Icono neutro (el coral se
 * reserva para fallo de línea / EV negativo).
 */
import { useEffect } from "react";
import { claseBoton } from "@/components/ui/Boton";
import { ErrorState } from "@/components/ui/Estados";
import { IconoBuscar } from "@/components/ui/Iconos";
import Link from "next/link";
import { abrirComandos } from "./comandos/estado";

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
    <div className="mx-auto max-w-lg pt-6 lg:pt-12">
      <ErrorState
        titulo={`No se pudo cargar ${que}`}
        descripcion="Puede ser un corte momentáneo de la conexión o de la fuente de datos. Tus filtros se conservan: inténtalo de nuevo en unos segundos."
        onReintentar={reset}
        codigo={error.digest}
        accion={
          <Link href={volver.href} className={claseBoton("fantasma")}>
            {volver.texto}
          </Link>
        }
      />
    </div>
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
    <div className="mx-auto flex max-w-lg flex-col items-center px-2 pt-10 pb-6 text-center lg:pt-16">
      <p className="font-mono text-label text-t3">Error 404</p>
      <h1 className="mt-2 text-title text-t1 lg:text-display">{titulo}</h1>
      <p className="mt-2 max-w-md text-body text-t2">{texto}</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link href={volver.href} className={claseBoton("primario")}>
          {volver.texto}
        </Link>
        {buscar ? (
          <button type="button" onClick={abrirComandos} className={claseBoton("secundario")}>
            <IconoBuscar />
            Buscar
          </button>
        ) : null}
      </div>
    </div>
  );
}
