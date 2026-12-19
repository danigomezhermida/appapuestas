"use client";

/**
 * Botón de calendario del carril de días: abre el selector nativo de fecha y navega a
 * `/?fecha=AAAA-MM-DD`. El <input type="date"> queda oculto visualmente pero presente
 * (showPicker lo necesita) y accesible por teclado como alternativa.
 */
import { useRouter } from "next/navigation";
import { useRef, useTransition } from "react";
import { claseChip, cx } from "@/components/ui";
import { IconoJornada } from "@/components/ui/Iconos";

export function SelectorFecha({ valor, hoy, activo }: { valor: string; hoy: string; activo: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLInputElement>(null);
  const [pendiente, startTransition] = useTransition();

  function abrir() {
    const el = ref.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
    }
  }

  return (
    <span className="relative inline-flex shrink-0">
      <button
        type="button"
        onClick={abrir}
        aria-label="Elegir otra fecha"
        title="Elegir otra fecha"
        data-pending={pendiente ? "" : undefined}
        className={cx(claseChip(activo), "w-10 px-0! lg:w-9", pendiente && "opacity-60")}
      >
        <IconoJornada width={16} height={16} />
      </button>
      <input
        ref={ref}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        defaultValue={valor}
        onChange={(e) => {
          const v = e.target.value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return;
          startTransition(() => router.push(v === hoy ? "/" : `/?fecha=${v}`));
        }}
        className="pointer-events-none absolute inset-0 size-full opacity-0"
      />
    </span>
  );
}
