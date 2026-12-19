import type { Metadata } from "next";
import { metaPagina } from "@/lib/sitio";
import { Suspense } from "react";
import { SeguimientoCliente } from "@/components/seguimiento/SeguimientoCliente";
import { Boton, CabeceraPagina } from "@/components/ui";
import { IconoBanca } from "@/components/ui/Iconos";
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
        titulo="Seguimiento"
        subtitulo="Tus líneas seguidas. Se resuelven solas al terminar el partido."
        acciones={
          <Boton variante="secundario" tamano="sm" href="/seguimiento/banca" icono={<IconoBanca />}>
            Mi banca
          </Boton>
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
