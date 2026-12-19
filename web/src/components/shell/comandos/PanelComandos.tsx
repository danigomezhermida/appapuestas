"use client";

/**
 * Contenido de la Command Bar (DISENO §2.3): campo de búsqueda + resultados agrupados
 * Jugadores · Equipos · Partidos (hoy y próximos) · Árbitros · Acciones, y «Recientes» sin consulta.
 * Teclado: ↑/↓ moverse · Enter abrir · ⌘/Ctrl+Enter pestaña nueva · Esc cerrar (en el modal).
 * Lo usan el modal (CommandBar) y la página /buscar (modo "pagina").
 */
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Avatar, Escudo } from "@/components/ui/basicos";
import { Kbd } from "@/components/ui/Boton";
import { cx } from "@/components/ui/cx";
import { Skeleton } from "@/components/ui/Estados";
import {
  IconoBanca,
  IconoBuscar,
  IconoCerrar,
  IconoJornada,
  IconoLuna,
  IconoPanelLateral,
  IconoRecientes,
  IconoSeguimiento,
  IconoSilbato,
  IconoSistema,
  IconoSol,
  IconoTendencias,
} from "@/components/ui/Iconos";
import { formatFechaCorta, formatHora, NOMBRE_POSICION } from "@/lib/format";
import { fechaMadrid } from "@/lib/fechas";
import { cambiarLateral, cambiarTema, useLateralPlegada, useTema, NOMBRE_TEMA } from "../tema";
import { borrarRecientes, registrarReciente, useRecientes, type VisualComando } from "./estado";
import { coincide, normalizar, RESULTADOS_VACIOS, type PartidoBusqueda, type ResultadosBusqueda } from "./tipos";

type Grupo = "Recientes" | "Jugadores" | "Equipos" | "Partidos" | "Árbitros" | "Acciones";

interface Item {
  clave: string;
  grupo: Grupo;
  titulo: string;
  detalle: string;
  visual: VisualComando;
  href?: string;
  ejecutar?: () => void;
  /** Atajo de teclado mostrado a la derecha (secuencia de teclas). */
  atajo?: string[];
  /** Texto corto a la derecha (p. ej. hora del partido). */
  lateral?: string;
  /** Se guarda en Recientes al abrirlo. */
  recordar?: boolean;
}

const ORDEN_GRUPOS: Grupo[] = ["Recientes", "Jugadores", "Equipos", "Partidos", "Árbitros", "Acciones"];
const TITULO_GRUPO: Record<Grupo, string> = {
  Recientes: "Recientes",
  Jugadores: "Jugadores",
  Equipos: "Equipos",
  Partidos: "Partidos · hoy y próximos",
  Árbitros: "Árbitros",
  Acciones: "Acciones",
};

// ---------- Resaltado sin acentos ----------

/** Marca en `texto` las apariciones (sin acentos) de cada palabra de `consulta`. */
function Resaltado({ texto, consulta }: { texto: string; consulta: string }) {
  const palabras = normalizar(consulta).split(/\s+/).filter((w) => w.length >= 2);
  if (!palabras.length) return <>{texto}</>;
  // Normaliza carácter a carácter para conservar la correspondencia de índices.
  const chars = [...texto];
  const norm = chars.map((c) => normalizar(c) || c);
  const plano = norm.join("");
  const mapa: number[] = [];
  norm.forEach((n, i) => {
    for (let k = 0; k < n.length; k++) mapa.push(i);
  });
  const marcado = new Array<boolean>(chars.length).fill(false);
  for (const w of palabras) {
    let desde = 0;
    for (;;) {
      const j = plano.indexOf(w, desde);
      if (j < 0) break;
      for (let k = j; k < j + w.length; k++) marcado[mapa[k]] = true;
      desde = j + w.length;
    }
  }
  const trozos: { t: string; m: boolean }[] = [];
  chars.forEach((c, i) => {
    const ult = trozos[trozos.length - 1];
    if (ult && ult.m === marcado[i]) ult.t += c;
    else trozos.push({ t: c, m: marcado[i] });
  });
  return (
    <>
      {trozos.map((t, i) =>
        t.m ? (
          <mark key={i} className="bg-transparent font-semibold text-t1">
            {t.t}
          </mark>
        ) : (
          <Fragment key={i}>{t.t}</Fragment>
        ),
      )}
    </>
  );
}

// ---------- Visual de fila ----------

