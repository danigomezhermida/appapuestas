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
      strokeWidth={1.75}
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

const MAPA = {
  jornada: IconoJornada,
  tendencias: IconoTendencias,
  buscar: IconoBuscar,
  seguimiento: IconoSeguimiento,
  banca: IconoBanca,
} satisfies Record<IconoNav, (p: P) => React.JSX.Element>;

export function IconoNavegacion({ icono, ...p }: P & { icono: IconoNav }) {
  const C = MAPA[icono];
  return <C {...p} />;
}
