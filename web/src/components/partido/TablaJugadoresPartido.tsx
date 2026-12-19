"use client";

/**
 * «Jugadores del partido» (DISENO §3.4): selector de mercado + línea y tabla ordenable con
 * cabecera pegajosa de ambos onces (oficial › previsto › último once usado). Columnas:
 * Jugador · Once · Hit U10 · P90 · Prom. · p · Desde · ★. En móvil: Jugador · Hit · p · ★ y el
 * resto en una fila expandible. En PC, tocar la fila abre la ficha del jugador con el mismo
 * mercado y línea; ★ sigue la línea.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useMemo, useState } from "react";
import { BotonSeguirLinea } from "@/components/valor/BotonSeguirLinea";
import { Badge, CarrilChips, Escudo, Segmented, Stepper, Switch, cx, type VarianteBadge } from "@/components/ui";
import { IconoChevron, IconoChevronAbajo } from "@/components/ui/Iconos";
import type { PartidoCalculadora } from "@/components/valor/CalculadoraValor";
import type { EquipoMini } from "@/lib/data/ficha";
import type { PriorPosicionLiga } from "@/lib/engine/modelo";
import { cuotaMinimaValor } from "@/lib/engine/valor";
import { abreviaturaEquipo, formatCuotaMinima, formatLinea, formatNumero, formatNumeroCompacto, formatPct, formatRecord } from "@/lib/format";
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
  ultimo: "Último once usado",
  plantilla: "Plantilla",
};

const ORDEN_POS: Record<string, number> = { POR: 0, DEF: 1, MED: 2, DEL: 3 };

/** Badge del once (DISENO §3.2): Once oficial · Previsto · Duda · Suplente. */
function badgeOnce(j: JugadorDelPartido): { texto: string; variante: VarianteBadge } {
  if (j.es_titular === null) return { texto: "Plantilla", variante: "neutral" };
  if (j.origen === "oficial") return j.es_titular ? { texto: "Once oficial", variante: "oficial" } : { texto: "Suplente", variante: "suplente" };
  if (j.origen === "previsto") return j.es_titular ? { texto: "Previsto", variante: "previsto" } : { texto: "Duda", variante: "duda" };
  return j.es_titular ? { texto: "Últ. once", variante: "neutral" } : { texto: "Suplente últ.", variante: "suplente" };
}

interface Fila {
  j: JugadorDelPartido;
  equipo: EquipoMini;
  r: FilaTablaJugador;
  cuota: number | null;
  real: number | null;
}

