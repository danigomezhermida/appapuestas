"use client";

/**
 * /seguimiento (DISENO §3.5): líneas seguidas en este dispositivo (localStorage).
 *  · KPIs en carril: Pendientes · Ganadas · Perdidas · Nulas · Stake · Beneficio · Yield, y el
 *    consumo del tope diario.
 *  · Pestañas `Hoy y próximos` (modo partido, pendientes, agrupadas por día) · `Radar fijo`
 *    (hit rate actual, tira U5 y próximo partido) · `Historial` (resueltas).
 *  · Búsqueda, filtro por objetivo/estado, edición en hoja, borrado con confirmación y CSV.
 */
import { useEffect, useMemo, useState } from "react";
import { LeyendaTira } from "@/components/tendencias/TiraPartidos";
import { Boton, CarrilChips, EmptyState, Panel, Sheet, Skeleton, Tabs, cx, toast } from "@/components/ui";
import { IconoBuscar, IconoCerrar, IconoCheck, IconoNubeError, IconoSeguimiento, IconoTendencias } from "@/components/ui/Iconos";
import type { RespuestaContexto } from "@/lib/data/seguimiento";
import { topeDiarioU, valorUnidadEur, type BancaConfig } from "@/lib/engine/banca";
import { fechaMadrid } from "@/lib/fechas";
import { etiquetaDia, formatEur, formatEV, formatU } from "@/lib/format";
import {
  calcularKpis,
  contextoReconstruido,
  filtrarLineas,
  lineasACsv,
  nombreArchivoCsv,
  ordenarLineasPartido,
  ordenarLineasRadar,
  type FiltroEstadoLinea,
  type FiltroObjetivoLinea,
} from "@/lib/seguimiento";
import { useBanca, useHidratado, useLineasSeguidas } from "@/lib/storage/hooks";
import { almacenLineas, stakeHoyU, type ContextoLinea, type LineaSeguida } from "@/lib/storage/lineas";
import { HojaEditarLinea } from "./EditorLinea";
import { CabeceraFilas, FilaLinea, FilaRadar, mercadoLinea, sujetoLinea } from "./FilasSeguimiento";
import { IconoDescargar } from "@/components/ui/Iconos";

// ---------- Contexto en vivo (API) ---------------------------------------------------------

function claveObjetivos(lineas: readonly LineaSeguida[]): string {
  return JSON.stringify(
    lineas
      .map((l) => [l.client_id, l.modo, l.tipo_objetivo, l.partido_id, l.jugador_id, l.equipo_id, l.mercado, l.linea, l.lado, l.estado])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
}

function useContextoLineas(lineas: readonly LineaSeguida[], activo: boolean) {
  const clave = useMemo(() => claveObjetivos(lineas), [lineas]);
  const [intento, setIntento] = useState(0);
  const [estado, setEstado] = useState<{ clave: string; datos: RespuestaContexto | null; error: boolean } | null>(null);

  useEffect(() => {
    if (!activo) return;
    const objetivos = (JSON.parse(clave) as unknown[][]).map((x) => ({
      client_id: x[0],
      modo: x[1],
      tipo_objetivo: x[2],
      partido_id: x[3],
      jugador_id: x[4],
      equipo_id: x[5],
      mercado: x[6],
      linea: x[7],
      lado: x[8],
    }));
    if (!objetivos.length) return;
    const ctrl = new AbortController();
    fetch("/api/seguimiento", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ lineas: objetivos }),
      signal: ctrl.signal,
    })
      .then((r) => (r.ok ? (r.json() as Promise<RespuestaContexto>) : Promise.reject(new Error(String(r.status)))))
      .then((datos) => setEstado({ clave, datos, error: false }))
      .catch((e: Error) => {
        if (e.name !== "AbortError") setEstado((prev) => ({ clave, datos: prev?.datos ?? null, error: true }));
      });
    return () => ctrl.abort();
  }, [clave, activo, intento]);

  return {
    datos: estado?.datos ?? null,
    cargando: activo && lineas.length > 0 && estado?.clave !== clave,
    error: estado?.clave === clave && estado.error,
    reintentar: () => setIntento((n) => n + 1),
  };
}

// ---------- Página ---------------------------------------------------------------------------

type Pestana = "hoy" | "radar" | "historial";
const ID_PANEL = "seguimiento";

