import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import Link from "next/link";
import { Suspense } from "react";
import { SeguimientoCliente } from "@/components/seguimiento/SeguimientoCliente";
import { CabeceraPagina } from "@/components/ui/basicos";
import { EsqueletoSeguimiento } from "@/components/ui/esqueletos";

export const metadata: Metadata = metaPagina({
  titulo: "Seguimiento",
  descripcion: "Tus líneas seguidas con resolución automática al terminar el partido, KPIs de yield y exportación CSV. Se guardan en tu dispositivo.",
  ruta: "/seguimiento",
  noIndex: true,
});

export default function SeguimientoPage({ searchParams }: PageProps<"/seguimiento">) {
  return (
    <>
      <CabeceraPagina
        titulo="Mis líneas seguidas"
        subtitulo="Guardadas en este dispositivo. Se resuelven solas cuando el partido tiene estadísticas completas."
        acciones={
          <Link
            href="/seguimiento/banca"
            className="inline-flex h-10 lg:h-9 items-center rounded-lg border border-borde-fuerte px-3 text-sm font-medium text-texto-2 transition-colors hover:border-acento hover:text-acento"
          >
            Configurar banca
          </Link>
        }
      />
      <Suspense fallback={<EsqueletoSeguimiento />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Contenido({ searchParams }: { searchParams: PageProps<"/seguimiento">["searchParams"] }) {
  const sp = await searchParams;
  return <SeguimientoCliente tabInicial={typeof sp.tab === "string" ? sp.tab : null} />;
}