const ICONO_ACCION = {
  jornada: IconoJornada,
  tendencias: IconoTendencias,
  seguimiento: IconoSeguimiento,
  banca: IconoBanca,
  buscar: IconoBuscar,
  sistema: IconoSistema,
  oscuro: IconoLuna,
  claro: IconoSol,
  lateral: IconoPanelLateral,
} as const;

function VisualFila({ v }: { v: VisualComando }) {
  if (v.tipo === "jugador") return <Avatar nombre={v.nombre} url={v.foto_url} id={v.id} size={32} />;
  if (v.tipo === "equipo") return <Escudo nombre={v.nombre} id={v.id} url={v.escudo_url} size={32} />;
  if (v.tipo === "partido") {
    return (
      <span aria-hidden="true" className="relative inline-flex size-8 shrink-0">
        <span className="absolute top-0 left-0">
          <Escudo nombre={v.local.nombre} id={v.local.id} url={v.local.escudo_url} size={20} />
        </span>
        <span className="absolute right-0 bottom-0 rounded-full ring-2 ring-s2">
          <Escudo nombre={v.visitante.nombre} id={v.visitante.id} url={v.visitante.escudo_url} size={20} />
        </span>
      </span>
    );
  }
  const Icono = v.tipo === "arbitro" ? IconoSilbato : ICONO_ACCION[v.icono];
  return (
    <span
      aria-hidden="true"
      className={cx(
        "inline-flex size-8 shrink-0 items-center justify-center border border-line bg-s3 text-t2",
        v.tipo === "arbitro" ? "rounded-full" : "rounded-ctl",
      )}
    >
      <Icono width={16} height={16} />
    </span>
  );
}

// ---------- Construcción de items ----------

function detallePartido(p: PartidoBusqueda, hoy: string): { detalle: string; lateral: string } {
  const dia = fechaMadrid(p.fecha_utc);
  const cuando = dia === hoy ? "Hoy" : formatFechaCorta(p.fecha_utc);
  if (p.estado === "en_juego") return { detalle: `${p.liga} · En juego`, lateral: "En juego" };
  if (p.estado === "finalizado") return { detalle: `${p.liga} · ${cuando} · Final`, lateral: `${p.goles_local ?? "–"}–${p.goles_visitante ?? "–"}` };
  if (p.estado === "aplazado") return { detalle: `${p.liga} · ${cuando} · Aplazado`, lateral: "Aplazado" };
  return { detalle: `${p.liga} · ${cuando}`, lateral: formatHora(p.fecha_utc) };
}

function itemsDeResultados(r: ResultadosBusqueda): Item[] {
  // «Hoy» sólo se calcula si hay partidos (nunca durante el prerender: sin consulta no hay datos).
  const hoy = r.partidos.length ? fechaMadrid(new Date()) : "";
  return [
    ...r.jugadores.map<Item>((j) => ({
      clave: `jugador-${j.id}`,
      grupo: "Jugadores",
      titulo: j.nombre,
      detalle: [j.equipo?.nombre, j.posicion ? NOMBRE_POSICION[j.posicion] : null, j.liga].filter(Boolean).join(" · "),
      href: `/jugador/${j.id}`,
      visual: { tipo: "jugador", id: j.id, nombre: j.nombre, foto_url: j.foto_url },
      recordar: true,
    })),
    ...r.equipos.map<Item>((e) => ({
      clave: `equipo-${e.id}`,
      grupo: "Equipos",
      titulo: e.nombre,
      detalle: e.liga ?? "Equipo",
      href: `/equipo/${e.id}`,
      visual: { tipo: "equipo", id: e.id, nombre: e.nombre, escudo_url: e.escudo_url },
      recordar: true,
    })),
    ...r.partidos.map<Item>((p) => {
      const d = detallePartido(p, hoy);
      return {
        clave: `partido-${p.id}`,
        grupo: "Partidos",
        titulo: `${p.local.nombre} – ${p.visitante.nombre}`,
        detalle: d.detalle,
        lateral: d.lateral,
        href: `/partido/${p.id}`,
        visual: { tipo: "partido", local: p.local, visitante: p.visitante },
        recordar: true,
      };
    }),
    ...r.arbitros.map<Item>((a) => ({
      clave: `arbitro-${a.id}`,
      grupo: "Árbitros",
      titulo: a.nombre,
      detalle: ["Árbitro", a.liga, `${a.partidos} ${a.partidos === 1 ? "partido" : "partidos"} recientes`].filter(Boolean).join(" · "),
      href: `/arbitro/${a.id}`,
      visual: { tipo: "arbitro" },
      recordar: true,
    })),
  ];
}