function pestanaInicial(t: string | null): Pestana {
  if (t === "radar" || t === "historial") return t;
  return "hoy";
}

export function SeguimientoCliente({ tabInicial }: { tabInicial: string | null }) {
  const hidratado = useHidratado();
  const { lineas, actualizar, eliminar } = useLineasSeguidas();
  const { banca } = useBanca();
  const [pestana, setPestana] = useState<Pestana>(() => pestanaInicial(tabInicial));
  const [texto, setTexto] = useState("");
  const [objetivo, setObjetivo] = useState<FiltroObjetivoLinea>("todos");
  const [estado, setEstado] = useState<FiltroEstadoLinea>("todos");
  const [deslizada, setDeslizada] = useState<string | null>(null);
  const [editando, setEditando] = useState<LineaSeguida | null>(null);
  const [borrando, setBorrando] = useState<LineaSeguida | null>(null);
  const [anuncio, setAnuncio] = useState("");
  const ctx = useContextoLineas(lineas, hidratado);
  // «Ahora» del servidor si lo hay; si no, el del cliente (sólo tras hidratar).
  const [ahoraCliente] = useState(() => new Date().toISOString());
  const ahora = ctx.datos?.ahora ?? ahoraCliente;

  // Líneas llegadas desde la cuenta sin `contexto`: se completa con los nombres del contexto en vivo
  // (no cambia `actualizado_en`, así que no se vuelve a sincronizar).
  useEffect(() => {
    const vivos = ctx.datos?.lineas;
    if (!vivos) return;
    const nuevos = new Map<string, ContextoLinea>();
    for (const l of almacenLineas.leer()) {
      const c = contextoReconstruido(l, vivos[l.client_id]);
      if (c) nuevos.set(l.client_id, c);
    }
    if (nuevos.size) almacenLineas.guardar((prev) => prev.map((l) => (nuevos.has(l.client_id) && !l.contexto ? { ...l, contexto: nuevos.get(l.client_id)! } : l)));
  }, [ctx.datos]);

  function elegir(p: Pestana) {
    setPestana(p);
    setDeslizada(null);
    const url = new URL(window.location.href);
    if (p === "hoy") url.searchParams.delete("tab");
    else url.searchParams.set("tab", p);
    window.history.replaceState(window.history.state, "", url);
  }

  const grupos = useMemo(() => {
    const hoy = lineas.filter((l) => l.modo === "partido" && l.estado === "pendiente");
    const radar = lineas.filter((l) => l.modo === "radar" && l.estado === "pendiente");
    const historial = lineas.filter((l) => l.estado !== "pendiente");
    return { hoy, radar, historial };
  }, [lineas]);

  if (!hidratado) return <EsqueletoCliente />;

  const unidad = valorUnidadEur(banca);
  const filtros = { texto, objetivo, estado: pestana === "historial" ? estado : ("todos" as const) };
  const visibles =
    pestana === "hoy"
      ? ordenarLineasPartido(filtrarLineas(grupos.hoy, filtros))
      : pestana === "radar"
        ? ordenarLineasRadar(filtrarLineas(grupos.radar, filtros))
        : ordenarLineasPartido(filtrarLineas(grupos.historial, filtros));
  const totalPestana = grupos[pestana].length;
  const hayFiltros = texto.trim() !== "" || objetivo !== "todos" || (pestana === "historial" && estado !== "todos");

  function exportar() {
    const csv = lineasACsv(lineas, unidad);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = nombreArchivoCsv();
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast({ mensaje: "CSV descargado", detalle: `${lineas.length} líneas` });
  }

  function confirmarBorrado() {
    if (!borrando) return;
    const l = borrando;
    eliminar(l.client_id);
    setBorrando(null);
    setAnuncio(`Línea eliminada: ${sujetoLinea(l)}.`);
    toast({ mensaje: "Línea eliminada", detalle: `${sujetoLinea(l)} · ${mercadoLinea(l)}`, tono: "info" });
    document.getElementById(`${ID_PANEL}-panel`)?.focus();
  }

  const filaComun = (l: LineaSeguida) => ({
    l,
    vivo: ctx.datos?.lineas[l.client_id] ?? null,
    cargando: ctx.cargando,
    ahora,
    abierta: deslizada === l.client_id,
    onAbrir: (v: boolean) => setDeslizada(v ? l.client_id : null),
    onEditar: () => setEditando(l),
    onEliminar: () => setBorrando(l),
  });

  return (
    <div className="space-y-4 lg:space-y-5">
      <p role="status" className="sr-only">
        {anuncio}
      </p>
      <Kpis lineas={lineas} banca={banca} />

      {lineas.length === 0 ? (
        <EmptyState
          icono={<IconoSeguimiento />}
          titulo="Aún no sigues ninguna línea"
          descripcion="Abre un jugador, un equipo o un partido, escribe tu cuota en la calculadora y pulsa «Seguir línea». Se guardan en este dispositivo."
          accion={
            <>
              <Boton variante="primario" href="/tendencias" icono={<IconoTendencias />}>
                Buscar en Tendencias
              </Boton>
              <Boton variante="secundario" href="/">
                Ver la jornada
              </Boton>
            </>
          }
        />
      ) : (
        <div>
          <Tabs<Pestana>
            etiqueta="Tipo de seguimiento"
            items={[
              { clave: "hoy", etiqueta: "Hoy y próximos", contador: grupos.hoy.length },
              { clave: "radar", etiqueta: "Radar fijo", contador: grupos.radar.length },
              { clave: "historial", etiqueta: "Historial", contador: grupos.historial.length },
            ]}
            valor={pestana}
            onCambio={elegir}
            idPanel={`${ID_PANEL}-panel`}
            panelUnico
            pegajosa
          />
          <div
            id={`${ID_PANEL}-panel`}
            role="tabpanel"
            aria-labelledby={`${ID_PANEL}-panel-tab-${pestana}`}
            tabIndex={-1}
            className="space-y-3 pt-4 outline-none"
          >
            <Filtros
              texto={texto}
              onTexto={setTexto}
              objetivo={objetivo}
              onObjetivo={setObjetivo}
              estado={pestana === "historial" ? estado : null}
              onEstado={setEstado}
              onExportar={exportar}
            />
            {ctx.error ? (
              <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-panel border border-line bg-s1 px-4 py-3 text-small text-t2">
                <IconoNubeError width={18} height={18} className="shrink-0 text-t3" />
                <span className="min-w-0 flex-1">No se pudo cargar el estado de los partidos. Tus líneas siguen guardadas.</span>
                <Boton variante="secundario" tamano="sm" onClick={ctx.reintentar}>
                  Reintentar
                </Boton>
              </div>
            ) : null}
            {totalPestana === 0 ? (
              <VacioPestana pestana={pestana} onIr={elegir} />
            ) : visibles.length === 0 ? (
              <EmptyState
                icono={<IconoBuscar />}
                titulo="Ninguna línea coincide"
                descripcion={hayFiltros ? "Prueba con otro texto o quita los filtros." : undefined}
                accion={
                  hayFiltros ? (
                    <Boton
                      variante="secundario"
                      onClick={() => {
                        setTexto("");
                        setObjetivo("todos");
                        setEstado("todos");
                      }}
                    >
                      Quitar filtros
                    </Boton>
                  ) : undefined
                }
              />
            ) : pestana === "radar" ? (
              <Panel relleno={false} as="section" aria-label="Radar fijo">
                <div className="border-b border-line px-4 py-2.5 lg:px-5">
                  <LeyendaTira />
                </div>
                <CabeceraFilas radar />
                <ul>
                  {visibles.map((l) => (
                    <FilaRadar key={l.client_id} {...filaComun(l)} equipos={ctx.datos?.equipos ?? {}} />
                  ))}
                </ul>
              </Panel>
            ) : pestana === "hoy" ? (
              <ListaPorDia
                lineas={visibles}
                ahora={ahora}
                fecha={(l) => ctx.datos?.lineas[l.client_id]?.partido?.fecha_utc ?? l.contexto?.fecha_utc ?? null}
                render={(l) => <FilaLinea key={l.client_id} {...filaComun(l)} banca={banca} />} />
            ) : (
              <Panel relleno={false} as="section" aria-label="Historial">
                <CabeceraFilas />
                <ul>
                  {visibles.map((l) => (
                    <FilaLinea key={l.client_id} {...filaComun(l)} banca={banca} />
                  ))}
                </ul>
              </Panel>
            )}
            <p className="text-small text-t3">
              {pestana === "radar"
                ? "El radar vigila la línea jornada a jornada: hit rate de la temporada actual (solo liga) y los últimos 5 partidos."
                : "Las líneas se resuelven solas cuando el partido tiene estadísticas completas. Beneficio y yield cuentan solo líneas resueltas con cuota y stake."}{" "}
              <span className="lg:hidden">Desliza una línea a la izquierda para editarla o eliminarla.</span>
            </p>
          </div>
        </div>
      )}

      <HojaEditarLinea
        linea={editando}
        titulo={editando ? `${sujetoLinea(editando)} · ${mercadoLinea(editando)}` : ""}
        banca={banca}
        todas={lineas}
        onCerrar={() => setEditando(null)}
        onGuardar={(c) => {
          if (editando) actualizar(editando.client_id, c);
          setEditando(null);
        }}
      />
      <Sheet
        abierta={borrando !== null}
        onCerrar={() => setBorrando(null)}
        lado="centro"
        titulo="¿Eliminar esta línea?"
        descripcion={borrando ? `${sujetoLinea(borrando)} · ${mercadoLinea(borrando)}` : undefined}
        pie={
          <div className="flex gap-2">
            <Boton variante="secundario" tamano="lg" className="flex-1" onClick={() => setBorrando(null)}>
              Cancelar
            </Boton>
            <Boton variante="peligro" tamano="lg" className="flex-1" onClick={confirmarBorrado}>
              Eliminar
            </Boton>
          </div>
        }
      >
        <p className="text-body text-t2">Se borra de este dispositivo{borrando?.estado !== "pendiente" ? " y deja de contar en tus KPIs" : ""}. No se puede deshacer.</p>
      </Sheet>
    </div>
  );
}

