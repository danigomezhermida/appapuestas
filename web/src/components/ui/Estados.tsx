/**
 * Estados (DISENO §1.5 y §4): Skeleton con la forma real del contenido, EmptyState
 * (icono lineal + frase + acción) y ErrorState (qué falló + Reintentar).
 *
 * `onReintentar` sólo puede pasarse desde componentes de cliente; desde el servidor usa `accion`.
 */
import type { CSSProperties, ReactNode } from "react";
import { Boton } from "./Boton";
import { cx } from "./cx";
import { IconoNubeError, IconoRecargar, IconoVacio } from "./Iconos";

export function Skeleton({ className, forma = "bloque", style }: { className?: string; forma?: "bloque" | "linea" | "circulo"; style?: CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      style={style}
      className={cx(
        "animate-esqueleto bg-s3",
        forma === "circulo" ? "rounded-full" : forma === "linea" ? "h-3 rounded-full" : "rounded-ctl",
        className,
      )}
    />
  );
}

/** Varias líneas de texto simuladas (la última más corta). */
export function SkeletonTexto({ lineas = 2, className }: { lineas?: number; className?: string }) {
  return (
    <div aria-hidden="true" className={cx("space-y-2", className)}>
      {Array.from({ length: lineas }, (_, i) => (
        <Skeleton key={i} forma="linea" className={i === lineas - 1 && lineas > 1 ? "w-2/3" : "w-full"} />
      ))}
    </div>
  );
}

interface PropsEstado {
  titulo: ReactNode;
  descripcion?: ReactNode;
  /** Acción que resuelve el estado (Boton / Link). */
  accion?: ReactNode;
  icono?: ReactNode;
  /** Dentro de un panel (sin borde propio) o como tarjeta independiente. */
  enmarcado?: boolean;
  className?: string;
}

function Marco({ enmarcado, className, children, role }: { enmarcado: boolean; className?: string; children: ReactNode; role?: string }) {
  return (
    <div
      role={role}
      className={cx(
        "flex flex-col items-center px-6 py-10 text-center",
        enmarcado && "rounded-panel border border-dashed border-line-2 bg-s1/40",
        className,
      )}
    >
      {children}
    </div>
  );
}

function IconoCirculo({ children }: { children: ReactNode }) {
  return (
    <span aria-hidden="true" className="mb-3 flex size-10 items-center justify-center rounded-full border border-line bg-s2 text-t2 [&>svg]:size-5">
      {children}
    </span>
  );
}

export function EmptyState({ titulo, descripcion, accion, icono, enmarcado = true, className }: PropsEstado) {
  return (
    <Marco enmarcado={enmarcado} className={className}>
      <IconoCirculo>{icono ?? <IconoVacio />}</IconoCirculo>
      <p className="text-heading text-t1">{titulo}</p>
      {descripcion ? <p className="mt-1 max-w-sm text-small text-t2">{descripcion}</p> : null}
      {accion ? <div className="mt-4 flex flex-wrap justify-center gap-2">{accion}</div> : null}
    </Marco>
  );
}

export function ErrorState({
  titulo = "No se pudieron cargar los datos",
  descripcion = "Puede ser un corte momentáneo de la conexión o de la fuente de datos.",
  onReintentar,
  accion,
  codigo,
  icono,
  enmarcado = true,
  className,
}: Partial<PropsEstado> & { onReintentar?: () => void; codigo?: string }) {
  return (
    <Marco enmarcado={enmarcado} className={className} role="alert">
      <IconoCirculo>{icono ?? <IconoNubeError />}</IconoCirculo>
      <p className="text-heading text-t1">{titulo}</p>
      {descripcion ? <p className="mt-1 max-w-sm text-small text-t2">{descripcion}</p> : null}
      {codigo ? <p className="mt-2 font-mono text-[11px] text-t3">Código {codigo}</p> : null}
      {onReintentar || accion ? (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {onReintentar ? (
            <Boton variante="secundario" icono={<IconoRecargar />} onClick={onReintentar}>
              Reintentar
            </Boton>
          ) : null}
          {accion}
        </div>
      ) : null}
    </Marco>
  );
}
