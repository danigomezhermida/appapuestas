"use client";

/**
 * «Jugadores del partido»: tabla ordenable de ambos onces (oficial › previsto › último once
 * usado) filtrable por mercado, línea y lado. Columnas: jugador, equipo, posición, estado en
 * el once, hit rate U10, P90 de la temporada, media U10, p del modelo y cuota mínima con valor
 * (según tu banca). Tocar la fila abre la ficha del jugador con el mismo mercado y línea;
 * ★ sigue la línea.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { BotonSeguirLinea } from "@/components/valor/BotonSeguirLinea";
import { cx, Escudo, Insignia } from "@/components/ui/basicos";
import { Interruptor, Segmentado, StepperLinea } from "@/components/ui/controles";
import type { PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import type { EquipoMini } from "@/lib/data/ficha";
import type { PriorPosicionLiga } from "@/lib/engine/modelo";
import { cuotaMinimaValor } from "@/lib/engine/valor";
import {
  abreviaturaEquipo,
  formatCuotaMinima,
  formatLinea,
  formatNumero,
  formatNumeroCompacto,
  formatPct,
  formatRecord,
} from "@/lib/format";
import { ETIQUETAS_MERCADO_JUGADOR, MERCADOS_JUGADOR, valorMercadoJugador, type MercadoJugador } from "@/lib/mercados";
import {
  etiquetaEstadoOnce,
  expandirFila,
  filaTablaJugador,
  type ColumnaOrden,
  type FilaCompacta,
  type FilaTablaJugador,
  type JugadorDelPartido,
  type OrigenOnce,
} from "@/lib/partido";
import { useBanca } from "@/lib/storage/hooks";
import { LINEA_DEFECTO, LINEA_MAX, LINEA_MIN } from "@/lib/tendencias";
import { temporadaAnterior } from "@/lib/temporada";
import type { Lado, StatsJugadorPartido, VEquipoTemporada, VLigaMedias } from "@/lib/types";

export interface PropsTablaJugadores {
  partido: PartidoCalculadora;
  ligaId: number;
  temporada: string;
  local: EquipoMini;
  visitante: EquipoMini;
  jugadores: JugadorDelPartido[];
  origenOnce: Record<number, OrigenOnce>;
  filasJugador: Record<number, FilaCompacta[]>;
  filasAnteriorJugador: Record<number, FilaCompacta[]>;
  filasReales: Record<number, FilaCompacta>;
  prior: PriorPosicionLiga | null;
  ligaTotal: VLigaMedias | null;
  totalLocal: VEquipoTemporada | null;
  totalVisitante: VEquipoTemporada | null;
  /** Corte temporal (partido ya empezado): sólo cuentan partidos anteriores. */
  antesDe: string | null;
  finalizado: boolean;
}

type FiltroEquipo = "ambos" | "local" | "visitante";

const TEXTO_ORIGEN: Record<OrigenOnce, string> = {
  oficial: "Once oficial",
  previsto: "Once previsto",
  ultimo: "Último once usado (aún no hay once publicado)",
  plantilla: "Plantilla (sin once ni partidos previos)",
};

const ORDEN_POS: Record<string, number> = { POR: 0, DEF: 1, MED: 2, DEL: 3 };

function tonoEstado(j: JugadorDelPartido): "verde" | "info" | "aviso" | "neutro" {
  if (j.es_titular === null) return "neutro";
  if (!j.es_titular) return "aviso";
  return j.origen === "oficial" ? "verde" : j.origen === "previsto" ? "info" : "neutro";
}

interface Fila {
  j: JugadorDelPartido;
  equipo: EquipoMini;
  r: FilaTablaJugador;
  cuota: number | null;
  real: number | null;
}