function EsqueletoCliente() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Cargando tus líneas">
      <div className="flex gap-px overflow-hidden rounded-panel border border-line bg-line">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="min-w-[7.5rem] flex-1 space-y-2 bg-s1 p-4">
            <Skeleton forma="linea" className="w-16" />
            <Skeleton className="h-6 w-12" />
          </div>
        ))}
      </div>
      <Skeleton className="h-11 w-full max-w-md" />
      <div className="overflow-hidden rounded-panel border border-line bg-s1">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line px-4 py-3.5 last:border-b-0">
            <div className="flex-1 space-y-2">
              <Skeleton forma="linea" className="w-1/2" />
              <Skeleton forma="linea" className="h-2.5 w-1/3" />
            </div>
            <Skeleton className="h-6 w-16 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** «Hoy y próximos»: un panel por día (Hoy · Mañana · sáb, 21 dic…). */
function ListaPorDia({
  lineas,
  ahora,
  fecha,
  render,
}: {
  lineas: LineaSeguida[];
  ahora: string;
  fecha: (l: LineaSeguida) => string | null;
  render: (l: LineaSeguida) => React.ReactNode;
}) {
  const dias: { clave: string; etiqueta: string; lineas: LineaSeguida[] }[] = [];
  const ordenadas = [...lineas].sort((a, b) => (fecha(a) ?? "9").localeCompare(fecha(b) ?? "9"));
  for (const l of ordenadas) {
    const f = fecha(l);
    const clave = f ? fechaMadrid(f) : "sin-fecha";
    let g = dias.find((d) => d.clave === clave);
    if (!g) {
      g = { clave, etiqueta: f ? etiquetaDia(clave, ahora) : "Sin fecha", lineas: [] };
      dias.push(g);
    }
    g.lineas.push(l);
  }
  return (
    <div className="space-y-4">
      {dias.map((d) => (
        <Panel key={d.clave} relleno={false} as="section" aria-label={d.etiqueta}>
          <h3 className="flex items-center gap-2 border-b border-line px-4 py-2.5 lg:px-5">
            <span className="text-heading text-t1 first-letter:uppercase">{d.etiqueta}</span>
            <span className="text-small text-t3" data-num>
              {d.lineas.length} {d.lineas.length === 1 ? "línea" : "líneas"}
            </span>
          </h3>
          <CabeceraFilas />
          <ul>{d.lineas.map(render)}</ul>
        </Panel>
      ))}
    </div>
  );
}

