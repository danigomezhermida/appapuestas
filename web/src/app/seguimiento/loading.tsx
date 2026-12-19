import { CabeceraPagina } from "@/components/ui";
import { EsqueletoSeguimiento } from "@/components/ui/esqueletos";

/** Misma cabecera que la página: al llegar los datos no se mueve nada (CLS). */
export default function Cargando() {
  return (
    <>
      <CabeceraPagina titulo="Seguimiento" subtitulo="Tus líneas seguidas. Se resuelven solas al terminar el partido." />
      <EsqueletoSeguimiento />
    </>
  );
}
