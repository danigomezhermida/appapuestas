/**
 * Panel y Stat (DISENO §1.5). Componentes de servidor o cliente (sin estado).
 *
 *   <Panel titulo="Calculadora" accion={<Boton …/>}>…</Panel>
 *   <Stat etiqueta="Hit rate" valor="90 %" sub="9/10 · U10" tamano="hero" tono="pos" />
 */
import type { ReactNode } from "react";
import { cx } from "./cx";

export type TonoDato = "pos" | "warn" | "neg" | "info" | "neutro";

export const COLOR_TONO: Record<TonoDato, string> = {
  pos: "text-pos",
  warn: "text-warn",
  neg: "text-neg",
  info: "text-info",
  neutro: "text-t1",
};

export interface PropsPanel {
  children?: ReactNode;
  /** Título del panel (rol `heading`). */
  titulo?: ReactNode;
  /** Texto secundario bajo el título (t3, `small`). */
  subtitulo?: ReactNode;
  /** Acción a la derecha de la cabecera (botón, enlace, Segmented…). */
  accion?: ReactNode;
  /** Relleno interior 16 móvil / 20 PC (por defecto). `false` para tablas a sangre. */
  relleno?: boolean;
  as?: "section" | "div" | "article" | "aside" | "li";
  className?: string;
  /** Clases del cuerpo (debajo de la cabecera). */
  cuerpoClassName?: string;
  id?: string;
  /** Nivel del encabezado del título (h2 por defecto). */
  nivel?: 2 | 3;
  "aria-label"?: string;
  "aria-labelledby"?: string;
}

/** Superficie s1 + borde line + r-md; cabecera opcional (heading + acción a la derecha). */
export function Panel({
  children,
  titulo,
  subtitulo,
  accion,
  relleno = true,
  as: Tag = "section",
  className,
  cuerpoClassName,
  id,
  nivel = 2,
  ...aria
}: PropsPanel) {
  const H = nivel === 3 ? "h3" : "h2";
  const conCabecera = titulo !== undefined || accion !== undefined;
  return (
    <Tag id={id} className={cx("min-w-0 rounded-panel border border-line bg-s1 shadow-xs", className)} {...aria}>
      {conCabecera ? (
        <header className={cx("flex justify-between gap-3 px-4 pt-4 lg:px-5 lg:pt-5", subtitulo ? "items-start" : "items-center")}>
          <div className="min-w-0">
            {titulo !== undefined ? <H className="text-heading text-t1">{titulo}</H> : null}
            {subtitulo ? <p className="mt-0.5 text-small text-t3">{subtitulo}</p> : null}
          </div>
          {accion ? <div className="flex shrink-0 items-center gap-2">{accion}</div> : null}
        </header>
      ) : null}
      <div className={cx(relleno && (conCabecera ? "px-4 pt-3 pb-4 lg:px-5 lg:pb-5" : "p-4 lg:p-5"), cuerpoClassName)}>{children}</div>
    </Tag>
  );
}

const TAMANO_STAT = {
  hero: "text-data-hero",
  lg: "text-data-lg",
  md: "text-data-md",
  sm: "text-data-sm",
} as const;

export interface PropsStat {
  /** Etiqueta del dato (rol `label`, MAYÚSCULAS). */
  etiqueta: ReactNode;
  valor: ReactNode;
  /** Contexto/muestra bajo el valor (t3). */
  sub?: ReactNode;
  tamano?: keyof typeof TAMANO_STAT;
  /** Color semántico, sólo sobre el valor. */
  tono?: TonoDato;
  /** Etiqueta debajo del valor (tiras de tarjeta: «90 % / HIT RATE»). */
  etiquetaDebajo?: boolean;
  alinear?: "inicio" | "fin" | "centro";
  className?: string;
  title?: string;
}

/** Dato con etiqueta: `label` + valor `data-*` (tabular) + subtexto t3. */
export function Stat({ etiqueta, valor, sub, tamano = "lg", tono = "neutro", etiquetaDebajo = false, alinear = "inicio", className, title }: PropsStat) {
  const et = <div className="truncate text-label text-t3">{etiqueta}</div>;
  return (
    <div
      title={title}
      data-num
      className={cx(
        "flex min-w-0 flex-col",
        etiquetaDebajo ? "gap-1" : "gap-1",
        alinear === "fin" && "items-end text-right",
        alinear === "centro" && "items-center text-center",
        className,
      )}
    >
      {etiquetaDebajo ? null : et}
      <div className={cx("whitespace-nowrap transition-colors duration-180", TAMANO_STAT[tamano], COLOR_TONO[tono])}>{valor}</div>
      {etiquetaDebajo ? et : null}
      {sub ? <div className="text-small text-t3">{sub}</div> : null}
    </div>
  );
}