function VacioPestana({ pestana, onIr }: { pestana: Pestana; onIr: (p: Pestana) => void }) {
  if (pestana === "hoy")
    return (
      <EmptyState
        icono={<IconoSeguimiento />}
        titulo="Nada pendiente para hoy ni próximos días"
        descripcion="Sigue una línea de un partido que aún no ha empezado y aparecerá aquí con su estado de once."
        accion={
          <>
            <Boton variante="primario" href="/tendencias" icono={<IconoTendencias />}>
              Buscar en Tendencias
            </Boton>
            <Boton variante="secundario" onClick={() => onIr("historial")}>
              Ver historial
            </Boton>
          </>
        }
      />
    );
  if (pestana === "radar")
    return (
      <EmptyState
        icono={<IconoSeguimiento />}
        titulo="Tu radar está vacío"
        descripcion="Al seguir una línea elige «Radar fijo» para vigilarla jornada a jornada, sin atarla a un partido."
        accion={
          <Boton variante="secundario" href="/tendencias">
            Ir a Tendencias
          </Boton>
        }
      />
    );
  return (
    <EmptyState
      icono={<IconoCheck />}
      titulo="Aún no hay líneas resueltas"
      descripcion="Cuando termine un partido con estadísticas completas, tus líneas pasarán aquí en verde, roja o nula."
      accion={
        <Boton variante="secundario" onClick={() => onIr("hoy")}>
          Ver pendientes
        </Boton>
      }
    />
  );
}

