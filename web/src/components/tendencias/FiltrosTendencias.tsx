"use client";

/**
 * Barra de filtros de Tendencias. El estado vive en la URL (compartible): cada cambio hace
 * `router.replace` dentro de una transición; el valor se refleja al instante (optimista) y
 * la lista se atenúa mientras llega el nuevo render del servidor (`data-pending`).
 */
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState, useTransition } from "react";
import { Interruptor, Segmentado, Selector, StepperLinea } from "@/components/ui/controles";
import { cx } from "@/components/ui/basicos";
import { ALCANCES, type AlcanceCompeticion } from "@/lib/engine/ventanas";
import {
  cambiarFiltros,
  CONDICIONES_TENDENCIAS,
  filtrosPorDefecto,
  HIT_RATES_MIN,
  LINEA_MAX,
  LINEA_MIN,
  MERCADOS_TENDENCIA_EQUIPO,
  MERCADOS_TENDENCIA_JUGADOR,
  RANGOS_DIAS,
  serializarFiltrosTendencias,
  VENTANAS_TENDENCIAS,
  type CondicionTendencias,
  type FiltrosTendencias as Filtros,
  type RangoDias,
  type VentanaTendencias,
  type VistaTendencias,
} from "@/lib/tendencias";

export interface OpcionPartido {
  id: number;
  liga_id: number;
  etiqueta: string;
}

