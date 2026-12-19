"use client";

/** Apertura de la Command Bar (desde cualquier componente) y «Recientes» en localStorage. */
import { useSyncExternalStore } from "react";

// ---------- Apertura ----------

let abierta = false;
const oyentes = new Set<() => void>();
const emitir = () => oyentes.forEach((f) => f());
function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function abrirComandos() {
  if (abierta) return;
  abierta = true;
  emitir();
}
export function cerrarComandos() {
  if (!abierta) return;
  abierta = false;
  emitir();
}
export function alternarComandos() {
  abierta = !abierta;
  emitir();
}
export function useComandosAbierta(): boolean {
  return useSyncExternalStore(
    suscribir,
    () => abierta,
    () => false,
  );
}

// ---------- Recientes ----------

export type VisualComando =
  | { tipo: "jugador"; id: number; nombre: string; foto_url: string | null }
  | { tipo: "equipo"; id: number; nombre: string; escudo_url: string | null }
  | {
      tipo: "partido";
      local: { id: number; nombre: string; escudo_url: string | null };
      visitante: { id: number; nombre: string; escudo_url: string | null };
    }
  | { tipo: "arbitro" }
  | { tipo: "accion"; icono: "jornada" | "tendencias" | "seguimiento" | "banca" | "buscar" | "sistema" | "oscuro" | "claro" | "lateral" };

export interface Reciente {
  clave: string;
  titulo: string;
  detalle: string;
  href: string;
  visual: VisualComando;
}

const CLAVE = "futbol-valor:recientes";
const MAX = 5;
const VACIOS: Reciente[] = [];
let cache: { raw: string | null; lista: Reciente[] } = { raw: null, lista: VACIOS };

function leer(): Reciente[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(CLAVE);
  } catch {
    return VACIOS;
  }
  if (raw === cache.raw) return cache.lista;
  let lista: Reciente[] = VACIOS;
  try {
    const v = raw ? (JSON.parse(raw) as unknown) : [];
    if (Array.isArray(v)) {
      lista = v
        .filter((x): x is Reciente => !!x && typeof x === "object" && typeof x.clave === "string" && typeof x.href === "string" && x.href.startsWith("/"))
        .slice(0, MAX);
    }
  } catch {
    lista = VACIOS;
  }
  cache = { raw, lista };
  return lista;
}

const oyentesRec = new Set<() => void>();
function suscribirRec(f: () => void) {
  oyentesRec.add(f);
  const alAlmacen = (e: StorageEvent) => {
    if (e.key === CLAVE) f();
  };
  window.addEventListener("storage", alAlmacen);
  return () => {
    oyentesRec.delete(f);
    window.removeEventListener("storage", alAlmacen);
  };
}

export function registrarReciente(r: Reciente) {
  const lista = [r, ...leer().filter((x) => x.clave !== r.clave)].slice(0, MAX);
  try {
    localStorage.setItem(CLAVE, JSON.stringify(lista));
  } catch {
    /* sin almacenamiento */
  }
  oyentesRec.forEach((f) => f());
}

export function borrarRecientes() {
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* sin almacenamiento */
  }
  oyentesRec.forEach((f) => f());
}

export function useRecientes(): Reciente[] {
  return useSyncExternalStore(suscribirRec, leer, () => VACIOS);
}
