/** Bloque «Racha vs Realidad»: U5 vs U10 vs Temporada (hit rate + P90) con aviso de divergencia. */
import { IconoAviso } from "@/components/ui/Iconos";
import { cx, Tarjeta } from "@/components/ui/basicos";
import type { RachaFicha } from "@/lib/ficha";
import { formatNumero, formatPct, formatRecord } from "@/lib/format";

export function RachaRealidad({ racha, subtitulo }: { racha: RachaFicha; subtitulo: string }) {
  const temporada = racha.tramos[2];
  return (
    <Tarjeta className="p-4">
      <header className="mb-3">
        <h2 className="text-sm font-semibold text-texto">Racha vs Realidad</h2>
        <p className="text-xs text-texto-3">{subtitulo}</p>
      </header>
      <dl className="grid grid-cols-3 gap-2">
        {racha.tramos.map((t) => {
          const diff = t.hit.tasa !== null && temporada.hit.tasa !== null && t !== temporada ? t.hit.tasa - temporada.hit.tasa : null;
          return (
            <div key={t.etiqueta} className={cx("rounded-lg border p-2.5", t === temporada ? "border-acento/30 bg-acento-suave/40" : "border-borde")}>
              <dt className="text-xs font-medium text-texto-2">{t.etiqueta}</dt>
              <dd className="mt-1">
                <span className="num block text-xl font-semibold tracking-tight text-texto">{formatPct(t.hit.tasa, 0)}</span>
                <span className="num block text-[11px] text-texto-3">
                  {formatRecord(t.hit.aciertos, t.hit.total)}
                  {diff !== null && Math.abs(diff) >= 0.005 ? (
                    <span className={cx("ml-1", Math.abs(diff) >= 0.25 ? "text-aviso" : "text-texto-3")}>
                      ({diff > 0 ? "+" : "−"}
                      {Math.round(Math.abs(diff) * 100)} pt)
                    </span>
                  ) : null}
                </span>
                <span className="num mt-1 block text-xs text-texto-2">
                  P90 <strong className="font-semibold text-texto">{formatNumero(t.p90, 2)}</strong>
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      {racha.divergencias.length ? (
        <ul className="mt-3 space-y-1.5">
          {racha.divergencias.map((d) => (
            <li
              key={d.mensaje}
              className={cx(
                "flex gap-2 rounded-lg border px-2.5 py-1.5 text-xs leading-snug",
                d.nivel === "aviso" ? "border-aviso/30 bg-aviso/10 text-aviso" : "border-info/30 bg-info/10 text-info",
              )}
            >
              <IconoAviso width={14} height={14} className="mt-px shrink-0" />
              <span>
                <strong className="font-semibold">{d.nivel === "aviso" ? "Divergencia: " : "Nota: "}</strong>
                <span className="text-texto-2">{d.mensaje}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-texto-3">Sin divergencias relevantes: la racha reciente está en línea con su temporada.</p>
      )}
    </Tarjeta>
  );
}
