"use client";

/**
 * Cabecera de Tendencias (DISENO §3.2): vista (Jugadores | Equipos) + rango, pestañas de
 * mercado en carril y barra de filtros compacta para una mano:
 *
 *   [− 1,5 +]  [U5|U10|Temp]  (Solo titulares ●)  [Casa/Fuera ▾]  [Hit ≥ 60 % ▾]  [Liga/partido ▾]
 *
 * En móvil la barra es un carril desplazable y los filtros secundarios van a la hoja
 * «Filtros (n)». El estado vive en la URL (compartible): cada cambio hace `router.replace`
 * dentro de una transición; el valor se refleja al instante (optimista) y la lista se atenúa
 * mientras llega el nuevo render del servidor (`data-pending`).
 */
import { useRouter } from "next/navigation";
import { useId, useOptimistic, useState, useTransition, type ReactNode } from "react";
import { Boton, CarrilChips, Chip, claseChip, cx, Segmented, Sheet, Stepper, Switch, Tabs } from "@/components/ui";
import { IconoChevronAbajo, IconoFiltro } from "@/components/ui/Iconos";
import { ALCANCES, type AlcanceCompeticion } from "@/lib/engine/ventanas";
import { formatNumeroCompacto } from "@/lib/format";
import {
  cambiarFiltros,
  filtrosPorDefecto,
  HIT_RATES_MIN,
  LINEA_MAX,
  LINEA_MIN,
  MERCADOS_TENDENCIA_EQUIPO,
  MERCADOS_TENDENCIA_JUGADOR,
  RANGOS_DIAS,
  serializarFiltrosTendencias,
  type CondicionTendencias,
  type FiltrosTendencias as Filtros,
  type RangoDias,
  type VentanaTendencias,
  type VistaTendencias,
} from "@/lib/tendencias";
import { ID_RESULTADOS } from "./constantes";

export interface OpcionPartido {
  id: number;
  liga_id: number;
  etiqueta: string;
}


const VENTANAS: { clave: VentanaTendencias; etiqueta: string; title: string }[] = [
  { clave: "U5", etiqueta: "U5", title: "Últimos 5 partidos" },
  { clave: "U10", etiqueta: "U10", title: "Últimos 10 partidos" },
  { clave: "temporada", etiqueta: "Temp", title: "Temporada completa" },
];

const CONDICIONES: { clave: CondicionTendencias; corta: string; larga: string }[] = [
  { clave: "todos", corta: "Todos", larga: "Casa y fuera" },
  { clave: "partido", corta: "Su partido", larga: "Según su partido" },
  { clave: "casa", corta: "Casa", larga: "Solo en casa" },
  { clave: "fuera", corta: "Fuera", larga: "Solo fuera" },
];

const pctTxt = (h: number) => `${Math.round(h * 100)} %`;

/** Desplegable nativo con aspecto de chip (PC): accesible y sin capas propias. */
function SelectChip({
  etiqueta,
  valor,
  opciones,
  onCambio,
  activo,
  className,
}: {
  etiqueta: string;
  valor: string;
  opciones: { valor: string; etiqueta: string }[];
  onCambio: (v: string) => void;
  activo: boolean;
  className?: string;
}) {
  return (
    <label className={cx("relative shrink-0", className)}>
      <span className="sr-only">{etiqueta}</span>
      <select
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        className={cx(claseChip(activo), "cursor-pointer appearance-none pr-7 focus-visible:outline-offset-[-2px]")}
      >
        {opciones.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
          </option>
        ))}
      </select>
      <IconoChevronAbajo
        aria-hidden="true"
        width={14}
        height={14}
        className={cx("pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 opacity-70", activo ? "text-pos" : "text-t2")}
      />
    </label>
  );
}

function SeccionHoja({ titulo, ayuda, children }: { titulo: string; ayuda?: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <div>
        <h3 className="text-label text-t3">{titulo}</h3>
        {ayuda ? <p className="mt-0.5 text-small text-t3">{ayuda}</p> : null}
      </div>
      {children}
    </section>
  );
}

function SelectCampo({
  etiqueta,
  valor,
  opciones,
  onCambio,
}: {
  etiqueta: string;
  valor: string;
  opciones: { valor: string; etiqueta: string }[];
  onCambio: (v: string) => void;
}) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-label text-t3">
        {etiqueta}
      </label>
      <div className="relative">
        <select
          id={id}
          value={valor}
          onChange={(e) => onCambio(e.target.value)}
          className="h-11 w-full cursor-pointer appearance-none truncate rounded-ctl border border-line-2 bg-s1 pr-9 pl-3 text-body text-t1 focus-visible:outline-offset-0 lg:h-9"
        >
          {opciones.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.etiqueta}
            </option>
          ))}
        </select>
        <IconoChevronAbajo aria-hidden="true" width={16} height={16} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-t3" />
      </div>
    </div>
  );
}

