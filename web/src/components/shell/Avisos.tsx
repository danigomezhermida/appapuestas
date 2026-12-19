import Link from "next/link";
import { IconoAviso } from "@/components/ui/Iconos";
import { AVISO_RESPONSABLE } from "@/lib/navegacion";

/** Banda fina ámbar-soft de datos sintéticos (DISENO §4 · CONTRACTS §7). */
export function AvisoDemo() {
  return (
    <div role="note" className="flex min-h-7 items-center justify-center gap-1.5 bg-warn-soft px-4 py-1 text-center text-small text-warn">
      <IconoAviso width={14} height={14} className="shrink-0" />
      <p className="min-w-0">
        <strong className="font-semibold">Datos de demostración</strong>
        <span className="hidden sm:inline"> · equipos y jugadores ficticios generados automáticamente; no son datos reales.</span>
      </p>
    </div>
  );
}

/** Pie persistente de juego responsable. */
export function AvisoResponsable() {
  return (
    <footer className="mx-auto w-full max-w-[var(--ancho-max)] px-4 pt-6 pb-8 lg:px-8">
      <div className="flex flex-col gap-2 border-t border-line pt-5 text-small text-t3 sm:flex-row sm:items-center sm:justify-between">
        <p className="font-medium text-t2">{AVISO_RESPONSABLE}</p>
        <p className="flex flex-wrap items-center gap-x-3">
          <span>No es una casa de apuestas ni acepta apuestas.</span>
          <Link
            href="/privacidad"
            className="-my-3 inline-flex min-h-11 items-center underline decoration-line-2 underline-offset-2 transition-colors hover:text-t1 hover:decoration-t3 lg:my-0 lg:min-h-0"
          >
            Privacidad y aviso legal
          </Link>
        </p>
      </div>
    </footer>
  );
}
