import Link from "next/link";
import { IconoAviso } from "@/components/ui/Iconos";
import { AVISO_RESPONSABLE } from "@/lib/navegacion";

/** Aviso visible de datos sintéticos (CONTRACTS §7). */
export function AvisoDemo() {
  return (
    <div role="note" className="border-b border-aviso/25 bg-aviso/10 px-4 py-1.5 text-center text-xs text-aviso">
      <IconoAviso width={14} height={14} className="mr-1.5 inline -translate-y-px" />
      <strong className="font-semibold">Datos de demostración</strong>
      <span className="text-aviso/80"> · equipos y jugadores ficticios generados automáticamente; no son datos reales.</span>
    </div>
  );
}

/** Pie persistente de juego responsable. */
export function AvisoResponsable() {
  return (
    <footer className="border-t border-borde px-4 py-4 text-center text-xs text-texto-3">
      <p className="font-medium text-texto-2">{AVISO_RESPONSABLE}</p>
      <p className="mt-1">Esta web no es una casa de apuestas ni acepta apuestas.</p>
      <p className="mt-1">
        <Link
          href="/privacidad"
          className="-my-3 inline-flex min-h-10 items-center underline-offset-2 hover:text-acento hover:underline lg:my-0 lg:min-h-0"
        >
          Privacidad y aviso legal
        </Link>
      </p>
    </footer>
  );
}
