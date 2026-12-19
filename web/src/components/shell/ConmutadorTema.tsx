"use client";

/**
 * Conmutador de tema (Sistema · Oscuro · Claro). El icono visible lo decide CSS con
 * `data-tema-pref` en <html> (fijado antes del primer pintado), así que no hay parpadeo
 * ni desajuste de hidratación.
 */
import { IconoLuna, IconoSistema, IconoSol } from "@/components/ui/Iconos";
import { cx } from "@/components/ui/cx";
import { NOMBRE_TEMA, siguienteTema, useTema } from "./tema";
import type { PreferenciaTema } from "./preferenciasShell";

/** Botón que rota Sistema → Oscuro → Claro (cabecera móvil y carril plegado). */
export function BotonTema({ className }: { className?: string }) {
  const { pref, ciclar } = useTema();
  const etiqueta = `Tema: ${NOMBRE_TEMA[pref]}. Cambiar a ${NOMBRE_TEMA[siguienteTema(pref)].toLowerCase()}`;
  return (
    <button
      type="button"
      onClick={ciclar}
      aria-label={etiqueta}
      title={etiqueta}
      className={cx(
        "inline-flex size-11 shrink-0 items-center justify-center rounded-ctl text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1 lg:size-9",
        className,
      )}
    >
      <IconoSistema className="icono-tema icono-tema-sistema" width={20} height={20} />
      <IconoLuna className="icono-tema icono-tema-oscuro" width={20} height={20} />
      <IconoSol className="icono-tema icono-tema-claro" width={20} height={20} />
    </button>
  );
}

const OPCIONES: { clave: PreferenciaTema; Icono: typeof IconoSol }[] = [
  { clave: "sistema", Icono: IconoSistema },
  { clave: "oscuro", Icono: IconoLuna },
  { clave: "claro", Icono: IconoSol },
];

/** Segmented de 3 iconos (pie de la barra lateral desplegada). */
export function SelectorTema({ className }: { className?: string }) {
  const { pref, cambiar } = useTema();
  return (
    <div role="radiogroup" aria-label="Tema" className={cx("flex w-full gap-0.5 rounded-ctl bg-s3 p-0.5", className)}>
      {OPCIONES.map(({ clave, Icono }) => {
        const activo = pref === clave;
        return (
          <button
            key={clave}
            type="button"
            role="radio"
            aria-checked={activo}
            aria-label={`Tema ${NOMBRE_TEMA[clave].toLowerCase()}`}
            title={NOMBRE_TEMA[clave]}
            onClick={() => cambiar(clave)}
            onKeyDown={(e) => {
              const i = OPCIONES.findIndex((o) => o.clave === clave);
              const d = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
              if (!d) return;
              e.preventDefault();
              const sig = OPCIONES[(i + d + OPCIONES.length) % OPCIONES.length].clave;
              cambiar(sig);
              (e.currentTarget.parentElement?.querySelector(`[aria-label="Tema ${NOMBRE_TEMA[sig].toLowerCase()}"]`) as HTMLElement | null)?.focus();
            }}
            tabIndex={activo ? 0 : -1}
            className={cx(
              "flex h-7 flex-1 items-center justify-center rounded-[5px] border transition-colors duration-120 focus-visible:outline-offset-0",
              activo ? "border-line-2 bg-s1 text-t1 shadow-xs" : "border-transparent text-t3 hover:text-t1",
            )}
          >
            <Icono width={16} height={16} />
          </button>
        );
      })}
    </div>
  );
}
