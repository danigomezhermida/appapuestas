"use client";

/**
 * NumberField (DISENO §1.5, «Tu cuota»): 48 px de alto, valor `data-lg`, inputmode="decimal",
 * acepta coma y punto, valida en vivo (aria-invalid + mensaje) y botón limpiar.
 * Es controlado por TEXTO (lo que escribe el usuario); `parsear` convierte a número.
 *
 *   const [txt, setTxt] = useState("");
 *   <NumberField etiqueta="Tu cuota" valor={txt} onCambio={setTxt} parsear={parseCuota}
 *     mensajeInvalido="Escribe una cuota decimal mayor que 1" placeholder="1,90" />
 */
import { forwardRef, useId, useRef, type ReactNode } from "react";
import { parseDecimal } from "@/lib/format";
import { cx } from "./cx";
import { IconoCerrar } from "./Iconos";

export interface PropsNumberField {
  etiqueta: string;
  valor: string;
  onCambio: (texto: string, numero: number | null) => void;
  /** Texto → número (null = inválido). Por defecto parseDecimal (coma o punto). */
  parsear?: (texto: string) => number | null;
  /** Mensaje si hay texto que no se puede leer. */
  mensajeInvalido?: string;
  /** Error externo (rango, regla…): tiene prioridad. */
  error?: string | null;
  ayuda?: ReactNode;
  placeholder?: string;
  /** Prefijo/sufijo dentro del campo («€», «u»). */
  prefijo?: string;
  sufijo?: string;
  /** lg: 48 px + data-lg (Tu cuota) · md: 44/36 px + data-md (formularios). */
  tamano?: "lg" | "md";
  mostrarEtiqueta?: boolean;
  limpiable?: boolean;
  autoFocus?: boolean;
  name?: string;
  className?: string;
  onEnter?: () => void;
}

export const NumberField = forwardRef<HTMLInputElement, PropsNumberField>(function NumberField(
  {
    etiqueta,
    valor,
    onCambio,
    parsear = parseDecimal,
    mensajeInvalido = "Escribe un número (puedes usar coma o punto).",
    error,
    ayuda,
    placeholder,
    prefijo,
    sufijo,
    tamano = "lg",
    mostrarEtiqueta = true,
    limpiable = true,
    autoFocus,
    name,
    className,
    onEnter,
  },
  ref,
) {
  const id = useId();
  const interno = useRef<HTMLInputElement | null>(null);
  const n = valor.trim() ? parsear(valor) : null;
  const invalido = !!error || (valor.trim() !== "" && n === null);
  const mensaje = error ?? (invalido ? mensajeInvalido : null);

  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={id} className={mostrarEtiqueta ? "mb-1.5 block text-label text-t3" : "sr-only"}>
        {etiqueta}
      </label>
      <div
        className={cx(
          "flex items-center gap-2 rounded-ctl border bg-s3 px-3 transition-colors duration-120 focus-within:bg-s1 claro:bg-s1",
          tamano === "lg" ? "h-12" : "h-11 lg:h-9",
          invalido ? "border-neg focus-within:border-neg" : "border-line-2 focus-within:border-pos",
          "focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
        )}
      >
        {prefijo ? <span className="text-body text-t3">{prefijo}</span> : null}
        <input
          ref={(el) => {
            interno.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          id={id}
          name={name}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={valor}
          aria-invalid={invalido || undefined}
          aria-describedby={mensaje || ayuda ? `${id}-ayuda` : undefined}
          onChange={(e) => {
            // Sólo cifras, coma, punto y signo; el resto se descarta al teclear.
            const t = e.target.value.replace(/[^\d.,\-\s]/g, "");
            onCambio(t, t.trim() ? parsear(t) : null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter?.();
          }}
          className={cx(
            "h-full w-full min-w-0 bg-transparent text-t1 tabular-nums placeholder:text-t3/70 focus:outline-none focus-visible:outline-none",
            tamano === "lg" ? "text-data-lg" : "text-data-md",
          )}
        />
        {sufijo ? <span className="text-body text-t3">{sufijo}</span> : null}
        {limpiable && valor ? (
          <button
            type="button"
            aria-label={`Borrar ${etiqueta.toLowerCase()}`}
            onClick={() => {
              onCambio("", null);
              interno.current?.focus();
            }}
            className="-mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-t3 transition-colors hover:bg-s4 hover:text-t1"
          >
            <IconoCerrar width={16} height={16} />
          </button>
        ) : null}
      </div>
      {mensaje || ayuda ? (
        <p id={`${id}-ayuda`} role={mensaje ? "alert" : undefined} className={cx("mt-1.5 text-small", mensaje ? "text-neg" : "text-t3")}>
          {mensaje ?? ayuda}
        </p>
      ) : null}
    </div>
  );
});
