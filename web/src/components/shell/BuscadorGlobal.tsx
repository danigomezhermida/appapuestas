"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { IconoBuscar, IconoCerrar } from "@/components/ui/Iconos";
import { cx, Escudo } from "@/components/ui/basicos";
import type { ResultadoBusquedaApi } from "@/lib/busqueda";

const ETIQUETA_POS: Record<string, string> = { POR: "Portero", DEF: "Defensa", MED: "Centrocampista", DEL: "Delantero" };

interface Opcion {
  href: string;
  titulo: string;
  detalle: string;
  tipo: "jugador" | "equipo";
  id: number;
  escudo: { nombre: string; id: number };
}

function aOpciones(r: ResultadoBusquedaApi): Opcion[] {
  return [
    ...r.jugadores.map((j) => ({
      href: `/jugador/${j.id}`,
      titulo: j.nombre,
      detalle: [j.posicion ? ETIQUETA_POS[j.posicion] : null, j.equipo, j.liga].filter(Boolean).join(" · "),
      tipo: "jugador" as const,
      id: j.id,
      escudo: { nombre: j.equipo ?? j.nombre, id: j.equipo_id ?? j.id },
    })),
    ...r.equipos.map((e) => ({
      href: `/equipo/${e.id}`,
      titulo: e.nombre,
      detalle: e.liga ?? "",
      tipo: "equipo" as const,
      id: e.id,
      escudo: { nombre: e.nombre, id: e.id },
    })),
  ];
}

/**
 * Buscador global de jugadores y equipos con desplegable accesible (combobox ARIA):
 * ↑/↓ para moverse, Enter para abrir, Escape para cerrar.
 */
export function BuscadorGlobal({ autoFocus = false, grande = false }: { autoFocus?: boolean; grande?: boolean }) {
  const router = useRouter();
  const id = useId();
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(false);
  const [opciones, setOpciones] = useState<Opcion[]>([]);
  const [activa, setActiva] = useState(-1);
  const raiz = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      setCargando(true);
      setError(false);
      try {
        const res = await fetch(`/api/buscar?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const datos = (await res.json()) as ResultadoBusquedaApi;
        setOpciones(aOpciones(datos));
        setActiva(-1);
      } catch (e) {
        if ((e as Error).name !== "AbortError") setError(true);
      } finally {
        if (!ctrl.signal.aborted) setCargando(false);
      }
    }, 180);
    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [q]);

  useEffect(() => {
    function fuera(e: MouseEvent) {
      if (raiz.current && !raiz.current.contains(e.target as Node)) setAbierto(false);
    }
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  // atajo "/" para enfocar el buscador
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && t && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) && !t.isContentEditable) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, []);

  const ir = useCallback(
    (o: Opcion) => {
      setAbierto(false);
      setQ("");
      // El foco no se queda en el buscador: el lector de pantalla entra en el contenido de la
      // nueva página y '/' o cualquier tecla no vuelven a escribir en la caja.
      input.current?.blur();
      document.getElementById("contenido")?.focus({ preventScroll: true });
      router.push(o.href);
    },
    [router],
  );

  // Mantiene visible la opción activa al moverse con ↑/↓ (la lista tiene scroll propio).
  useEffect(() => {
    if (activa < 0) return;
    document.getElementById(`${id}-op-${activa}`)?.scrollIntoView({ block: "nearest" });
  }, [activa, id]);

  const termino = q.trim();
  const visibles = termino.length >= 2 ? opciones : [];
  const mostrar = abierto && termino.length >= 2;
  const listaId = `${id}-lista`;

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setAbierto(true);
      setActiva((a) => Math.min(visibles.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiva((a) => Math.max(-1, a - 1));
    } else if (e.key === "Enter") {
      const o = visibles[activa >= 0 ? activa : 0];
      if (o) {
        e.preventDefault();
        ir(o);
      }
    } else if (e.key === "Escape") {
      setAbierto(false);
      input.current?.blur();
    }
  }

  const jugadores = visibles.filter((o) => o.tipo === "jugador");
  const equipos = visibles.filter((o) => o.tipo === "equipo");

  function fila(o: Opcion) {
    const i = visibles.indexOf(o);
    return (
      <li key={`${o.tipo}-${o.id}`} id={`${id}-op-${i}`} role="option" aria-selected={i === activa}>
        <Link
          href={o.href}
          onClick={(e) => {
            e.preventDefault();
            ir(o);
          }}
          onMouseEnter={() => setActiva(i)}
          className={cx(
            "flex min-h-11 items-center gap-3 px-3 py-2 text-sm transition-colors duration-100",
            i === activa ? "bg-superficie-3" : "hover:bg-superficie-2",
          )}
        >
          <Escudo nombre={o.escudo.nombre} id={o.escudo.id} size={26} />
          <span className="min-w-0">
            <span className="block truncate font-medium text-texto">{o.titulo}</span>
            {o.detalle ? <span className="block truncate text-xs text-texto-3">{o.detalle}</span> : null}
          </span>
        </Link>
      </li>
    );
  }

  return (
    <div ref={raiz} className="relative w-full">
      <label htmlFor={`${id}-input`} className="sr-only">
        Buscar jugadores o equipos
      </label>
      <div
        className={cx(
          "flex items-center gap-2 rounded-lg border border-borde bg-superficie-2 px-3 text-texto-3 transition-colors duration-150 focus-within:border-acento/60 focus-within:bg-superficie-3 focus-within:ring-2 focus-within:ring-acento/40",
          grande ? "h-12" : "h-11 lg:h-10",
        )}
      >
        <IconoBuscar className="shrink-0" />
        <input
          ref={input}
          id={`${id}-input`}
          type="search"
          role="combobox"
          aria-expanded={mostrar}
          aria-controls={listaId}
          aria-autocomplete="list"
          aria-activedescendant={activa >= 0 ? `${id}-op-${activa}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="Buscar jugador o equipo…"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onKeyDown={onKeyDown}
          className="h-full w-full min-w-0 bg-transparent text-base lg:text-sm text-texto placeholder:text-texto-3 focus:outline-none focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {q ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            onClick={() => {
              setQ("");
              setOpciones([]);
              input.current?.focus();
            }}
            className="-mr-2 flex size-10 shrink-0 items-center justify-center rounded text-texto-3 hover:text-texto"
          >
            <IconoCerrar width={16} height={16} />
          </button>
        ) : (
          <kbd className="hidden rounded border border-borde-fuerte px-1.5 text-[11px] text-texto-3 sm:inline">/</kbd>
        )}
      </div>

      {mostrar ? (
        <div className="absolute inset-x-0 top-full z-50 mt-1.5 max-h-[70vh] overflow-y-auto rounded-xl border border-borde-fuerte bg-superficie shadow-2xl shadow-black/50">
          <ul id={listaId} role="listbox" aria-label="Resultados de búsqueda" className="py-1">
            {jugadores.length ? (
              <li role="presentation" className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-texto-3 uppercase">
                Jugadores
              </li>
            ) : null}
            {jugadores.map(fila)}
            {equipos.length ? (
              <li role="presentation" className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-texto-3 uppercase">
                Equipos
              </li>
            ) : null}
            {equipos.map(fila)}
          </ul>
          {!visibles.length ? (
            <p className="px-3 py-3 text-sm text-texto-2" role="status">
              {cargando ? "Buscando…" : error ? "No se pudo buscar. Inténtalo de nuevo." : `Sin resultados para «${termino}».`}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