/** Cabecera pegajosa: bajo la cabecera móvil (52 px) + pestañas (45 px); en PC, bajo las pestañas. */
const TH_PEGAJOSA = "sticky top-[calc(var(--alto-cabecera)+var(--alto-tabs))] z-[5] bg-s2 lg:top-(--alto-tabs)";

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
  const [abiertas, setAbiertas] = useState<Set<number>>(() => new Set());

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
  const alternar = (id: number) =>
    setAbiertas((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const columnas = 5 + (props.finalizado ? 1 : 0) + 4;

  function cabecera(col: ColumnaOrden, texto: string, opts: { derecha?: boolean; titulo?: string; className?: string } = {}) {
    const activo = orden.col === col;
    return (
      <th
        scope="col"
        aria-sort={activo ? (orden.desc ? "descending" : "ascending") : "none"}
        className={cx(TH_PEGAJOSA, "px-2 py-0 font-[550] whitespace-nowrap", opts.derecha ? "text-right" : "text-left", opts.className)}
      >
        <button
          type="button"
          title={opts.titulo}
          onClick={() =>
            setOrden((o) =>
              o.col === col ? { col, desc: !o.desc } : { col, desc: !["jugador", "equipo", "posicion", "estado", "cuota"].includes(col) },
            )
          }
          className={cx(
            "tactil inline-flex h-10 min-w-6 items-center gap-1 text-label transition-colors duration-120 hover:text-t1",
            opts.derecha && "flex-row-reverse",
            activo ? "text-t1" : "text-t3",
          )}
        >
          {texto}
          <IconoChevronAbajo
            width={12}
            height={12}
            strokeWidth={2}
            aria-hidden="true"
            className={cx("transition-transform duration-120", activo ? "opacity-100" : "opacity-0", activo && !orden.desc && "rotate-180")}
          />
        </button>
      </th>
    );
  }

  return (
    <section aria-label="Jugadores del partido" className="rounded-panel border border-line bg-s1 shadow-xs">
      <div className="space-y-3 border-b border-line p-4 lg:p-5">
        <CarrilChips<MercadoJugador>
          etiqueta="Mercado"
          tamano="sm"
          siempreCarril
          opciones={MERCADOS_JUGADOR.map((m) => ({ clave: m, etiqueta: ETIQUETAS_MERCADO_JUGADOR[m] }))}
          valor={mercado}
          onCambio={(m) => {
            setMercado(m);
            setLinea(LINEA_DEFECTO[m]);
          }}
        />
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
          <Stepper valor={linea} min={LINEA_MIN} max={LINEA_MAX} onCambio={setLinea} etiqueta="Línea" textoValor={`${etiqueta}: ${lineaTxt}`} />
          <Segmented<Lado>
            etiqueta="Lado"
            tamano="sm"
            opciones={[
              { clave: "mas", etiqueta: "Más" },
              { clave: "menos", etiqueta: "Menos" },
            ]}
            valor={lado}
            onCambio={setLado}
          />
          <Segmented<FiltroEquipo>
            etiqueta="Equipo"
            tamano="sm"
            opciones={[
              { clave: "ambos", etiqueta: "Ambos" },
              { clave: "local", etiqueta: abreviaturaEquipo(local), title: local.nombre },
              { clave: "visitante", etiqueta: abreviaturaEquipo(visitante), title: visitante.nombre },
            ]}
            valor={filtroEq}
            onCambio={setFiltroEq}
          />
          <div className="flex basis-full flex-wrap gap-2 sm:basis-auto">
            <Switch
              variante="chip"
              etiqueta="Solo titulares"
              descripcion="Muestra solo a los titulares del once (oficial, previsto o último usado)"
              activo={soloTitulares}
              onCambio={setSoloTitulares}
            />
            <Switch
              variante="chip"
              etiqueta="Solo partidos como titular"
              descripcion="Hit rate, media y P90 sin los partidos que empezó en el banquillo"
              activo={statsTitular}
              onCambio={setStatsTitular}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-small text-t2" data-num aria-live="polite">
            <span className="font-medium text-t1">{ordenadas.length} jugadores</span> · {etiqueta} {lineaTxt.toLowerCase()} · U10
            {statsTitular ? " · titular" : ""}
          </p>
          <p className="text-small text-t3">
            {abreviaturaEquipo(local)}: {TEXTO_ORIGEN[props.origenOnce[local.id] ?? "plantilla"]} · {abreviaturaEquipo(visitante)}:{" "}
            {TEXTO_ORIGEN[props.origenOnce[visitante.id] ?? "plantilla"]}
          </p>
        </div>
      </div>

      {ordenadas.length === 0 ? (
        <p className="px-4 py-10 text-center text-body text-t2">No hay jugadores con estos filtros. Quita «Solo titulares» o elige ambos equipos.</p>
      ) : (
        <table className="w-full text-body">
          <caption className="sr-only">
            Jugadores del partido · {etiqueta} · {lineaTxt}. Hit rate de los últimos 10 partidos de liga de la temporada.
          </caption>
          <thead>
            <tr>
              {cabecera("jugador", "Jugador", { className: "pl-3 sm:pl-4 lg:pl-5" })}
              {cabecera("estado", "Once", { className: "hidden lg:table-cell" })}
              {cabecera("hit", "Hit U10", {
                derecha: true,
                titulo: `Partidos ${lado === "mas" ? "por encima" : "por debajo"} de ${formatNumeroCompacto(linea, 1)} en los últimos 10`,
              })}
              {cabecera("p90", "P90", { derecha: true, titulo: "Por 90 minutos, temporada", className: "hidden md:table-cell" })}
              {cabecera("media", "Prom.", { derecha: true, titulo: "Media por partido, últimos 10", className: "hidden md:table-cell" })}
              {cabecera("p", "p", { derecha: true, titulo: "Probabilidad estimada por el modelo" })}
              {cabecera("cuota", "Desde", { derecha: true, titulo: "Cuota mínima con valor según tu banca", className: "hidden lg:table-cell" })}
              {props.finalizado ? (
                <th scope="col" className={cx(TH_PEGAJOSA, "hidden px-2 text-right text-label text-t3 lg:table-cell")}>
                  Real
                </th>
              ) : null}
              <th scope="col" className={cx(TH_PEGAJOSA, "w-11 px-0 text-center text-label text-t3 sm:w-12 sm:px-1 lg:w-11 lg:pr-5")}>
                <span className="sr-only">Seguir línea</span>
                <span aria-hidden="true" className="hidden sm:inline">Seguir</span>
              </th>
              <th scope="col" className={cx(TH_PEGAJOSA, "w-9 pr-1 sm:w-10 sm:pr-2 lg:hidden")}>
                <span className="sr-only">Detalle</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((f) => {
              const { j, r } = f;
              const tasa = r.hitU10.tasa;
              const nombreLinea = `${j.jugador.nombre} · ${etiqueta} · ${lineaTxt}`;
              const once = badgeOnce(j);
              const abierta = abiertas.has(j.jugador.id);
              const idDetalle = `detalle-jug-${j.jugador.id}`;
              const supera = f.real !== null && (lado === "mas" ? f.real > linea : f.real < linea);
              return (
                <Fragment key={j.jugador.id}>
                  <tr
                    onClick={() => {
                      if (window.matchMedia("(min-width: 1024px)").matches) router.push(qsFicha(j.jugador.id));
                      else alternar(j.jugador.id);
                    }}
                    className={cx(
                      "group cursor-pointer border-t border-line text-t2 transition-colors duration-120 hover:bg-s2",
                      abierta && "bg-s2",
                    )}
                  >
                    <th scope="row" className="w-full max-w-0 py-2 pr-1.5 pl-3 text-left font-normal sm:pr-2 sm:pl-4 lg:pl-5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="hidden w-5 shrink-0 text-right text-small text-t3 sm:block" data-num>
                          {j.jugador.dorsal ?? ""}
                        </span>
                        <div className="min-w-0">
                          <Link
                            href={qsFicha(j.jugador.id)}
                            onClick={(e) => e.stopPropagation()}
                            className="block truncate font-medium text-t1 hover:underline hover:decoration-line-2 hover:underline-offset-4"
                          >
                            {j.jugador.nombre}
                          </Link>
                          <span className="mt-0.5 flex items-center gap-1.5 text-small whitespace-nowrap text-t3">
                            <Escudo nombre={f.equipo.nombre} id={f.equipo.id} url={f.equipo.escudo_url} size={14} />
                            {abreviaturaEquipo(f.equipo)}
                            {j.jugador.posicion ? <span>· {j.jugador.posicion}</span> : null}
                          </span>
                        </div>
                      </div>
                    </th>
                    <td className="hidden px-2 py-2 lg:table-cell">
                      <Badge variante={once.variante} title={etiquetaEstadoOnce(j)}>
                        {once.texto}
                      </Badge>
                    </td>
                    <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-2" data-num>
                      <span
                        className={cx(
                          "block text-data-md sm:inline",
                          tasa === null ? "text-t3" : tasa >= 0.7 ? "text-pos" : "text-t1",
                        )}
                      >
                        {formatPct(tasa, 0)}
                      </span>{" "}
                      <span className="block text-small text-t3 sm:inline">{formatRecord(r.hitU10.aciertos, r.hitU10.total)}</span>
                    </td>
                    <td className="hidden px-2 py-2 text-right md:table-cell" data-num>
                      {formatNumero(r.p90, 2)}
                    </td>
                    <td className="hidden px-2 py-2 text-right md:table-cell" data-num>
                      {formatNumero(r.media, 1)}
                    </td>
                    <td className="px-1.5 py-2 text-right whitespace-nowrap sm:px-2" data-num>
                      <span className="text-data-md text-t1">{formatPct(r.p, r.p !== null && r.p >= 0.995 ? 0 : 1)}</span>
                      {r.anterior ? (
                        <abbr
                          className="ml-0.5 text-warn no-underline"
                          title={`Prior con la temporada anterior (${r.anterior.partidos} partidos): muestra corta esta temporada`}
                        >
                          *<span className="sr-only"> (prior con la temporada anterior: {r.anterior.partidos} partidos)</span>
                        </abbr>
                      ) : null}
                    </td>
                    <td className={cx("hidden px-2 py-2 text-right lg:table-cell", f.cuota !== null && f.cuota <= 3 ? "text-t1" : "text-t3")} data-num>
                      {formatCuotaMinima(f.cuota)}
                    </td>
                    {props.finalizado ? (
                      <td className="hidden px-2 py-2 text-right lg:table-cell" data-num>
                        {f.real === null ? (
                          <span className="text-t3">—</span>
                        ) : (
                          <ValorReal valor={f.real} supera={supera} />
                        )}
                      </td>
                    ) : null}
                    <td className="px-0 py-1 text-center sm:px-1 lg:pr-5" onClick={(e) => e.stopPropagation()}>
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
                    <td className="py-1 pr-1 sm:pr-2 lg:hidden">
                      <button
                        type="button"
                        aria-expanded={abierta}
                        aria-controls={idDetalle}
                        aria-label={`${abierta ? "Ocultar" : "Ver"} detalle de ${j.jugador.nombre}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          alternar(j.jugador.id);
                        }}
                        className="flex h-11 w-8 items-center justify-center rounded-ctl text-t3 hover:bg-s3 hover:text-t1 sm:w-11"
                      >
                        <IconoChevronAbajo width={16} height={16} className={cx("transition-transform duration-180", abierta && "rotate-180")} />
                      </button>
                    </td>
                  </tr>
                  {abierta ? (
                    <tr id={idDetalle} className="bg-s2 lg:hidden">
                      <td colSpan={columnas} className="px-4 pt-1 pb-3">
                        <dl className="grid grid-cols-3 gap-x-3 gap-y-3 sm:grid-cols-5" data-num>
                          <div className="col-span-3 flex items-center gap-2 sm:col-span-5">
                            <dt className="sr-only">Once</dt>
                            <dd>
                              <Badge variante={once.variante}>{once.texto}</Badge>
                            </dd>
                            <dd className="text-small text-t3">{etiquetaEstadoOnce(j)}</dd>
                          </div>
                          <DatoDetalle etiqueta="P90" valor={formatNumero(r.p90, 2)} className="md:hidden" />
                          <DatoDetalle etiqueta="Prom. U10" valor={formatNumero(r.media, 1)} className="md:hidden" />
                          <DatoDetalle etiqueta="Desde" valor={formatCuotaMinima(f.cuota)} />
                          {props.finalizado ? (
                            <div className="min-w-0">
                              <dt className="text-label text-t3">Real</dt>
                              <dd className="mt-0.5">{f.real === null ? <span className="text-t3">—</span> : <ValorReal valor={f.real} supera={supera} />}</dd>
                            </div>
                          ) : null}
                        </dl>
                        <Link
                          href={qsFicha(j.jugador.id)}
                          className="mt-3 inline-flex min-h-11 items-center gap-1 text-small font-medium text-t1"
                        >
                          Ver ficha con {etiqueta.toLowerCase()} {lineaTxt.toLowerCase()}
                          <IconoChevron width={14} height={14} className="text-t3" />
                        </Link>
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="border-t border-line px-4 py-3 text-small text-t3 lg:px-5">
        Hit U10 y Prom.: últimos 10 partidos de liga{props.antesDe ? " anteriores a este" : ""}
        {statsTitular ? " como titular" : ""}. P90 de la temporada. «p» es una estimación del modelo (no una garantía) que ajusta
        minutos esperados según el once, local/visitante y rival. <span className="text-warn">*</span> = menos de 270 min esta temporada:
        el prior incluye la temporada anterior. Desde = max(tu cuota mínima; (1 + EV mínimo)/p).
        {props.partido.empezado ? " El partido ya empezó: ★ guarda la línea en tu radar fijo." : ""}
      </p>
    </section>
  );
}

function DatoDetalle({ etiqueta, valor, tono, className }: { etiqueta: string; valor: string; tono?: string; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <dt className="text-label text-t3">{etiqueta}</dt>
      <dd className={cx("mt-0.5 text-data-md", tono ?? "text-t1")}>{valor}</dd>
    </div>
  );
}

function ValorReal({ valor, supera }: { valor: number; supera: boolean }) {
  return (
    <span
      className={cx(
        "inline-flex h-6 min-w-8 items-center justify-center gap-1 rounded-[4px] px-1.5 text-data-md",
        supera ? "bg-pos-soft text-pos" : "text-t2",
      )}
    >
      <span className="sr-only">{supera ? "Supera la línea:" : "No supera la línea:"}</span>
      {formatNumeroCompacto(valor, 1)}
    </span>
  );
}
