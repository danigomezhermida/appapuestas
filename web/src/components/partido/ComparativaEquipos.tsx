"use client";

/**
 * Panel «Cara a cara» de la ficha de partido (DISENO §3.4): interruptor clave
 * «Local en casa vs Visitante fuera» ⇄ «Temporada completa» y barras enfrentadas.
 * Los grupos llegan calculados del servidor para ambas vistas; aquí sólo se elige cuál pintar.
 */
import { useState } from "react";
import { Escudo, Panel, Segmented } from "@/components/ui";
import type { EquipoMini } from "@/lib/data/ficha";
import type { GrupoComparativa } from "@/lib/partido";
import { BarrasEnfrentadas } from "./BarrasEnfrentadas";

export type VistaComparativa = "condicion" | "temporada";

export interface DatosVistaComparativa {
  grupos: GrupoComparativa[];
  partidosLocal: number;
  partidosVisitante: number;
}

export function ComparativaEquipos({
  local,
  visitante,
  condicion,
  temporada,
  nota,
}: {
  local: EquipoMini;
  visitante: EquipoMini;
  condicion: DatosVistaComparativa;
  temporada: DatosVistaComparativa;
  /** Muestra (temporada · solo liga · antes del partido). */
  nota: string;
}) {
  const [vista, setVista] = useState<VistaComparativa>("condicion");
  const d = vista === "condicion" ? condicion : temporada;
  const enCondicion = vista === "condicion";
  const hayDatos = d.partidosLocal > 0 || d.partidosVisitante > 0;

  return (
    <Panel
      titulo="Cara a cara"
      subtitulo={`Media por partido · ${nota}`}
      accion={
        <Segmented<VistaComparativa>
          etiqueta="Muestra de la comparativa"
          tamano="sm"
          opciones={[
            { clave: "condicion", etiqueta: "Casa vs fuera", title: "Local en casa vs visitante fuera" },
            { clave: "temporada", etiqueta: "Temporada", title: "Temporada completa (casa y fuera)" },
          ]}
          valor={vista}
          onCambio={setVista}
          className="hidden sm:block"
        />
      }
    >
      <Segmented<VistaComparativa>
        etiqueta="Muestra de la comparativa"
        bloque
        opciones={[
          { clave: "condicion", etiqueta: "Casa vs fuera", title: "Local en casa vs visitante fuera" },
          { clave: "temporada", etiqueta: "Temporada completa" },
        ]}
        valor={vista}
        onCambio={setVista}
        className="mb-4 sm:hidden"
      />
      <div className="mb-1 grid grid-cols-2 items-start gap-3 rounded-ctl bg-s2 px-3 py-2.5">
        <LadoLeyenda equipo={local} color="bg-local" texto={enCondicion ? "en casa" : "temporada"} partidos={d.partidosLocal} />
        <LadoLeyenda equipo={visitante} color="bg-visit" texto={enCondicion ? "fuera" : "temporada"} partidos={d.partidosVisitante} derecha />
      </div>
      <p className="mb-3 flex items-center justify-center gap-1.5 text-small text-t3">
        <span className="inline-block h-3 w-px bg-t2" aria-hidden="true" />
        Media de la liga {enCondicion ? "en la misma condición" : "(todos los partidos)"}
      </p>
      {hayDatos ? (
        <BarrasEnfrentadas
          grupos={d.grupos}
          local={local.nombre}
          visitante={visitante.nombre}
          descripcionLocal={enCondicion ? "en casa" : "en la temporada"}
          descripcionVisitante={enCondicion ? "fuera" : "en la temporada"}
        />
      ) : (
        <p className="rounded-ctl border border-dashed border-line-2 px-4 py-8 text-center text-body text-t2">
          Aún no hay partidos de liga esta temporada para comparar.
        </p>
      )}
    </Panel>
  );
}

function LadoLeyenda({
  equipo,
  color,
  texto,
  partidos,
  derecha = false,
}: {
  equipo: EquipoMini;
  color: string;
  texto: string;
  partidos: number;
  derecha?: boolean;
}) {
  return (
    <div className={derecha ? "flex min-w-0 flex-row-reverse items-center gap-2 text-right" : "flex min-w-0 items-center gap-2"}>
      <span className="hidden sm:block">
        <Escudo nombre={equipo.nombre} id={equipo.id} url={equipo.escudo_url} size={24} />
      </span>
      <div className="min-w-0">
        <p className="flex min-w-0 items-center gap-1.5 text-small leading-4 font-medium text-t1" style={{ justifyContent: derecha ? "flex-end" : undefined }}>
          {derecha ? null : <span className={`size-2 shrink-0 rounded-[2px] ${color}`} aria-hidden="true" />}
          <span className="line-clamp-2 break-words">{equipo.nombre}</span>
          {derecha ? <span className={`size-2 shrink-0 rounded-[2px] ${color}`} aria-hidden="true" /> : null}
        </p>
        <p data-num className="text-small text-t3">
          {texto} · {partidos} PJ
        </p>
      </div>
    </div>
  );
}
