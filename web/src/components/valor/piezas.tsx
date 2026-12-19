"use client";

/**
 * Piezas compartidas de la calculadora y la hoja de guardado: chips de alerta, barra
 * «Casa vs Modelo» y textos de muestra.
 */
import { useState } from "react";
import { cx } from "@/components/ui/basicos";
import { IconoAviso, IconoCerrar, IconoInfo } from "@/components/ui/Iconos";
import type { BancaConfig } from "@/lib/engine/banca";
import type { Muestra } from "@/lib/engine/modelo";
import type { Alerta } from "@/lib/engine/valor";
import { formatNumero, formatPct, formatPuntos } from "@/lib/format";
import { etiquetaTemporada } from "@/lib/temporada";

/** Texto corto del chip de cada alerta (el mensaje completo se despliega al tocarlo). */
export function etiquetaAlerta(a: Alerta, banca: BancaConfig): string {
  switch (a.tipo) {
    case "tramo_bajo":
      return `Tramo ${Math.round(banca.tramo_bajo_min * 100)}–${formatPct(banca.tramo_bajo_max, 0)}`;
    case "probabilidad_extrema":
      return "Probabilidad extrema";
    case "racha_inflada":
      return "Racha inflada";
    case "racha_floja":
      return "Racha floja";
    case "cuota_bajo_minimo":
      return "Cuota < mínima";
    case "ev_bajo_minimo":
      return "EV < mínimo";
    case "discrepancia":
      return `Discrepancia > ${formatNumero(banca.discrepancia_max_pt, 0)} pt`;
    case "tope_mercado":
      return "Tope del mercado";
    case "tope_diario":
      return a.nivel === "bloqueo" ? "Tope diario alcanzado" : "Tope diario";
    default:
      return "Aviso";
  }
}

const CLASE_NIVEL: Record<Alerta["nivel"], string> = {
  bloqueo: "bg-neg-soft text-neg",
  aviso: "bg-warn-soft text-warn",
  info: "bg-info-soft text-info",
};

function IconoNivel({ nivel }: { nivel: Alerta["nivel"] }) {
  const p = { width: 13, height: 13, "aria-hidden": true as const, className: "shrink-0" };
  if (nivel === "bloqueo") return <IconoCerrar {...p} />;
  if (nivel === "aviso") return <IconoAviso {...p} />;
  return <IconoInfo {...p} />;
}

/** Fila de chips de alerta; al tocar uno se muestra su explicación en una línea. */
export function ChipsAlerta({ alertas, banca, className }: { alertas: readonly Alerta[]; banca: BancaConfig; className?: string }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  if (!alertas.length) return null;
  const orden: Record<Alerta["nivel"], number> = { bloqueo: 0, aviso: 1, info: 2 };
  const lista = [...alertas].sort((a, b) => orden[a.nivel] - orden[b.nivel]);
  const detalle = lista.find((a) => a.tipo === abierta);
  return (
    <div className={className}>
      <ul className="flex flex-wrap gap-1.5" aria-label="Alertas">
        {lista.map((a) => (
          <li key={a.tipo}>
            <button
              type="button"
              aria-expanded={abierta === a.tipo}
              title={a.mensaje}
              onClick={() => setAbierta((x) => (x === a.tipo ? null : a.tipo))}
              className={cx(
                "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] leading-4 font-[550] whitespace-nowrap transition-colors duration-120",
                CLASE_NIVEL[a.nivel],
                abierta === a.tipo && "ring-1 ring-current ring-inset",
              )}
            >
              <IconoNivel nivel={a.nivel} />
              {etiquetaAlerta(a, banca)}
              <span className="sr-only">: {a.mensaje}</span>
            </button>
          </li>
        ))}
      </ul>
      {detalle ? (
        <p className="mt-2 text-small text-t2 animate-fundido" aria-live="polite">
          {detalle.mensaje}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Barra de probabilidad implícita de la casa frente a la del modelo (0–100 %).
 * El tramo entre ambas se tiñe: esmeralda si el modelo está por encima (valor), coral si no.
 */
export function BarraCasaModelo({
  casa,
  modelo,
  discrepancia,
  maxPt,
}: {
  casa: number;
  modelo: number;
  /** |casa − modelo| (fracción). */
  discrepancia: number;
  maxPt: number;
}) {
  const a = Math.min(casa, modelo) * 100;
  const b = Math.max(casa, modelo) * 100;
  const favorable = modelo >= casa;
  const excesiva = discrepancia * 100 > maxPt + 1e-9;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-small">
        <span className="text-t2">
          Casa <span className="font-semibold text-t1 tabular-nums">{formatPct(casa)}</span>
        </span>
        <span className="text-t2">
          Modelo <span className="font-semibold text-t1 tabular-nums">{formatPct(modelo)}</span>
        </span>
      </div>
      <div className="relative mt-1.5 h-2 rounded-full bg-s3" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 rounded-l-full bg-s4" style={{ width: `${a}%` }} />
        <div
          className={cx("absolute inset-y-0 transition-[left,width] duration-180", favorable ? "bg-pos-fill" : "bg-neg-fill opacity-85")}
          style={{ left: `${a}%`, width: `${Math.max(0.6, b - a)}%` }}
        />
        <span className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-t2" style={{ left: `calc(${casa * 100}% - 1px)` }} />
        <span className="absolute -top-1 -bottom-1 w-0.5 rounded-full bg-t1" style={{ left: `calc(${modelo * 100}% - 1px)` }} />
      </div>
      <p className="mt-1.5 text-small text-t3">
        <span className={cx("whitespace-nowrap", excesiva ? "text-warn" : "text-t2")}>
          Discrepancia <span className="font-semibold tabular-nums">{formatPuntos(discrepancia)}</span>
          {excesiva ? <IconoAviso width={13} height={13} className="ml-1 inline align-[-2px]" aria-label={`más de ${maxPt} pt`} /> : null}
        </span>{" "}
        · {favorable ? "el modelo lo ve más probable que la casa" : "la casa lo ve más probable que el modelo"}
      </p>
    </div>
  );
}

/** «17 PJ · 1420' · 2026/27». */
export function textoMuestraCorta(m: Muestra): string {
  const partes = [`${m.partidos} PJ`];
  if (m.minutos !== null) partes.push(`${formatNumero(m.minutos, 0)}'`);
  partes.push(etiquetaTemporada(m.temporada));
  return partes.join(" · ");
}
