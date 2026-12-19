import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import { BancaFormulario } from "@/components/seguimiento/BancaFormulario";
import { Boton, CabeceraPagina } from "@/components/ui";
import { IconoSeguimiento } from "@/components/ui/Iconos";

export const metadata: Metadata = metaPagina({
  titulo: "Mi Banca y Reglas",
  descripcion: "Configura tu bank, la unidad, el tope diario, los tramos de stake por EV y los filtros anti-sesgo.",
  ruta: "/seguimiento/banca",
  noIndex: true,
});

export default function BancaPage() {
  return (
    <div className="mx-auto max-w-5xl">
      <CabeceraPagina
        titulo="Mi Banca y Reglas"
        subtitulo="Se guardan al momento en este dispositivo y las usan todas las calculadoras."
        acciones={
          <Boton variante="fantasma" tamano="sm" href="/seguimiento" icono={<IconoSeguimiento />}>
            Seguimiento
          </Boton>
        }
      />
      <BancaFormulario />
    </div>
  );
}