export function FiltrosTendencias({
  filtros,
  ligas,
  partidos,
  total,
}: {
  filtros: Filtros;
  /** Resultados con los filtros actuales (botón de la hoja). */
  total: number;
  ligas: { id: number; nombre: string }[];
  partidos: OpcionPartido[];
}) {
  const router = useRouter();
  const [pendiente, startTransition] = useTransition();
  const [f, setF] = useOptimistic(filtros);
  const [hoja, setHoja] = useState(false);

  function aplicar(cambios: Partial<Filtros>) {
    const sig = cambiarFiltros(f, cambios);
    startTransition(() => {
      setF(sig);
      const qs = serializarFiltrosTendencias(sig);
      router.replace(qs ? `/tendencias?${qs}` : "/tendencias", { scroll: false });
    });
  }

  const d = filtrosPorDefecto(f.vista);
  const condActiva = f.cond !== d.cond;
  const hrActivo = Math.round(f.hrMin * 100) !== Math.round(d.hrMin * 100);
  const nLigaPartido = [f.liga !== null, f.partido !== null, f.alcance !== d.alcance].filter(Boolean).length;
  const nSecundarios = [condActiva, hrActivo].filter(Boolean).length + nLigaPartido;
  const mercados = f.vista === "equipos" ? MERCADOS_TENDENCIA_EQUIPO : MERCADOS_TENDENCIA_JUGADOR;
  const etiquetaMercado = mercados.find((m) => m.clave === f.mercado)?.etiqueta ?? f.mercado;
  const partidosLiga = f.liga === null ? partidos : partidos.filter((p) => p.liga_id === f.liga);
  const btts = f.mercado === "btts";
  const ligaNombre = f.liga !== null ? ligas.find((l) => l.id === f.liga)?.nombre : null;

  const opcionesCond = CONDICIONES.map((c) => ({ valor: c.clave, etiqueta: c.larga }));
  const opcionesHr = HIT_RATES_MIN.map((h) => ({ valor: String(Math.round(h * 100)), etiqueta: h === 0 ? "Hit: cualquiera" : `Hit ≥ ${pctTxt(h)}` }));

  function restablecerSecundarios() {
    aplicar({ cond: d.cond, hrMin: d.hrMin, liga: null, partido: null, alcance: d.alcance });
  }

  return (
    <div data-pending={pendiente ? "" : undefined} className="mb-4 space-y-3 lg:mb-5">
      {/* Vista + rango */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<VistaTendencias>
          etiqueta="Vista"
          opciones={[
            { clave: "jugadores", etiqueta: "Jugadores" },
            { clave: "equipos", etiqueta: "Equipos" },
          ]}
          valor={f.vista}
          onCambio={(vista) => aplicar({ vista })}
          bloque
          className="sm:w-60"
        />
        <Segmented<RangoDias>
          etiqueta="Partidos de"
          tamano="sm"
          opciones={RANGOS_DIAS}
          valor={f.dias}
          onCambio={(dias) => aplicar({ dias })}
          bloque
          className="sm:w-auto [&>div]:sm:w-fit"
        />
      </div>

      {/* Mercado */}
      <Tabs
        etiqueta="Mercado"
        items={mercados.map((m) => ({ clave: m.clave, etiqueta: m.etiqueta }))}
        valor={f.mercado}
        onCambio={(mercado) => aplicar({ mercado: mercado as Filtros["mercado"] })}
        idPanel={ID_RESULTADOS}
        panelUnico
      />

      {/* Barra compacta */}
      <div
        role="toolbar"
        aria-label="Filtros"
        className="carril mascara-carril-fin -mx-4 flex scroll-px-4 items-center gap-2 px-4 py-1 lg:mx-0 lg:py-0.5 lg:flex-wrap lg:overflow-visible lg:px-0 lg:[mask-image:none]"
      >
        {/* Móvil: «Filtros (n)» abre la hoja con los secundarios; va primero para tenerlo siempre a mano. */}
        <Chip
          desplegable
          activo={nSecundarios > 0}
          contador={nSecundarios || undefined}
          icono={<IconoFiltro />}
          onClick={() => setHoja(true)}
          className="lg:hidden"
          aria-label={`Filtros${nSecundarios ? ` (${nSecundarios} activos)` : ""}`}
        >
          Filtros
        </Chip>
        {btts ? (
          <span className={cx(claseChip(false), "pointer-events-none")}>Ambos marcan: Sí</span>
        ) : (
          <Stepper
            etiqueta="Línea"
            valor={f.linea}
            min={LINEA_MIN}
            max={LINEA_MAX}
            onCambio={(linea) => aplicar({ linea })}
            textoValor={`Más de ${formatNumeroCompacto(f.linea, 1)} (${etiquetaMercado.toLowerCase()})`}
            className="shrink-0"
          />
        )}
        <Segmented<VentanaTendencias>
          etiqueta="Ventana"
          tamano="sm"
          opciones={VENTANAS}
          valor={f.ventana}
          onCambio={(ventana) => aplicar({ ventana })}
          className="shrink-0"
        />
        {f.vista === "jugadores" ? (
          <Switch
            etiqueta="Solo titulares"
            variante="chip"
            descripcion="Cuenta sólo los partidos en los que fue titular"
            activo={f.titulares}
            onCambio={(titulares) => aplicar({ titulares })}
          />
        ) : null}
        <SelectChip
          etiqueta="Casa / Fuera"
          valor={f.cond}
          opciones={opcionesCond}
          onCambio={(v) => aplicar({ cond: v as CondicionTendencias })}
          activo={condActiva}
          className="hidden lg:block"
        />
        <SelectChip
          etiqueta="Hit rate mínimo"
          valor={String(Math.round(f.hrMin * 100))}
          opciones={opcionesHr}
          onCambio={(v) => aplicar({ hrMin: Number(v) / 100 })}
          activo={hrActivo}
          className="hidden lg:block"
        />
        <Chip desplegable activo={nLigaPartido > 0} contador={nLigaPartido || undefined} onClick={() => setHoja(true)} className="hidden lg:inline-flex">
          {ligaNombre ?? "Liga/partido"}
        </Chip>
      </div>

      <Sheet
        abierta={hoja}
        onCerrar={() => setHoja(false)}
        titulo={nSecundarios ? `Filtros (${nSecundarios})` : "Filtros"}
        descripcion="Se aplican al momento."
        pie={
          <div className="flex gap-2">
            <Boton variante="fantasma" onClick={restablecerSecundarios} disabled={nSecundarios === 0}>
              Restablecer
            </Boton>
            <Boton variante="primario" bloque onClick={() => setHoja(false)} className="flex-1">
              {pendiente ? "Actualizando…" : `Ver ${total} ${total === 1 ? "resultado" : "resultados"}`}
            </Boton>
          </div>
        }
      >
        <div className="space-y-6">
          <SeccionHoja titulo="Casa / Fuera">
            <Segmented<CondicionTendencias>
              etiqueta="Casa / Fuera"
              tamano="sm"
              bloque
              opciones={CONDICIONES.map((c) => ({ clave: c.clave, etiqueta: c.corta, title: c.larga }))}
              valor={f.cond}
              onCambio={(cond) => aplicar({ cond })}
            />
          </SeccionHoja>
          <SeccionHoja titulo="Hit rate mínimo">
            <CarrilChips
              etiqueta="Hit rate mínimo"
              tamano="sm"
              opciones={HIT_RATES_MIN.map((h) => ({ clave: String(Math.round(h * 100)), etiqueta: h === 0 ? "Cualquiera" : `≥ ${pctTxt(h)}` }))}
              valor={String(Math.round(f.hrMin * 100))}
              onCambio={(v) => aplicar({ hrMin: Number(v) / 100 })}
            />
          </SeccionHoja>
          <SeccionHoja titulo="Liga y partido">
            <div className="space-y-3">
              <SelectCampo
                etiqueta="Liga"
                valor={f.liga === null ? "" : String(f.liga)}
                onCambio={(v) => aplicar({ liga: v ? Number(v) : null })}
                opciones={[{ valor: "", etiqueta: "Todas las ligas" }, ...ligas.map((l) => ({ valor: String(l.id), etiqueta: l.nombre }))]}
              />
              <SelectCampo
                etiqueta="Partido"
                valor={f.partido === null ? "" : String(f.partido)}
                onCambio={(v) => aplicar({ partido: v ? Number(v) : null })}
                opciones={[
                  { valor: "", etiqueta: partidosLiga.length ? `Todos (${partidosLiga.length})` : "Sin partidos" },
                  ...partidosLiga.map((p) => ({ valor: String(p.id), etiqueta: p.etiqueta })),
                ]}
              />
            </div>
          </SeccionHoja>
          <SeccionHoja titulo="Competición" ayuda="Qué partidos cuentan para el hit rate. Por defecto, solo liga.">
            <Segmented<AlcanceCompeticion>
              etiqueta="Competición"
              tamano="sm"
              bloque
              opciones={ALCANCES.map((a) => ({ clave: a.clave, etiqueta: a.etiqueta }))}
              valor={f.alcance}
              onCambio={(alcance) => aplicar({ alcance })}
            />
          </SeccionHoja>
        </div>
      </Sheet>

      <p className="sr-only" role="status" aria-live="polite">
        {pendiente ? "Actualizando resultados…" : ""}
      </p>
    </div>
  );
}
