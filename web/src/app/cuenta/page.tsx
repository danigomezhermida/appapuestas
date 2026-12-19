import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PanelCuenta } from "@/components/cuenta/PanelCuenta";
import { CabeceraPagina } from "@/components/ui";
import { isDemo } from "@/lib/data";
import { metaPagina } from "@/lib/sitio";

// En modo demo la página responde 404: el título debe coincidir con la vista de «no encontrado».
export const metadata: Metadata = isDemo
  ? { title: "No encontrado", robots: { index: false } }
  : metaPagina({
      titulo: "Cuenta",
      descripcion: "Cuenta opcional para sincronizar tus líneas seguidas y tu banca entre dispositivos.",
      ruta: "/cuenta",
      noIndex: true,
    });

/** Cuenta opcional (Supabase Auth). Oculta en modo demostración. */
export default function CuentaPage() {
  if (isDemo) notFound();
  return (
    <div className="mx-auto max-w-5xl">
      <CabeceraPagina
        titulo="Cuenta"
        subtitulo="Opcional. Sincroniza tus líneas seguidas y tu banca entre el móvil y el ordenador."
      />
      <PanelCuenta />
    </div>
  );
}
