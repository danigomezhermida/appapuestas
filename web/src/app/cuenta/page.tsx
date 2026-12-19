import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PanelCuenta } from "@/components/cuenta/PanelCuenta";
import { CabeceraPagina } from "@/components/ui/basicos";
import { isDemo } from "@/lib/data";
import { metaPagina } from "@/lib/sitio";

export const metadata: Metadata = metaPagina({
  titulo: "Cuenta",
  descripcion: "Cuenta opcional para sincronizar tus líneas seguidas y tu banca entre dispositivos.",
  ruta: "/cuenta",
  noIndex: true,
});

/** Cuenta opcional (Supabase Auth). Oculta en modo demostración. */
export default function CuentaPage() {
  if (isDemo) notFound();
  return (
    <>
      <CabeceraPagina
        titulo="Cuenta"
        subtitulo="Opcional. Sincroniza tus líneas seguidas y tu banca entre el móvil y el ordenador."
      />
      <PanelCuenta />
    </>
  );
}