// ---------- Filtros ------------------------------------------------------------------------------

function Filtros({
  texto,
  onTexto,
  objetivo,
  onObjetivo,
  estado,
  onEstado,
  onExportar,
}: {
  texto: string;
  onTexto: (t: string) => void;
  objetivo: FiltroObjetivoLinea;
  onObjetivo: (o: FiltroObjetivoLinea) => void;
  estado: FiltroEstadoLinea | null;
  onEstado: (e: FiltroEstadoLinea) => void;
  onExportar: () => void;
}) {
  return (
    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:gap-3">
      <div className="flex min-w-0 items-center gap-2 lg:w-72">
        <label className="relative flex h-11 min-w-0 flex-1 items-center rounded-ctl border border-line-2 bg-s3 transition-colors duration-120 focus-within:border-pos focus-within:bg-s1 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus claro:bg-s1 lg:h-9">
          <span className="sr-only">Buscar en tus líneas</span>
          <IconoBuscar width={16} height={16} className="ml-3 shrink-0 text-t3" />
          <input
            type="search"
            value={texto}
            onChange={(e) => onTexto(e.target.value)}
            placeholder="Jugador, equipo, mercado o nota"
            className="h-full w-full min-w-0 bg-transparent px-2.5 text-body text-t1 outline-none placeholder:text-t3/80 [&::-webkit-search-cancel-button]:hidden"
          />
          {texto ? (
            <button type="button" aria-label="Borrar búsqueda" onClick={() => onTexto("")} className="mr-1 flex size-9 items-center justify-center rounded-ctl text-t3 hover:text-t1 lg:size-7">
              <IconoCerrar width={14} height={14} />
            </button>
          ) : null}
        </label>
        <div className="lg:hidden">
          <Boton variante="secundario" icono={<IconoDescargar />} onClick={onExportar} aria-label="Exportar CSV">
            CSV
          </Boton>
        </div>
      </div>
      <CarrilChips<FiltroObjetivoLinea>
        etiqueta="Objetivo"
        tamano="sm"
        opciones={[
          { clave: "todos", etiqueta: "Todos" },
          { clave: "jugador", etiqueta: "Jugadores" },
          { clave: "equipo", etiqueta: "Equipos" },
          { clave: "partido", etiqueta: "Partidos" },
        ]}
        valor={objetivo}
        onCambio={onObjetivo}
        className="min-w-0"
      />
      {estado !== null ? (
        <CarrilChips<FiltroEstadoLinea>
          etiqueta="Resultado"
          tamano="sm"
          opciones={[
            { clave: "todos", etiqueta: "Todas" },
            { clave: "verde", etiqueta: "Ganadas" },
            { clave: "rojo", etiqueta: "Perdidas" },
            { clave: "anulada", etiqueta: "Nulas" },
          ]}
          valor={estado}
          onCambio={onEstado}
          className="min-w-0 lg:border-l lg:border-line lg:pl-3"
        />
      ) : null}
      <div className="hidden lg:ml-auto lg:block">
        <Boton variante="fantasma" tamano="sm" icono={<IconoDescargar />} onClick={onExportar}>
          Exportar CSV
        </Boton>
      </div>
    </div>
  );
}

