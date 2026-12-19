import { EsqueletoTendencias } from "@/components/tendencias/EsqueletoTendencias";

export default function Cargando() {
  return (
    <>
      <header className="mb-4 lg:mb-5">
        <h1 className="text-title text-t1 lg:text-display">Tendencias</h1>
        <p className="mt-1 text-body text-t2">Quién supera la línea con más frecuencia antes de su próximo partido.</p>
      </header>
      <EsqueletoTendencias />
    </>
  );
}
