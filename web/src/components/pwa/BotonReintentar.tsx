"use client";

export function BotonReintentar() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="inline-flex h-10 items-center rounded-lg bg-acento px-4 text-sm font-semibold text-fondo transition-colors hover:bg-acento-fuerte"
    >
      Reintentar
    </button>
  );
}
