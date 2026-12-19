import type { SVGProps } from "react";
import type { IconoNav } from "@/lib/navegacion";

type P = SVGProps<SVGSVGElement>;

function Base(props: P) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    />
  );
}

export function IconoJornada(p: P) {
  return (
    <Base {...p}>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
      <path d="M8 14h2M14 14h2M8 17h2" />
    </Base>
  );
}

export function IconoTendencias(p: P) {
  return (
    <Base {...p}>
      <path d="M4 19V9M10 19V5M16 19v-7M22 19H2" />
    </Base>
  );
}

export function IconoBuscar(p: P) {
  return (
    <Base {...p}>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m20 20-4.2-4.2" />
    </Base>
  );
}

export function IconoSeguimiento(p: P) {
  return (
    <Base {...p}>
      <path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />
    </Base>
  );
}

export function IconoBanca(p: P) {
  return (
    <Base {...p}>
      <rect x="3" y="6" width="18" height="13" rx="2.5" />
      <path d="M3 10h18M7 15h3" />
      <path d="M6 6V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
    </Base>
  );
}

export function IconoBalon(p: P) {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 7.5 3.6 2.6-1.4 4.2H9.8l-1.4-4.2z" />
      <path d="M12 3v4.5M15.6 10.1l4.7-1.6M14.2 14.3l2.8 4M9.8 14.3 7 18.3M8.4 10.1 3.7 8.5" />
    </Base>
  );
}

export function IconoCerrar(p: P) {
  return (
    <Base {...p}>
      <path d="M6 6l12 12M18 6 6 18" />
    </Base>
  );
}

export function IconoChevron(p: P) {
  return (
    <Base {...p}>
      <path d="m9 6 6 6-6 6" />
    </Base>
  );
}

export function IconoAviso(p: P) {
  return (
    <Base {...p}>
      <path d="M12 4 2.5 20h19z" />
      <path d="M12 10v4M12 17h.01" />
    </Base>
  );
}

export function IconoSol(p: P) {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="3.75" />
      <path d="M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M5.6 18.4l1.1-1.1M17.3 6.7l1.1-1.1" />
    </Base>
  );
}

export function IconoLuna(p: P) {
  return (
    <Base {...p}>
      <path d="M19.5 14.6A7.5 7.5 0 0 1 9.4 4.5a7.5 7.5 0 1 0 10.1 10.1z" />
    </Base>
  );
}

export function IconoSistema(p: P) {
  return (
    <Base {...p}>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <path d="M8.5 20h7M12 16.5V20" />
    </Base>
  );
}

export function IconoPanelLateral(p: P) {
  return (
    <Base {...p}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M9.5 4.5v15" />
    </Base>
  );
}

export function IconoUsuario(p: P) {
  return (
    <Base {...p}>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 20a7 7 0 0 1 14 0" />
    </Base>
  );
}

export function IconoSilbato(p: P) {
  return (
    <Base {...p}>
      <circle cx="9" cy="14" r="5" />
      <path d="M12.5 10.5 20 7v4l-5.2 1.6" />
      <path d="M9 4v2M5 5.5l1.2 1.5" />
    </Base>
  );
}

export function IconoEscudo(p: P) {
  return (
    <Base {...p}>
      <path d="M12 3.5 5 6v5.5c0 4.2 2.9 7.6 7 9 4.1-1.4 7-4.8 7-9V6z" />
    </Base>
  );
}

export function IconoReloj(p: P) {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </Base>
  );
}

export function IconoRecientes(p: P) {
  return (
    <Base {...p}>
      <path d="M3.5 12a8.5 8.5 0 1 0 2.5-6" />
      <path d="M3.5 4.5V8h3.5" />
      <path d="M12 8v4l2.5 1.5" />
    </Base>
  );
}

export function IconoFlecha(p: P) {
  return (
    <Base {...p}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </Base>
  );
}

export function IconoIntro(p: P) {
  return (
    <Base {...p}>
      <path d="M19 5v7a3 3 0 0 1-3 3H6" />
      <path d="m9.5 11.5-3.5 3.5 3.5 3.5" />
    </Base>
  );
}

export function IconoSinConexion(p: P) {
  return (
    <Base {...p}>
      <path d="M2 8.8a15 15 0 0 1 4.2-2.7M10 5.1A15 15 0 0 1 22 8.8M5 12.6a10 10 0 0 1 3.4-2.2M14.6 10.1A10 10 0 0 1 19 12.6M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M3 3l18 18" />
    </Base>
  );
}

export function IconoRecargar(p: P) {
  return (
    <Base {...p}>
      <path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <path d="M20 4.5V11h-6.5" />
    </Base>
  );
}

export function IconoCheck(p: P) {
  return (
    <Base {...p}>
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </Base>
  );
}

export function IconoMas(p: P) {
  return (
    <Base {...p}>
      <path d="M12 5v14M5 12h14" />
    </Base>
  );
}

export function IconoMenos(p: P) {
  return (
    <Base {...p}>
      <path d="M5 12h14" />
    </Base>
  );
}

export function IconoInfo(p: P) {
  return (
    <Base {...p}>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 11v5M12 8h.01" />
    </Base>
  );
}

export function IconoFiltro(p: P) {
  return (
    <Base {...p}>
      <path d="M4 6h16M7 12h10M10 18h4" />
    </Base>
  );
}

export function IconoChevronAbajo(p: P) {
  return (
    <Base {...p}>
      <path d="m6 9 6 6 6-6" />
    </Base>
  );
}

export function IconoChevronIzquierda(p: P) {
  return (
    <Base {...p}>
      <path d="m15 6-6 6 6 6" />
    </Base>
  );
}

export function IconoVacio(p: P) {
  return (
    <Base {...p}>
      <rect x="3.5" y="5" width="17" height="14" rx="2.5" />
      <path d="M3.5 13h4.5l1.5 2h5l1.5-2h4.5" />
    </Base>
  );
}

export function IconoNubeError(p: P) {
  return (
    <Base {...p}>
      <path d="M7 18.5h10a4 4 0 0 0 .6-8A6 6 0 0 0 6.1 9.6 4.5 4.5 0 0 0 7 18.5z" />
      <path d="M12 10.5v3.5M12 16.5h.01" />
    </Base>
  );
}

export function IconoPuntos(p: P) {
  return (
    <Base {...p}>
      <path d="M6 12h.01M12 12h.01M18 12h.01" strokeWidth={2.5} />
    </Base>
  );
}

const MAPA = {
  jornada: IconoJornada,
  tendencias: IconoTendencias,
  buscar: IconoBuscar,
  seguimiento: IconoSeguimiento,
  banca: IconoBanca,
} satisfies Record<IconoNav, (p: P) => React.JSX.Element>;

export function IconoEditar(p: P) {
  return (
    <Base {...p}>
      <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z" />
      <path d="m14 8 3 3" />
    </Base>
  );
}

export function IconoPapelera(p: P) {
  return (
    <Base {...p}>
      <path d="M4 7h16M10 11v6M14 11v6" />
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7" />
    </Base>
  );
}

export function IconoDescargar(p: P) {
  return (
    <Base {...p}>
      <path d="M12 4v11M7.5 10.5 12 15l4.5-4.5" />
      <path d="M4.5 19.5h15" />
    </Base>
  );
}

export function IconoRestablecer(p: P) {
  return (
    <Base {...p}>
      <path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5" />
      <path d="M4 4v4.5h4.5" />
    </Base>
  );
}

export function IconoNavegacion({ icono, ...p }: P & { icono: IconoNav }) {
  const C = MAPA[icono];
  return <C {...p} />;
}
