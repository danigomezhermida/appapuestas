/**
 * Primitivas visuales heredadas (servidor y cliente). Se mantienen sus nombres y props por
 * compatibilidad; por dentro usan el sistema nuevo (Panel, Badge, Skeleton…).
 * Para código nuevo, usa directamente `@/components/ui` (Panel, Stat, Badge, …).
 */
import Image from "next/image";
import type { ReactNode } from "react";
import { iniciales } from "@/lib/format";
import { urlImagenPermitida } from "@/lib/imagenes";
import type { TipoOnce } from "@/lib/types";
import { Badge, type VarianteBadge } from "./Badge";
import { cx } from "./cx";
import { EmptyState, Skeleton } from "./Estados";

export { cx };

/** Superficie de tarjeta: s1 + borde line + r-md (= Panel sin cabecera ni relleno). */
export function Tarjeta({ children, className, as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" | "li" }) {
  return <Tag className={cx("min-w-0 rounded-panel border border-line bg-s1 shadow-xs", className)}>{children}</Tag>;
}

type Tono = "neutro" | "acento" | "verde" | "rojo" | "aviso" | "info";

const TONO_A_VARIANTE: Record<Tono, VarianteBadge> = {
  neutro: "suplente",
  acento: "pos",
  verde: "pos",
  rojo: "neg",
  aviso: "warn",
  info: "info",
};

/** @deprecated Usa <Badge variante=…>. */
export function Insignia({ children, tono = "neutro", className, title }: { children: ReactNode; tono?: Tono; className?: string; title?: string }) {
  return (
    <Badge variante={TONO_A_VARIANTE[tono]} title={title} className={className}>
      {children}
    </Badge>
  );
}

export function InsigniaOnce({ tipo }: { tipo: TipoOnce }) {
  if (tipo === "oficial")
    return (
      <Badge variante="oficial" title="Once oficial confirmado">
        Once oficial
      </Badge>
    );
  if (tipo === "previsto")
    return (
      <Badge variante="previsto" title="Once previsto (puede cambiar)">
        Previsto
      </Badge>
    );
  return (
    <Badge variante="neutral" title="Once aún no disponible">
      Sin once
    </Badge>
  );
}

/**
 * Tintas sobrias para los escudos generados (no hay escudos reales en demo): tonos medios
 * desaturados que funcionan con texto blanco en ambos temas. Sin degradados.
 */
const PALETA_ESCUDO = ["#3f6f9e", "#2f7d62", "#9a6b2a", "#a2473a", "#6b5aa6", "#2d7d80", "#a85d32", "#4d5aa3", "#93496f", "#5f7a2e"];

export function colorEscudo(id: number): string {
  return PALETA_ESCUDO[Math.abs(id) % PALETA_ESCUDO.length];
}

function inicialesEquipo(nombre: string): string {
  const palabras = nombre
    .replace(/^(FC|CD|UD|SD|AD|CF|AC|US|SS|AS|SC|RC|SV|TSV|VfL|FSV|SpVgg|1\. FC|Real|Atlético|Racing|Deportivo|Club|Calcio|Virtus|Sporting|Stade|Olympique)\s+/, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  return (palabras.length >= 2 ? palabras.slice(0, 2).map((w) => w[0]).join("") : (palabras[0] ?? nombre).slice(0, 2)).toUpperCase();
}

export function Escudo({ nombre, id, url, size = 28 }: { nombre: string; id: number; url?: string | null; size?: number }) {
  // Vía /_next/image (servidor): el navegador del visitante no contacta con el CDN ajeno.
  const src = urlImagenPermitida(url);
  if (src) {
    return <Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-contain" />;
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold tracking-[-0.02em] text-white ring-1 ring-black/10 ring-inset"
      style={{ width: size, height: size, fontSize: Math.max(8, Math.round(size * 0.36)), background: colorEscudo(id) }}
    >
      {inicialesEquipo(nombre)}
    </span>
  );
}

/** Cabecera de pantalla: título (`title`, `display` en PC) + subtítulo t2 + acciones. */
export function CabeceraPagina({ titulo, subtitulo, acciones }: { titulo: string; subtitulo?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3 lg:mb-6">
      <div className="min-w-0">
        <h1 className="text-title text-t1 lg:text-display">{titulo}</h1>
        {subtitulo ? <p className="mt-1 text-body text-t2">{subtitulo}</p> : null}
      </div>
      {acciones ? <div className="flex flex-wrap items-center gap-2">{acciones}</div> : null}
    </header>
  );
}

/** @deprecated Usa <Skeleton>. */
export function Esqueleto({ className }: { className?: string }) {
  return <Skeleton className={cx("rounded-panel", className)} />;
}

export function EsqueletoLista({ filas = 6 }: { filas?: number }) {
  return (
    <div className="overflow-hidden rounded-panel border border-line bg-s1" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3 last:border-b-0">
          <Skeleton forma="circulo" className="size-7" />
          <div className="flex-1 space-y-2">
            <Skeleton forma="linea" className="w-1/2" />
            <Skeleton forma="linea" className="h-2.5 w-1/3" />
          </div>
          <Skeleton className="h-5 w-12" />
        </div>
      ))}
    </div>
  );
}

export function EnConstruccion({ titulo, descripcion }: { titulo: string; descripcion: string }) {
  return <EmptyState titulo={titulo} descripcion={descripcion} />;
}

/** Foto del jugador o, si no hay, avatar con sus iniciales (s3 + borde, sin color). */
export function Avatar({ nombre, url, id, size = 40 }: { nombre: string; url?: string | null; id: number; size?: number }) {
  void id;
  const src = urlImagenPermitida(url);
  if (src) {
    return <Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-full bg-s3 object-cover" />;
  }
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-s3 font-semibold tracking-[-0.01em] text-t2 ring-1 ring-line-2 ring-inset"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
    >
      {iniciales(nombre)}
    </span>
  );
}

export type EstadoTitularidad = "oficial" | "previsto" | "suplente" | null;

/** Insignia de titularidad del jugador en el próximo partido: Once oficial / Previsto / Suplente / —. */
export function InsigniaTitularidad({ estado, className }: { estado: EstadoTitularidad; className?: string }) {
  if (estado === "oficial")
    return (
      <Badge variante="oficial" title="Titular en el once oficial" className={className}>
        Once oficial
      </Badge>
    );
  if (estado === "previsto")
    return (
      <Badge variante="previsto" title="Titular en el once previsto (puede cambiar)" className={className}>
        Previsto
      </Badge>
    );
  if (estado === "suplente")
    return (
      <Badge variante="suplente" title="Suplente en el once" className={className}>
        Suplente
      </Badge>
    );
  return (
    <Badge variante="neutral" title="Once aún no disponible" className={className}>
      Sin once
    </Badge>
  );
}