// ---------- KPIs -------------------------------------------------------------------------------

function Kpis({ lineas, banca }: { lineas: readonly LineaSeguida[]; banca: BancaConfig }) {
  const unidad = valorUnidadEur(banca);
  const k = calcularKpis(lineas, unidad);
  const hoy = stakeHoyU(lineas);
  const tope = topeDiarioU(banca);
  const uso = tope > 0 ? Math.min(1, hoy / tope) : 0;
  const signo = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "");
  const stakeU = Math.round((k.apostado_u + k.pendiente_u) * 100) / 100;
  const stakeEur = Math.round((k.apostado_eur + k.pendiente_eur) * 100) / 100;

  return (
    <section aria-label="Resumen de tus líneas" className="space-y-2">
      <dl className="carril -mx-4 flex gap-px border-y border-line bg-line sm:mx-0 sm:overflow-hidden sm:rounded-panel sm:border-x lg:grid lg:grid-cols-7">
        <Kpi etiqueta="Pendientes" valor={String(k.pendientes)} sub={k.pendiente_u > 0 ? `${formatU(k.pendiente_u)} en juego` : "Sin stake"} />
        <Kpi etiqueta="Ganadas" valor={String(k.verdes)} icono={<IconoCheck width={14} height={14} strokeWidth={2.25} className="text-pos" />} sub="Verdes" />
        <Kpi etiqueta="Perdidas" valor={String(k.rojas)} icono={<IconoCerrar width={13} height={13} strokeWidth={2.25} className="text-neg" />} sub="Rojas" />
        <Kpi etiqueta="Nulas" valor={String(k.anuladas)} sub="Push o sin minutos" />
        <Kpi etiqueta="Stake" valor={formatU(stakeU)} sub={formatEur(stakeEur)} />
        <Kpi
          etiqueta="Beneficio"
          valor={`${signo(k.beneficio_u)}${formatU(Math.abs(k.beneficio_u))}`}
          tono={k.beneficio_u > 0 ? "text-pos" : k.beneficio_u < 0 ? "text-neg" : undefined}
          sub={`${signo(k.beneficio_eur)}${formatEur(Math.abs(k.beneficio_eur))}`}
        />
        <Kpi
          etiqueta="Yield"
          valor={k.yield === null ? "—" : formatEV(k.yield)}
          tono={k.yield === null ? "text-t3" : k.yield > 0 ? "text-pos" : k.yield < 0 ? "text-neg" : undefined}
          sub={`${k.conApuesta} con cuota`}
        />
      </dl>
      <div className="flex items-center gap-3 px-0.5 text-small text-t2" data-num>
        <span className="shrink-0">
          Hoy <span className="font-medium text-t1">{formatU(hoy)}</span> de {formatU(tope)}
        </span>
        <div
          className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-s3"
          role="meter"
          aria-label="Uso del tope diario"
          aria-valuemin={0}
          aria-valuemax={tope}
          aria-valuenow={hoy}
        >
          <div className={cx("h-full rounded-full transition-[width] duration-180", uso >= 1 ? "bg-neg-fill" : uso >= 0.8 ? "bg-warn" : "bg-pos-fill")} style={{ width: `${uso * 100}%` }} />
        </div>
        <span className="shrink-0 text-t3">1u = {formatEur(unidad)}</span>
      </div>
    </section>
  );
}

function Kpi({ etiqueta, valor, sub, tono, icono }: { etiqueta: string; valor: string; sub?: string; tono?: string; icono?: React.ReactNode }) {
  return (
    <div className="min-w-[7.25rem] shrink-0 snap-start bg-s1 px-4 py-3 first:pl-4 lg:min-w-0">
      <dt className="flex items-center gap-1.5 text-label text-t3">
        {icono}
        {etiqueta}
      </dt>
      <dd className={cx("mt-1 text-data-lg", tono ?? "text-t1")} data-num>
        {valor}
      </dd>
      {sub ? (
        <dd className="mt-0.5 truncate text-small text-t3" data-num>
          {sub}
        </dd>
      ) : null}
    </div>
  );
}
