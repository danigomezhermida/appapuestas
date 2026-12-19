import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import { BancaFormulario } from "@/components/seguimiento/BancaFormulario";
import { CabeceraPagina } from "@/components/ui/basicos";

export const metadata: Metadata = metaPagina({
  titulo: "Mi Banca y Reglas",
  descripcion: "Configura tu bank, la unidad, el tope diario, los tramos de stake por EV y los filtros anti-sesgo.",
  ruta: "/seguimiento/banca",
  noIndex: true,
});

export default function BancaPage() {
  return (
    <>
      <CabeceraPagina
        titulo="Mi Banca y Reglas"
        subtitulo="Bank, unidad, tope diario, tramos de stake por EV y filtros anti-sesgo. Se guardan en este dispositivo."
      />
      <BancaFormulario />
    </>
  );
}
