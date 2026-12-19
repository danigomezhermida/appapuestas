/** Primitivas visuales compartidas (servidor y cliente). */
import Image from "next/image";
import type { ReactNode } from "react";
import { iniciales } from "@/lib/format";
import { urlImagenPermitida } from "@/lib/imagenes";
import type { TipoOnce } from "@/lib/types";

export function cx(...c: (string | false | null | undefined)[]): string {
  return c.filter(Boolean).join(" ");
}

export function Tarjeta({ children, className, as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" | "li" }) {
  return <Tag className={cx("rounded-xl border border-borde bg-superficie", className)}>{children}</Tag>;
}

type Tono = "neutro" | "acento" | "verde" | "rojo" | "aviso" | "info";

const TONOS: Record<Tono, string> = {
  neutro: "bg-superficie-3 text-texto-2 ring-borde-fuerte",
  acento: "bg-acento-suave text-acento ring-acento/30",
  verde: "bg-verde/10 text-verde ring-verde/30",
  rojo: "bg-rojo/10 text-rojo ring-rojo/30",
  aviso: "bg-aviso/10 text-aviso ring-aviso/30",
  info: "bg-info/10 text-info ring-info/30",
};

export function Insignia({ children, tono = "neutro", className, title }: { children: ReactNode; tono?: Tono; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cx(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium leading-4 ring-1 ring-inset whitespace-nowrap",
        TONOS[tono],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function InsigniaOnce({ tipo }: { tipo: TipoOnce }) {
  if (tipo === "oficial") return <Insignia tono="verde" title="Once oficial confirmado">Oficial</Insignia>;
  if (tipo === "previsto") return <Insignia tono="info" title="Once previsto (puede cambiar)">Previsto</Insignia>;
  return <Insignia title="Once aún no disponible">Sin once</Insignia>;
}

/** Colores del "escudo" generado (no hay escudos reales en demo). */
const PALETA_ESCUDO = ["#0ea5e9", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#14b8a6", "#f97316", "#6366f1", "#ec4899", "#84cc16"];

export function Escudo({ nombre, id, url, size = 28 }: { nombre: string; id: number; url?: string | null; size?: number }) {
  // Vía /_next/image (servidor): el navegador del visitante no contacta con el CDN ajeno.
  const src = urlImagenPermitida(url);
  if (src) {
    return <Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-full object-contain" />;
  }
  const palabras = nombre
    .replace(/^(FC|CD|UD|SD|AD|CF|AC|US|SS|AS|SC|RC|SV|TSV|VfL|FSV|SpVgg|1\. FC|Real|Atlético|Racing|Deportivo|Club|Calcio|Virtus|Sporting|Stade|Olympique)\s+/, "")
    .split(/[\s-]+/)
    .filter(Boolean);
  const ini = (
    palabras.length >= 2 ? palabras.slice(0, 2).map((w) => w[0]).join("") : (palabras[0] ?? nombre).slice(0, 2)
  ).toUpperCase();
  const color = PALETA_ESCUDO[id % PALETA_ESCUDO.length];
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white/95"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(145deg, ${color}, ${color}99)` }}
    >
      {ini}
    </span>
  );
}

export function CabeceraPagina({ titulo, subtitulo, acciones }: { titulo: string; subtitulo?: ReactNode; acciones?: ReactNode }) {
  return (
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-texto sm:text-2xl">{titulo}</h1>
        {subtitulo ? <p className="mt-0.5 text-sm text-texto-2">{subtitulo}</p> : null}
      </div>
      {acciones}
    </header>
  );
}

export function Esqueleto({ className }: { className?: string }) {
  return <div className={cx("animate-pulse rounded-lg bg-superficie-2", className)} />;
}

export function EsqueletoLista({ filas = 6 }: { filas?: number }) {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Cargando">
      {Array.from({ length: filas }, (_, i) => (
        <Esqueleto key={i} className="h-14" />
      ))}
    </div>
  );
}

export function EnConstruccion({ titulo, descripcion }: { titulo: string; descripcion: string }) {
  return (
    <Tarjeta className="p-6 text-center">
      <p className="text-sm font-medium text-texto">{titulo}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-texto-2">{descripcion}</p>
    </Tarjeta>
  );
}

/** Foto del jugador o, si no hay, avatar con sus iniciales. */
export function Avatar({ nombre, url, id, size = 40 }: { nombre: string; url?: string | null; id: number; size?: number }) {
  const src = urlImagenPermitida(url);
  if (src) {
    return <Image src={src} alt="" width={size} height={size} className="shrink-0 rounded-full bg-superficie-3 object-cover" />;
  }
  const ini = iniciales(nombre);
  const tono = PALETA_ESCUDO[id % PALETA_ESCUDO.length];
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-superficie-3 font-semibold text-texto ring-1 ring-inset ring-borde-fuerte"
      style={{ width: size, height: size, fontSize: size * 0.36, boxShadow: `inset 0 -3px 0 ${tono}` }}
    >
      {ini}
    </span>
  );
}

export type EstadoTitularidad = "oficial" | "previsto" | "suplente" | null;

/** Insignia de titularidad del jugador en el próximo partido: Oficial / Previsto / Suplente / —. */
export function InsigniaTitularidad({ estado, className }: { estado: EstadoTitularidad; className?: string }) {
  if (estado === "oficial")
    return (
      <Insignia tono="verde" title="Titular en el once oficial" className={className}>
        Oficial
      </Insignia>
    );
  if (estado === "previsto")
    return (
      <Insignia tono="info" title="Titular en el once previsto (puede cambiar)" className={className}>
        Previsto
      </Insignia>
    );
  if (estado === "suplente")
    return (
      <Insignia tono="aviso" title="Suplente en el once" className={className}>
        Suplente
      </Insignia>
    );
  return (
    <Insignia title="Once aún no disponible" className={className}>
      —
    </Insignia>
  );
}
