"use client";

/**
 * Columna derecha de las fichas en PC (4/12): pegajosa. Si es más alta que la ventana,
 * se desplaza con la página hasta enseñar su final y entonces se queda fija (top negativo),
 * así la calculadora nunca tapa al contexto. En móvil es `display: contents` para que sus
 * hijos se ordenen con el resto (`order-*`).
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cx } from "@/components/ui/basicos";

const MARGEN = 32;

export function ColumnaLateral({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(MARGEN);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const calcular = () => {
      const h = el.offsetHeight;
      if (!h) return;
      setTop(Math.min(MARGEN, window.innerHeight - h - 16));
    };
    calcular();
    const ro = new ResizeObserver(calcular);
    ro.observe(el);
    window.addEventListener("resize", calcular);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", calcular);
    };
  }, []);
  return (
    <div ref={ref} className={cx("contents lg:sticky lg:block lg:space-y-4 lg:self-start", className)} style={{ top }}>
      {children}
    </div>
  );
}
