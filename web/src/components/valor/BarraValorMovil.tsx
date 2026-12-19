"use client";

/**
 * Barra fija inferior de la ficha en móvil (DISENO §3.3), sobre la navegación:
 * «p 63 % · Justa 1,59 · Interesa desde 1,67 · [Tu cuota]». Lleva a la calculadora (y enfoca
 * «Tu cuota»). Se oculta mientras la calculadora está a la vista y en PC.
 */
import { useEffect, useState } from "react";
import { cx } from "@/components/ui/basicos";
import { IconoChevronAbajo } from "@/components/ui/Iconos";
import { calcularEV, cuotaJusta, cuotaMinimaValor } from "@/lib/engine/valor";
import { formatCuota, formatCuotaMinima, formatEV, formatPct, parseCuota } from "@/lib/format";
import { useBanca } from "@/lib/storage/hooks";

export function BarraValorMovil({
  p,
  pPush = 0,
  cuota,
  idCalculadora,
  contexto,
}: {
  p: number | null;
  pPush?: number;
  /** Texto de «Tu cuota» (compartido con la calculadora). */
  cuota: string;
  idCalculadora: string;
  /** «Remates · Más de 1,5» (la cifra nunca sin su línea). */
  contexto: string;
}) {
  const { banca } = useBanca();
  const [oculta, setOculta] = useState(true);

  useEffect(() => {
    const el = document.getElementById(idCalculadora);
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOculta(e.isIntersecting), { rootMargin: "0px 0px -80px 0px", threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [idCalculadora]);

  if (p === null) return null;
  const justa = cuotaJusta(p, pPush);
  const desde = cuotaMinimaValor(p, banca, pPush);
  const c = parseCuota(cuota);
  const ev = c !== null ? calcularEV(p, c, pPush) : null;
  const evTono = ev === null ? "text-t1" : ev >= banca.ev_minimo ? "text-pos" : ev > 0 ? "text-warn" : "text-neg";

  function irACalculadora(enfocar: boolean) {
    const el = document.getElementById(idCalculadora);
    if (!el) return;
    el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    if (enfocar) {
      const input = el.querySelector<HTMLInputElement>("[data-tu-cuota] input");
      input?.focus({ preventScroll: true });
    }
  }

  return (
    <div
      className={cx(
        "fixed inset-x-0 bottom-[calc(var(--alto-nav-movil)+env(safe-area-inset-bottom))] z-20 border-t border-line bg-s1 transition-[transform,opacity] duration-180 ease-fv lg:hidden",
        oculta ? "pointer-events-none translate-y-2 opacity-0" : "translate-y-0 opacity-100",
      )}
      aria-hidden={oculta || undefined}
      inert={oculta || undefined}
    >
      <div className="mx-auto flex h-[60px] max-w-[var(--ancho-max)] items-center gap-2 pr-2 pl-4">
        <button
          type="button"
          onClick={() => irACalculadora(false)}
          className="flex min-w-0 flex-1 flex-col justify-center gap-0.5 self-stretch text-left"
          aria-label={`Ir a la calculadora: ${contexto}, p ${formatPct(p, 0)}, cuota justa ${formatCuota(justa)}, interesa desde ${formatCuotaMinima(desde)}`}
        >
          <span className="flex items-center gap-1 truncate text-[11px] leading-[14px] text-t3">
            <IconoChevronAbajo width={12} height={12} className="shrink-0 rotate-180" aria-hidden="true" />
            <span className="truncate">{contexto}</span>
          </span>
          <span className="flex items-baseline gap-3 whitespace-nowrap" data-num>
            <span className="text-small text-t3">
              p <span className="text-data-md text-t1">{formatPct(p, 0)}</span>
            </span>
            <span className="text-small text-t3">
              Justa <span className="text-data-md text-t1">{formatCuota(justa)}</span>
            </span>
            <span className="text-small text-t3">
              Desde <span className="text-data-md text-pos">{formatCuotaMinima(desde)}</span>
            </span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => irACalculadora(true)}
          className="flex h-11 shrink-0 flex-col items-center justify-center rounded-ctl border border-line-2 bg-s3 px-3 leading-tight"
        >
          {c !== null ? (
            <>
              <span className="text-[11px] leading-[13px] text-t3 tabular-nums">@ {formatCuota(c)}</span>
              <span className={cx("text-data-md", evTono)}>{formatEV(ev)}</span>
            </>
          ) : (
            <span className="text-small font-semibold text-t1">Tu cuota</span>
          )}
        </button>
      </div>
    </div>
  );
}
