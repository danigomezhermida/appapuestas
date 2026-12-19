"use client";

import { Boton } from "@/components/ui/Boton";
import { IconoRecargar } from "@/components/ui/Iconos";

export function BotonReintentar() {
  return (
    <Boton variante="primario" icono={<IconoRecargar />} onClick={() => window.location.reload()}>
      Reintentar
    </Boton>
  );
}