export function TablaJugadoresPartido(props: PropsTablaJugadores) {
  const router = useRouter();
  const { banca } = useBanca();
  const [mercado, setMercado] = useState<MercadoJugador>("remates");
  const [linea, setLinea] = useState<number>(LINEA_DEFECTO.remates);
  const [lado, setLado] = useState<Lado>("mas");
  const [filtroEq, setFiltroEq] = useState<FiltroEquipo>("ambos");
  const [soloTitulares, setSoloTitulares] = useState(false);
  const [statsTitular, setStatsTitular] = useState(false);
  const [orden, setOrden] = useState<{ col: ColumnaOrden; desc: boolean }>({ col: "hit", desc: true });

  const { jugadores, filasJugador, filasAnteriorJugador, filasReales, ligaId, temporada, local, visitante } = props;

  // Filas expandidas una sola vez por jugador.
  const expandidas = useMemo(() => {
    const m = new Map<number, { actual: StatsJugadorPartido[]; anterior: StatsJugadorPartido[]; real: StatsJugadorPartido | null }>();
    const tAnt = temporadaAnterior(temporada);
    for (const j of jugadores) {
      const base = { jugador_id: j.jugador.id, equipo_id: j.equipo_id, liga_id: ligaId, posicion: j.jugador.posicion };
      m.set(j.jugador.id, {
        actual: (filasJugador[j.jugador.id] ?? []).map((c) => expandirFila(c, { ...base, temporada })),
        anterior: (filasAnteriorJugador[j.jugador.id] ?? []).map((c) => expandirFila(c, { ...base, temporada: tAnt })),
        real: filasReales[j.jugador.id] ? expandirFila(filasReales[j.jugador.id], { ...base, temporada }) : null,
      });
    }
    return m;
  }, [jugadores, filasJugador, filasAnteriorJugador, filasReales, ligaId, temporada]);

  const filas: Fila[] = useMemo(() => {
    return jugadores
      .filter((j) => (filtroEq === "ambos" ? true : filtroEq === "local" ? j.es_local : !j.es_local))
      .filter((j) => !soloTitulares || j.es_titular === true)
      .map((j) => {
        const d = expandidas.get(j.jugador.id)!;
        const r = filaTablaJugador({
          jugador: j,
          mercado,
          linea,
          lado,
          temporada,
          filas: d.actual,
          filasAnterior: d.anterior,
          prior: props.prior,
          rivalTemporada: j.es_local ? props.totalVisitante : props.totalLocal,
          ligaTotal: props.ligaTotal,
          antesDe: props.antesDe,
          soloTitular: statsTitular,
        });
        const real = d.real && d.real.minutos > 0 ? valorMercadoJugador(d.real, mercado) : null;
        return {
          j,
          equipo: j.es_local ? local : visitante,
          r,
          cuota: r.p !== null ? cuotaMinimaValor(r.p, banca, r.p_push) : null,
          real,
        };
      });
  }, [
    jugadores,
    expandidas,
    filtroEq,
    soloTitulares,
    statsTitular,
    mercado,
    linea,
    lado,
    temporada,
    props.prior,
    props.totalLocal,
    props.totalVisitante,
    props.ligaTotal,
    props.antesDe,
    local,
    visitante,
    banca,
  ]);

  const ordenadas = useMemo(() => {
    const v = (f: Fila): number | string | null => {
      switch (orden.col) {
        case "jugador":
          return f.j.jugador.nombre;
        case "equipo":
          return f.equipo.nombre;
        case "posicion":
          return f.j.jugador.posicion ? ORDEN_POS[f.j.jugador.posicion] : null;
        case "estado":
          return f.j.es_titular === null ? 2 : f.j.es_titular ? 0 : 1;
        case "hit":
          return f.r.hitU10.tasa === null ? null : f.r.hitU10.tasa + f.r.hitU10.total / 1000;
        case "p90":
          return f.r.p90;
        case "media":
          return f.r.media;
        case "p":
          return f.r.p;
        case "cuota":
          return f.cuota;
      }
    };
    return [...filas].sort((a, b) => {
      const x = v(a);
      const y = v(b);
      // nulos siempre al final
      if (x === null && y === null) return a.j.jugador.nombre.localeCompare(b.j.jugador.nombre, "es");
      if (x === null) return 1;
      if (y === null) return -1;
      const c = typeof x === "string" && typeof y === "string" ? x.localeCompare(y, "es") : (x as number) - (y as number);
      return (orden.desc ? -c : c) || a.j.jugador.nombre.localeCompare(b.j.jugador.nombre, "es");
    });
  }, [filas, orden]);

  const etiqueta = ETIQUETAS_MERCADO_JUGADOR[mercado];
  const lineaTxt = formatLinea(linea, lado);
  const qsFicha = (id: number) => {
    const q = new URLSearchParams({ mercado, linea: String(linea) });
    if (lado !== "mas") q.set("lado", lado);
    return `/jugador/${id}?${q}`;
  };

  function cabecera(col: ColumnaOrden, texto: string, opts: { derecha?: boolean; titulo?: string; className?: string } = {}) {
    const activo = orden.col === col;
    return (
      <th
        scope="col"
        aria-sort={activo ? (orden.desc ? "descending" : "ascending") : "none"}
        className={cx("px-2 py-2 font-medium whitespace-nowrap", opts.derecha ? "text-right" : "text-left", opts.className)}
      >
        <button
          type="button"
          title={opts.titulo}
          onClick={() =>
            setOrden((o) =>
              o.col === col ? { col, desc: !o.desc } : { col, desc: !["jugador", "equipo", "posicion", "estado", "cuota"].includes(col) },
            )
          }
          className={cx("-my-2 inline-flex min-h-10 items-center gap-1 hover:text-texto lg:my-0 lg:min-h-0", activo ? "text-texto" : "text-texto-3")}
        >
          {texto}
          <span aria-hidden="true" className={cx("text-[10px]", activo ? "opacity-100" : "opacity-0")}>
            {orden.desc ? "▼" : "▲"}
          </span>
        </button>
      </th>
    );
  }

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-xl border border-borde bg-superficie p-3 sm:p-4">
        <Segmentado<MercadoJugador>
          etiqueta="Mercado"
          desplazable
          opciones={MERCADOS_JUGADOR.map((m) => ({ clave: m, etiqueta: ETIQUETAS_MERCADO_JUGADOR[m] }))}
          valor={mercado}
          onCambio={(m) => {
            setMercado(m);
            setLinea(LINEA_DEFECTO[m]);
          }}
        />
        <div className="flex flex-wrap items-end gap-3">
          <StepperLinea valor={linea} min={LINEA_MIN} max={LINEA_MAX} onCambio={setLinea} />
          <Segmentado<Lado>
            etiqueta="Lado"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "mas", etiqueta: "Más" },
              { clave: "menos", etiqueta: "Menos" },
            ]}
            valor={lado}
            onCambio={setLado}
          />
          <Segmentado<FiltroEquipo>
            etiqueta="Equipo"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={[
              { clave: "ambos", etiqueta: "Ambos" },
              { clave: "local", etiqueta: abreviaturaEquipo(local) },
              { clave: "visitante", etiqueta: abreviaturaEquipo(visitante) },
            ]}
            valor={filtroEq}
            onCambio={setFiltroEq}
          />
          <Interruptor
            etiqueta="Solo titulares del once"
            descripcion="Muestra solo a los jugadores titulares del once (oficial, previsto o último usado)"
            activo={soloTitulares}
            onCambio={setSoloTitulares}
          />
          <Interruptor
            etiqueta="Solo partidos como titular"
            descripcion="Hit rate, media y P90 sin los partidos que empezaron en el banquillo"
            activo={statsTitular}
            onCambio={setStatsTitular}
          />
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-texto-3">
          <li>
            <span className="font-medium text-texto-2">{local.nombre}:</span> {TEXTO_ORIGEN[props.origenOnce[local.id] ?? "plantilla"]}
          </li>
          <li>
            <span className="font-medium text-texto-2">{visitante.nombre}:</span>{" "}
            {TEXTO_ORIGEN[props.origenOnce[visitante.id] ?? "plantilla"]}
          </li>
        </ul>
      </div>

      <div className="overflow-hidden rounded-xl border border-borde bg-superficie">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <caption className="sr-only">
              Jugadores del partido · {etiqueta} · {lineaTxt}. Hit rate de los últimos 10 partidos de liga de la temporada.
            </caption>
            <thead className="border-b border-borde bg-superficie-2 text-xs">
              <tr>
                {cabecera("jugador", "Jugador", { className: "sticky left-0 z-10 bg-superficie-2 pl-3" })}
                {cabecera("equipo", "Equipo")}
                {cabecera("posicion", "Pos.")}
                {cabecera("estado", "Once")}
                {cabecera("hit", "Hit U10", {
                  derecha: true,
                  titulo: `Partidos ${lado === "mas" ? "por encima" : "por debajo"} de ${formatNumeroCompacto(linea, 1)} en los últimos 10`,
                })}
                {cabecera("p90", "P90", { derecha: true, titulo: "Por 90 minutos, temporada" })}
                {cabecera("media", "Media", { derecha: true, titulo: "Media por partido, últimos 10" })}
                {cabecera("p", "p modelo", { derecha: true, titulo: "Estimación estadística del modelo" })}
                {cabecera("cuota", "Cuota mín.", { derecha: true, titulo: "Cuota mínima con valor según tu banca" })}
                {props.finalizado ? (
                  <th scope="col" className="px-2 py-2 text-right font-medium text-texto-3">
                    Real
                  </th>
                ) : null}
                <th scope="col" className="px-2 py-2 pr-3 text-right font-medium text-texto-3">
                  <span className="sr-only">Seguir</span>★
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borde">
              {ordenadas.map((f) => {
                const { j, r } = f;
                const tasa = r.hitU10.tasa;
                const nombreLinea = `${j.jugador.nombre} · ${etiqueta} · ${lineaTxt}`;
                return (
                  <tr
                    key={j.jugador.id}
                    onClick={() => router.push(qsFicha(j.jugador.id))}
                    className="group cursor-pointer text-texto-2 transition-colors hover:bg-superficie-2"
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-10 max-w-44 bg-superficie py-2 pr-2 pl-3 font-normal group-hover:bg-superficie-2"
                    >
                      <Link
                        href={qsFicha(j.jugador.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="-my-2 flex min-h-10 min-w-0 items-center gap-1.5 font-medium text-texto hover:text-acento lg:my-0 lg:min-h-0"
                      >
                        {j.jugador.dorsal ? (
                          <span className="num w-5 shrink-0 text-right text-xs text-texto-3">{j.jugador.dorsal}</span>
                        ) : null}
                        <span className="truncate">{j.jugador.nombre}</span>
                      </Link>
                    </th>
                    <td className="px-2 py-2">
                      <span className="inline-flex items-center gap-1.5 text-xs" title={f.equipo.nombre}>
                        <Escudo nombre={f.equipo.nombre} id={f.equipo.id} url={f.equipo.escudo_url} size={18} />
                        {abreviaturaEquipo(f.equipo)}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-xs">{j.jugador.posicion ?? "—"}</td>
                    <td className="px-2 py-2">
                      <Insignia tono={tonoEstado(j)}>{etiquetaEstadoOnce(j)}</Insignia>
                    </td>
                    <td className="num px-2 py-2 text-right whitespace-nowrap">
                      <span
                        className={cx(
                          "font-semibold",
                          tasa === null ? "text-texto-3" : tasa >= 0.7 ? "text-verde" : tasa <= 0.3 ? "text-rojo" : "text-texto",
                        )}
                      >
                        {formatPct(tasa, 0)}
                      </span>{" "}
                      <span className="text-xs text-texto-3">{formatRecord(r.hitU10.aciertos, r.hitU10.total)}</span>
                    </td>
                    <td className="num px-2 py-2 text-right">{formatNumero(r.p90, 2)}</td>
                    <td className="num px-2 py-2 text-right">{formatNumero(r.media, 1)}</td>
                    <td className="num px-2 py-2 text-right font-semibold text-texto">
                      {formatPct(r.p, 1)}
                      {r.anterior ? (
                        <abbr
                          className="ml-0.5 text-aviso no-underline"
                          title={`Prior con la temporada anterior (${r.anterior.partidos} partidos): muestra corta esta temporada`}
                        >
                          *<span className="sr-only"> (prior con la temporada anterior: {r.anterior.partidos} partidos)</span>
                        </abbr>
                      ) : null}
                    </td>
                    <td className="num px-2 py-2 text-right text-acento">{formatCuotaMinima(f.cuota)}</td>
                    {props.finalizado ? (
                      <td className="num px-2 py-2 text-right">
                        {f.real === null ? (
                          <span className="text-texto-3">—</span>
                        ) : (
                          <span
                            className={cx("font-semibold", (lado === "mas" ? f.real > linea : f.real < linea) ? "text-verde" : "text-rojo")}
                          >
                            {formatNumeroCompacto(f.real, 1)}
                          </span>
                        )}
                      </td>
                    ) : null}
                    <td className="py-1.5 pr-3 pl-2 text-right">
                      <BotonSeguirLinea
                        compacto
                        descripcion={nombreLinea}
                        linea={{
                          modo: props.partido.empezado ? "radar" : "partido",
                          partido_id: props.partido.empezado ? null : props.partido.id,
                          tipo_objetivo: "jugador",
                          jugador_id: j.jugador.id,
                          mercado,
                          linea,
                          lado,
                          p_modelo: r.p,
                          contexto: {
                            p_push: r.p_push > 0 ? r.p_push : null,
                            titulo: nombreLinea,
                            subtitulo: props.partido.empezado ? "Radar fijo" : props.partido.titulo,
                            fecha_utc: props.partido.empezado ? null : props.partido.fecha_utc,
                            liga_id: props.partido.liga_id,
                          },
                        }}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {ordenadas.length === 0 ? <p className="p-6 text-center text-sm text-texto-3">No hay jugadores con estos filtros.</p> : null}
      </div>
      <p className="text-[11px] leading-relaxed text-texto-3">
        Hit U10 y media: últimos 10 partidos de liga de la temporada{props.antesDe ? " anteriores a este partido" : ""}
        {statsTitular ? " en los que fue titular (los partidos como suplente no cuentan)" : ""}. P90 por 90 minutos de la temporada
        {statsTitular ? " como titular" : ""}. «p modelo» es una estimación estadística (no una garantía) que ajusta minutos esperados según el once,
        local/visitante y rival. <span className="text-aviso">*</span> = menos de 270 min esta temporada: el prior del modelo incluye la
        temporada anterior (solo liga). Cuota mín. = max(tu cuota mínima; (1 + EV mínimo)/p).
        {props.partido.empezado ? " El partido ya empezó: ★ guarda la línea en tu radar fijo." : ""}
      </p>
    </div>
  );
}