export function FiltrosTendencias({
  filtros,
  ligas,
  partidos,
}: {
  filtros: Filtros;
  ligas: { id: number; nombre: string }[];
  partidos: OpcionPartido[];
}) {
  const router = useRouter();
  const idPanel = useId();
  const [pendiente, startTransition] = useTransition();
  const [f, setF] = useOptimistic(filtros);
  const [abierto, setAbierto] = useState(false);

  function aplicar(cambios: Partial<Filtros>) {
    const sig = cambiarFiltros(f, cambios);
    startTransition(() => {
      setF(sig);
      const qs = serializarFiltrosTendencias(sig);
      router.replace(qs ? `/tendencias?${qs}` : "/tendencias", { scroll: false });
    });
  }

  const d = filtrosPorDefecto(f.vista);
  const activos = [
    f.liga !== null,
    f.partido !== null,
    f.ventana !== d.ventana,
    f.titulares,
    f.cond !== d.cond,
    Math.round(f.hrMin * 100) !== Math.round(d.hrMin * 100),
    f.alcance !== d.alcance,
  ].filter(Boolean).length;
  const mercados = f.vista === "equipos" ? MERCADOS_TENDENCIA_EQUIPO : MERCADOS_TENDENCIA_JUGADOR;
  const partidosLiga = f.liga === null ? partidos : partidos.filter((p) => p.liga_id === f.liga);

  return (
    <div data-pending={pendiente ? "" : undefined} className="mb-5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmentado<VistaTendencias>
          etiqueta="Vista"
          opciones={[
            { clave: "jugadores", etiqueta: "Jugadores" },
            { clave: "equipos", etiqueta: "Equipos" },
          ]}
          valor={f.vista}
          onCambio={(vista) => aplicar({ vista })}
        />
        <Segmentado<RangoDias>
          etiqueta="Partidos de"
          tamano="sm"
          opciones={RANGOS_DIAS}
          valor={f.dias}
          onCambio={(dias) => aplicar({ dias })}
        />
      </div>

      <Segmentado
        etiqueta="Mercado"
        desplazable
        opciones={mercados}
        valor={f.mercado}
        onCambio={(mercado) => aplicar({ mercado })}
      />

      <div className="flex flex-wrap items-end gap-x-3 gap-y-3 lg:items-start">
        <StepperLinea
          etiqueta={f.mercado === "btts" ? "Línea (fija)" : "Línea (más de)"}
          valor={f.linea}
          min={f.mercado === "btts" ? 0.5 : LINEA_MIN}
          max={f.mercado === "btts" ? 0.5 : LINEA_MAX}
          onCambio={(linea) => aplicar({ linea })}
        />
        <button
          type="button"
          aria-expanded={abierto}
          aria-controls={idPanel}
          onClick={() => setAbierto((x) => !x)}
          className="inline-flex h-10 lg:h-8 items-center gap-1.5 rounded-lg border border-borde bg-superficie px-3 text-sm font-medium text-texto-2 hover:border-borde-fuerte hover:text-texto lg:hidden"
        >
          Filtros
          {activos ? (
            <span className="num rounded-full bg-acento-suave px-1.5 text-xs font-semibold text-acento">{activos}</span>
          ) : null}
          <span aria-hidden="true" className={cx("text-xs transition-transform", abierto && "rotate-180")}>
            ▾
          </span>
        </button>

        <div
          id={idPanel}
          className={cx(
            "w-full grid-cols-2 gap-3 sm:grid-cols-3 lg:flex lg:w-auto lg:flex-1 lg:flex-wrap lg:items-end",
            abierto ? "grid" : "hidden",
          )}
        >
          <Segmentado<VentanaTendencias>
            etiqueta="Ventana"
            ocultarEtiqueta={false}
            tamano="sm"
            opciones={VENTANAS_TENDENCIAS}
            valor={f.ventana}
            onCambio={(ventana) => aplicar({ ventana })}
          />
          <Selector
            etiqueta="Casa / Fuera"
            valor={f.cond}
            onCambio={(v) => aplicar({ cond: v as CondicionTendencias })}
            opciones={CONDICIONES_TENDENCIAS.map((c) => ({ valor: c.clave, etiqueta: c.clave === "partido" ? "Según su partido" : c.etiqueta }))}
            className="lg:w-40"
          />
          <Selector
            etiqueta="Hit rate mín."
            valor={String(Math.round(f.hrMin * 100))}
            onCambio={(v) => aplicar({ hrMin: Number(v) / 100 })}
            opciones={HIT_RATES_MIN.map((h) => ({ valor: String(Math.round(h * 100)), etiqueta: h === 0 ? "Cualquiera" : `≥ ${Math.round(h * 100)} %` }))}
            className="lg:w-32"
          />
          <Selector
            etiqueta="Competición"
            valor={f.alcance}
            onCambio={(v) => aplicar({ alcance: v as AlcanceCompeticion })}
            opciones={ALCANCES.map((a) => ({ valor: a.clave, etiqueta: a.etiqueta }))}
            className="lg:w-40"
          />
          <Selector
            etiqueta="Liga"
            valor={f.liga === null ? "" : String(f.liga)}
            onCambio={(v) => aplicar({ liga: v ? Number(v) : null })}
            opciones={[{ valor: "", etiqueta: "Todas las ligas" }, ...ligas.map((l) => ({ valor: String(l.id), etiqueta: l.nombre }))]}
            className="lg:w-48"
          />
          <Selector
            etiqueta="Partido"
            valor={f.partido === null ? "" : String(f.partido)}
            onCambio={(v) => aplicar({ partido: v ? Number(v) : null })}
            opciones={[
              { valor: "", etiqueta: partidosLiga.length ? `Todos (${partidosLiga.length})` : "Sin partidos" },
              ...partidosLiga.map((p) => ({ valor: String(p.id), etiqueta: p.etiqueta })),
            ]}
            className="col-span-2 sm:col-span-1 lg:w-72"
          />
          {f.vista === "jugadores" ? (
            <div className="col-span-2 flex items-end sm:col-span-1">
              <Interruptor
                etiqueta="Solo titulares"
                descripcion="Cuenta sólo los partidos en los que fue titular"
                activo={f.titulares}
                onCambio={(titulares) => aplicar({ titulares })}
              />
            </div>
          ) : null}
        </div>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {pendiente ? "Actualizando resultados…" : ""}
      </p>
    </div>
  );
}