function suscribirAncho(f: () => void) {
  const mq = window.matchMedia("(min-width: 1024px)");
  mq.addEventListener("change", f);
  return () => mq.removeEventListener("change", f);
}

function useAcciones(): Item[] {
  const { pref } = useTema();
  const plegada = useLateralPlegada();
  const escritorio = useSyncExternalStore(
    suscribirAncho,
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => false,
  );
  return useMemo(() => {
    const ir = (clave: string, titulo: string, href: string, icono: "jornada" | "tendencias" | "seguimiento" | "banca", tecla: string, detalle: string): Item => ({
      clave,
      grupo: "Acciones",
      titulo,
      detalle,
      href,
      visual: { tipo: "accion", icono },
      atajo: ["G", tecla],
    });
    const temas = (["oscuro", "claro", "sistema"] as const)
      .filter((t) => t !== pref)
      .map<Item>((t) => ({
        clave: `tema-${t}`,
        grupo: "Acciones",
        titulo: t === "sistema" ? "Usar el tema del sistema" : `Cambiar a tema ${NOMBRE_TEMA[t].toLowerCase()}`,
        detalle: `Cambiar tema · ahora: ${NOMBRE_TEMA[pref]}`,
        visual: { tipo: "accion", icono: t },
        ejecutar: () => cambiarTema(t),
      }));
    const lateral: Item[] = escritorio
      ? [
          {
            clave: "lateral",
            grupo: "Acciones",
            titulo: plegada ? "Desplegar barra lateral" : "Plegar barra lateral",
            detalle: "Barra de navegación compacta",
            visual: { tipo: "accion", icono: "lateral" },
            ejecutar: () => cambiarLateral(!plegada),
            atajo: ["["],
          },
        ]
      : [];
    return [
      ir("ir-jornada", "Ir a Jornada", "/", "jornada", "J", "Partidos de hoy y próximos días"),
      ir("ir-tendencias", "Ir a Tendencias", "/tendencias", "tendencias", "T", "Props de jugadores y equipos"),
      ir("ir-seguimiento", "Ir a Seguimiento", "/seguimiento", "seguimiento", "S", "Tus líneas seguidas"),
      ir("ir-banca", "Ir a Banca", "/seguimiento/banca", "banca", "B", "Bank, unidad y reglas de stake"),
      ...temas,
      ...lateral,
    ];
  }, [pref, plegada, escritorio]);
}

// ---------- Búsqueda remota ----------

const cacheRemota = new Map<string, ResultadosBusqueda>();

function useBusqueda(q: string) {
  const term = normalizar(q);
  const [estado, setEstado] = useState<{ term: string; datos: ResultadosBusqueda; error: boolean }>({
    term: "",
    datos: RESULTADOS_VACIOS,
    error: false,
  });
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    if (term.length < 2 || cacheRemota.has(term)) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/buscar?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const datos = (await res.json()) as ResultadosBusqueda;
        cacheRemota.set(term, datos);
        if (cacheRemota.size > 60) cacheRemota.delete(cacheRemota.keys().next().value as string);
        setEstado({ term, datos, error: false });
      } catch (e) {
        if ((e as Error).name !== "AbortError") setEstado({ term, datos: RESULTADOS_VACIOS, error: true });
      }
    }, 120);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [term, intento]);

  const enCache = cacheRemota.get(term);
  if (term.length < 2) return { datos: RESULTADOS_VACIOS, cargando: false, error: false, reintentar: () => {} };
  if (enCache) return { datos: enCache, cargando: false, error: false, reintentar: () => {} };
  const actual = estado.term === term;
  return {
    datos: RESULTADOS_VACIOS,
    cargando: !actual || (!estado.error && actual),
    error: actual && estado.error,
    reintentar: () => setIntento((i) => i + 1),
  };
}

// ---------- Componente ----------

export interface PropsPanelComandos {
  modo: "modal" | "pagina";
  /** Cerrar el modal (Esc / Cancelar / tras navegar). */
  onCerrar?: () => void;
  autoFocus?: boolean;
}

