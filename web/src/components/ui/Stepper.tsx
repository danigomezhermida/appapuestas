"use client";

/**
 * Stepper de línea (DISENO §1.5): `−  1,5  +` con el valor `data-md` centrado.
 * Botones 44 px móvil / 36 px PC; mantener pulsado repite; con foco en el valor, ↑/↓ (y
 * RePág/AvPág ×5, Inicio/Fin) cambian el valor (role="spinbutton").
 *
 *   <Stepper etiqueta="Línea" valor={1.5} onCambio={setLinea} min={0.5} max={10.5} paso={1} />
 */
import { useCallback, useEffect, useId, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { formatNumeroCompacto } from "@/lib/format";
import { cx } from "./cx";
import { IconoMas, IconoMenos } from "./Iconos";

export interface PropsStepper {
  valor: number;
  onCambio: (v: number) => void;
  etiqueta?: string;
  mostrarEtiqueta?: boolean;
  min?: number;
  max?: number;
  paso?: number;
  /** Texto tras el valor («u», «€»…). */
  sufijo?: string;
  /** Formato del valor (por defecto es-ES con hasta 2 decimales). */
  formato?: (v: number) => string;
  /** Redondeo tras cada paso (por defecto, a múltiplos de 0,5 si paso es múltiplo de 0,5). */
  redondeo?: (v: number) => number;
  tamano?: "sm" | "md";
  /** Texto para lectores de pantalla («Más de 1,5 remates»). */
  textoValor?: string;
  className?: string;
}

const RETARDO_REPETICION = 380;
const INTERVALO_REPETICION = 85;

function redondeoPorDefecto(paso: number) {
  const mitades = Math.abs(paso * 2 - Math.round(paso * 2)) < 1e-9;
  return mitades ? (v: number) => Math.round(v * 2) / 2 : (v: number) => Math.round(v * 100) / 100;
}

export function Stepper({
  valor,
  onCambio,
  etiqueta = "Línea",
  mostrarEtiqueta = false,
  min = 0.5,
  max = 40.5,
  paso = 1,
  sufijo,
  formato = (v) => formatNumeroCompacto(v, 2),
  redondeo,
  tamano = "md",
  textoValor,
  className,
}: PropsStepper) {
  const id = useId();
  const valorRef = useRef(valor);
  useEffect(() => {
    valorRef.current = valor;
  }, [valor]);
  const timers = useRef<{ t?: ReturnType<typeof setTimeout>; i?: ReturnType<typeof setInterval> }>({});
  const red = redondeo ?? redondeoPorDefecto(paso);

  const aplicar = useCallback(
    (delta: number) => {
      const v = Math.min(max, Math.max(min, red(valorRef.current + delta)));
      if (Math.abs(v - valorRef.current) < 1e-9) return false;
      valorRef.current = v;
      onCambio(v);
      return true;
    },
    [max, min, onCambio, red],
  );

  const parar = useCallback(() => {
    clearTimeout(timers.current.t);
    clearInterval(timers.current.i);
    timers.current = {};
  }, []);
  useEffect(() => parar, [parar]);

  function empezar(e: PointerEvent<HTMLButtonElement>, dir: 1 | -1) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    aplicar(dir * paso);
    parar();
    timers.current.t = setTimeout(() => {
      timers.current.i = setInterval(() => {
        if (!aplicar(dir * paso)) parar();
      }, INTERVALO_REPETICION);
    }, RETARDO_REPETICION);
  }

  function teclado(e: KeyboardEvent<HTMLElement>) {
    const mapa: Record<string, () => void> = {
      ArrowUp: () => aplicar(paso),
      ArrowRight: () => aplicar(paso),
      ArrowDown: () => aplicar(-paso),
      ArrowLeft: () => aplicar(-paso),
      PageUp: () => aplicar(paso * 5),
      PageDown: () => aplicar(-paso * 5),
      Home: () => aplicar(min - valorRef.current),
      End: () => aplicar(max - valorRef.current),
    };
    const f = mapa[e.key];
    if (!f) return;
    e.preventDefault();
    f();
  }

  const txt = formato(valor);
  const boton = cx(
    "flex items-center justify-center text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1 active:bg-s4 disabled:pointer-events-none disabled:opacity-35 touch-manipulation select-none",
    tamano === "md" ? "w-11 lg:w-9" : "w-9 lg:w-8",
  );
  return (
    <div className={cx("min-w-0", className)}>
      <span id={id} className={mostrarEtiqueta ? "mb-1.5 block text-label text-t3" : "sr-only"}>
        {etiqueta}
      </span>
      <div
        role="group"
        aria-labelledby={id}
        className={cx(
          "inline-flex items-stretch rounded-ctl border border-line-2 bg-s1 shadow-xs",
          tamano === "md" ? "h-11 lg:h-9" : "h-9 lg:h-8",
        )}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Bajar ${etiqueta.toLowerCase()}`}
          disabled={valor - paso < min - 1e-9}
          onPointerDown={(e) => empezar(e, -1)}
          onPointerUp={parar}
          onPointerCancel={parar}
          onLostPointerCapture={parar}
          onClick={(e) => {
            // Activación por teclado/lector (detail 0); el ratón ya actuó en pointerdown.
            if (e.detail === 0) aplicar(-paso);
          }}
          className={cx(boton, "rounded-l-[5px]")}
        >
          <IconoMenos width={16} height={16} />
        </button>
        <span
          role="spinbutton"
          tabIndex={0}
          aria-labelledby={id}
          aria-valuenow={valor}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuetext={textoValor ?? `${txt}${sufijo ? ` ${sufijo}` : ""}`}
          onKeyDown={teclado}
          className={cx(
            "flex min-w-14 items-center justify-center gap-1 border-x border-line px-2 text-data-md text-t1 focus-visible:outline-offset-0",
          )}
        >
          {txt}
          {sufijo ? <span className="text-small font-normal text-t3">{sufijo}</span> : null}
        </span>
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Subir ${etiqueta.toLowerCase()}`}
          disabled={valor + paso > max + 1e-9}
          onPointerDown={(e) => empezar(e, 1)}
          onPointerUp={parar}
          onPointerCancel={parar}
          onLostPointerCapture={parar}
          onClick={(e) => {
            if (e.detail === 0) aplicar(paso);
          }}
          className={cx(boton, "rounded-r-[5px]")}
        >
          <IconoMas width={16} height={16} />
        </button>
      </div>
    </div>
  );
}
