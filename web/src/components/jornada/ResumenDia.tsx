/**
 * Panel derecho de la Jornada en PC (DISENO §3.1): «Resumen del día» con partidos por liga,
 * árbitros más tarjeteros del día y accesos a Tendencias del día.
 */
import Link from "next/link";
import { Panel, Stat } from "@/components/ui";
import { IconoFlecha } from "@/components/ui/Iconos";
import type { PartidoDetalle } from "@/lib/data";
import { formatNumero, formatNumeroCompacto } from "@/lib/format";
import type { Liga } from "@/lib/types";
import { GlifoAmarilla } from "./FilaPartido";
import { MarcaLiga } from "./GrupoLiga";
import { nombreCortoPersona } from "./util";

export interface ArbitroDelDia {
  id: number;
  nombre: string;
  amarillas_pp: number;
  partidos: number;
  partido: PartidoDetalle;
}

export interface AccesoTendencias {
  etiqueta: string;
  detalle: string;
  href: string;
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-4">
      <h3 className="mb-2.5 text-label text-t3">{titulo}</h3>
      {children}
    </section>
  );
}

export function ResumenDia({
  fechaTexto,
  partidos,
  porLiga,
  arbitros,
  accesos,
}: {
  fechaTexto: string;
  partidos: readonly PartidoDetalle[];
  porLiga: { liga: Pick<Liga, "id" | "nombre">; n: number }[];
  arbitros: ArbitroDelDia[];
  accesos: AccesoTendencias[] | null;
}) {
  const enJuego = partidos.filter((p) => p.estado === "en_juego").length;
  const finalizados = partidos.filter((p) => p.estado === "finalizado").length;
  const porJugar = partidos.filter((p) => p.estado === "programado").length;
  const maxLiga = Math.max(1, ...porLiga.map((x) => x.n));

  return (
    <Panel as="aside" titulo="Resumen del día" subtitulo={<span className="first-letter:uppercase">{fechaTexto}</span>} aria-label="Resumen del día" cuerpoClassName="space-y-4">
      <div className="grid grid-cols-3 gap-3">
        <Stat etiqueta="Partidos" valor={partidos.length} tamano="lg" />
        {enJuego > 0 ? (
          <Stat etiqueta="En juego" valor={enJuego} tamano="lg" tono="neg" />
        ) : (
          <Stat etiqueta="Por jugar" valor={porJugar} tamano="lg" />
        )}
        <Stat etiqueta="Finalizados" valor={finalizados} tamano="lg" />
      </div>

      <Seccion titulo="Partidos por liga">
        <ul className="space-y-1">
          {porLiga.map(({ liga, n }) => (
            <li key={liga.id}>
              <a
                href={`#liga-${liga.id}`}
                className="group -mx-2 flex h-8 items-center gap-2.5 rounded-ctl px-2 text-small text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1"
              >
                <MarcaLiga nombre={liga.nombre} />
                <span className="min-w-0 flex-1 truncate">{liga.nombre}</span>
                <span aria-hidden="true" className="h-1 w-16 shrink-0 overflow-hidden rounded-full bg-s3">
                  <span className="block h-full rounded-full bg-t3" style={{ width: `${Math.round((n / maxLiga) * 100)}%` }} />
                </span>
                <span data-num className="w-5 shrink-0 text-right font-medium text-t1">
                  {n}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </Seccion>

      {arbitros.length ? (
        <Seccion titulo="Árbitros más tarjeteros">
          <ol className="space-y-1">
            {arbitros.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/arbitro/${a.id}`}
                  className="group -mx-2 flex items-center gap-3 rounded-ctl px-2 py-1.5 transition-colors duration-120 hover:bg-s3"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-small font-medium text-t1">{nombreCortoPersona(a.nombre)}</span>
                    <span className="block truncate text-[12px] leading-4 text-t3">
                      {a.partido.local.nombre} – {a.partido.visitante.nombre}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end">
                    <span className="flex items-center gap-1.5">
                      <GlifoAmarilla />
                      <span data-num className="text-data-md text-t1">
                        {formatNumero(a.amarillas_pp, 1)}
                      </span>
                    </span>
                    <span data-num className="text-[11px] leading-[14px] text-t3">
                      /p · {formatNumeroCompacto(a.partidos, 0)} PJ
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        </Seccion>
      ) : null}

      {accesos?.length ? (
        <Seccion titulo="Tendencias del día">
          <ul className="space-y-1">
            {accesos.map((a) => (
              <li key={a.href}>
                <Link
                  href={a.href}
                  className="group -mx-2 flex h-9 items-center gap-2 rounded-ctl px-2 text-small transition-colors duration-120 hover:bg-s3"
                >
                  <span className="font-medium text-t1">{a.etiqueta}</span>
                  <span className="min-w-0 flex-1 truncate text-t3">{a.detalle}</span>
                  <IconoFlecha width={16} height={16} className="shrink-0 text-t3 transition-colors group-hover:text-t1" />
                </Link>
              </li>
            ))}
          </ul>
        </Seccion>
      ) : null}
    </Panel>
  );
}