export function PanelComandos({ modo, onCerrar, autoFocus = true }: PropsPanelComandos) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState("");
  const [activa, setActiva] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const recientes = useRecientes();
  const acciones = useAcciones();
  const { datos, cargando, error, reintentar } = useBusqueda(q);
  const term = q.trim();

  const items = useMemo<Item[]>(() => {
    if (!term) {
      const rec = recientes.map<Item>((r) => ({ ...r, grupo: "Recientes", recordar: true }));
      return [...rec, ...acciones];
    }
    return [...itemsDeResultados(datos), ...acciones.filter((a) => coincide(`${a.titulo} ${a.detalle}`, term))];
  }, [term, recientes, acciones, datos]);

  const indice = Math.min(activa, Math.max(0, items.length - 1));

  // La fila activa siempre visible al moverse con el teclado.
  useEffect(() => {
    document.getElementById(`${id}-op-${indice}`)?.scrollIntoView({ block: "nearest" });
  }, [indice, id]);

  const abrir = useCallback(
    (it: Item, nuevaPestana = false) => {
      if (it.ejecutar) {
        it.ejecutar();
        onCerrar?.();
        return;
      }
      if (!it.href) return;
      if (it.recordar) {
        registrarReciente({ clave: it.clave, titulo: it.titulo, detalle: it.detalle, href: it.href, visual: it.visual });
      }
      if (nuevaPestana) {
        window.open(it.href, "_blank", "noopener");
        return;
      }
      onCerrar?.();
      setQ("");
      router.push(it.href);
    },
    [onCerrar, router],
  );

  function teclado(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiva((a) => (items.length ? (Math.min(a, items.length - 1) + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiva((a) => (items.length ? (Math.min(a, items.length - 1) - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      const it = items[indice];
      if (!it) return;
      e.preventDefault();
      abrir(it, e.metaKey || e.ctrlKey);
    } else if (e.key === "Escape" && modo === "modal") {
      // En type="search" Chrome se come el Esc (borra el texto) y el <dialog> no recibe «cancel».
      e.preventDefault();
      onCerrar?.();
    }
  }

  const grupos = ORDEN_GRUPOS.map((g) => ({ g, its: items.filter((i) => i.grupo === g) })).filter((x) => x.its.length);
  const sinResultados = term.length >= 2 && !cargando && !error && !items.some((i) => i.grupo !== "Acciones");
  const listaId = `${id}-lista`;
  const esModal = modo === "modal";

  let n = -1;
  return (
    <div className={cx("flex min-h-0 flex-col", esModal && "flex-1")}>
      {/* Campo */}
      <div className={cx("flex shrink-0 items-center gap-2", esModal ? "h-14 border-b border-line px-4" : "")}>
        <div
          className={cx(
            "flex min-w-0 flex-1 items-center gap-3 text-t3",
            !esModal &&
              "h-12 rounded-ctl border border-line-2 bg-s1 px-3.5 shadow-xs focus-within:border-pos focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus",
          )}
        >
          <IconoBuscar width={18} height={18} className="shrink-0" />
          <label htmlFor={`${id}-input`} className="sr-only">
            Buscar jugador, equipo, partido o árbitro
          </label>
          <input
            ref={input}
            id={`${id}-input`}
            type="search"
            role="combobox"
            aria-expanded="true"
            aria-controls={listaId}
            aria-autocomplete="list"
            aria-activedescendant={items.length ? `${id}-op-${indice}` : undefined}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            autoFocus={autoFocus}
            placeholder="Buscar jugador, equipo, partido…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setActiva(0);
            }}
            onKeyDown={teclado}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-t1 placeholder:text-t3 focus:outline-none focus-visible:outline-none lg:text-[15px]"
          />
          {q ? (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => {
                setQ("");
                input.current?.focus();
              }}
              className="-mr-1.5 flex size-9 shrink-0 items-center justify-center rounded-full text-t3 transition-colors hover:bg-s3 hover:text-t1"
            >
              <IconoCerrar width={16} height={16} />
            </button>
          ) : null}
        </div>
        {esModal ? (
          <>
            <button
              type="button"
              onClick={onCerrar}
              className="-mr-2 h-10 shrink-0 rounded-ctl px-2 text-body font-medium text-t2 hover:text-t1 lg:hidden"
            >
              Cancelar
            </button>
            <span className="hidden lg:inline-flex">
              <Kbd>Esc</Kbd>
            </span>
          </>
        ) : null}
      </div>

      {/* Resultados */}
      <div
        ref={lista}
        className={cx("min-h-0 overflow-y-auto overscroll-contain", esModal ? "flex-1 px-2 py-2" : "mt-4")}
      >
        <div id={listaId} role="listbox" aria-label="Resultados" className={cx(!esModal && "overflow-hidden rounded-panel border border-line bg-s1 p-2")}>
          {grupos.map(({ g, its }) => (
            <div key={g} role="group" aria-labelledby={`${id}-g-${g}`} className="pb-1">
              <div id={`${id}-g-${g}`} className="flex items-center justify-between px-2.5 pt-2.5 pb-1.5 text-label text-t3">
                <span className="inline-flex items-center gap-1.5">
                  {g === "Recientes" ? <IconoRecientes width={13} height={13} aria-hidden="true" /> : null}
                  {TITULO_GRUPO[g]}
                </span>
                {g === "Recientes" ? (
                  <button
                    type="button"
                    tabIndex={-1}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => borrarRecientes()}
                    className="normal-case tracking-normal text-t3 hover:text-t1"
                  >
                    Borrar
                  </button>
                ) : null}
              </div>
              {its.map((it) => {
                n++;
                const i = n;
                const sel = i === indice;
                return (
                  <div
                    key={it.clave}
                    id={`${id}-op-${i}`}
                    role="option"
                    aria-selected={sel}
                    onMouseMove={() => {
                      if (!sel) setActiva(i);
                    }}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={(e) => abrir(it, e.metaKey || e.ctrlKey)}
                    onAuxClick={(e) => {
                      if (e.button === 1) abrir(it, true);
                    }}
                    className={cx(
                      "flex min-h-13 cursor-pointer items-center gap-3 rounded-ctl px-2.5 py-2 transition-colors duration-75 lg:min-h-12",
                      sel ? "bg-s3" : "",
                    )}
                  >
                    <VisualFila v={it.visual} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-body font-medium text-t1">
                        {term && it.grupo !== "Acciones" ? <Resaltado texto={it.titulo} consulta={term} /> : it.titulo}
                      </div>
                      {it.detalle ? <div className="truncate text-small text-t3">{it.detalle}</div> : null}
                    </div>
                    {it.lateral ? <span className="shrink-0 text-small text-t2 tabular-nums">{it.lateral}</span> : null}
                    {it.atajo ? (
                      <span className="hidden shrink-0 items-center gap-1 lg:inline-flex" aria-hidden="true">
                        {it.atajo.map((k) => (
                          <Kbd key={k}>{k}</Kbd>
                        ))}
                      </span>
                    ) : null}
                    <span aria-hidden="true" className={cx("hidden shrink-0 lg:inline-flex", sel ? "visible" : "invisible")}>
                      <Kbd>↵</Kbd>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}

          {term.length >= 2 && cargando ? (
            <div role="status" aria-label="Buscando" className="space-y-1 px-2.5 py-2">
              <span className="sr-only">Buscando…</span>
              {[0, 1, 2].map((k) => (
                <div key={k} className="flex items-center gap-3 py-2">
                  <Skeleton forma="circulo" className="size-8" />
                  <div className="flex-1 space-y-2">
                    <Skeleton forma="linea" className="w-1/3" />
                    <Skeleton forma="linea" className="h-2.5 w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : null}
          {error ? (
            <div role="alert" className="flex items-center justify-between gap-3 px-2.5 py-3 text-small text-t2">
              <span>No se pudo completar la búsqueda.</span>
              <button type="button" onClick={reintentar} className="font-semibold text-t1 underline-offset-2 hover:underline">
                Reintentar
              </button>
            </div>
          ) : null}
          {sinResultados ? (
            <div role="status" className="px-2.5 pt-4 pb-3 text-center">
              <p className="text-body text-t1">Sin resultados para «{term}»</p>
              <p className="mt-0.5 text-small text-t3">Prueba con el apellido, el nombre del equipo o del árbitro.</p>
            </div>
          ) : null}
          {term.length === 1 ? <p className="px-2.5 pt-1 pb-2 text-small text-t3">Escribe al menos 2 letras. No hace falta poner acentos.</p> : null}
        </div>
      </div>

      {esModal ? (
        <div className="hidden shrink-0 items-center gap-4 border-t border-line px-4 py-2.5 text-small text-t3 lg:flex">
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> moverse
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>↵</Kbd> abrir
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Kbd>{esMac() ? "⌘" : "Ctrl"}</Kbd>
            <Kbd>↵</Kbd> pestaña nueva
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <Kbd>Esc</Kbd> cerrar
          </span>
        </div>
      ) : null}
    </div>
  );
}

export function esMac(): boolean {
  return typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
}

