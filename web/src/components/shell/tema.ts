"use client";

/** Estado de tema y barra lateral (cliente). Fuente de verdad: atributos de <html> + localStorage. */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { CLAVE_LATERAL, CLAVE_TEMA, COLOR_BARRA, TEMA_POR_DEFECTO, type PreferenciaTema } from "./preferenciasShell";

const oyentes = new Set<() => void>();
const emitir = () => oyentes.forEach((f) => f());

function esPref(v: unknown): v is PreferenciaTema {
  return v === "sistema" || v === "oscuro" || v === "claro";
}

function leerPref(): PreferenciaTema {
  const v = document.documentElement.getAttribute("data-tema-pref");
  return esPref(v) ? v : TEMA_POR_DEFECTO;
}

function resolver(p: PreferenciaTema): "oscuro" | "claro" {
  if (p !== "sistema") return p;
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "oscuro";
}

function aplicar(p: PreferenciaTema) {
  const d = document.documentElement;
  const t = resolver(p);
  // Sin transiciones durante el cambio de tema (evita recoloreos escalonados).
  d.classList.add("sin-transiciones");
  d.setAttribute("data-tema", t);
  d.setAttribute("data-tema-pref", p);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", COLOR_BARRA[t]));
  requestAnimationFrame(() => d.classList.remove("sin-transiciones"));
  emitir();
}

export function cambiarTema(p: PreferenciaTema) {
  try {
    localStorage.setItem(CLAVE_TEMA, p);
  } catch {
    /* modo privado: se aplica sólo en esta visita */
  }
  aplicar(p);
}

const ORDEN: PreferenciaTema[] = ["sistema", "oscuro", "claro"];
export function siguienteTema(p: PreferenciaTema): PreferenciaTema {
  return ORDEN[(ORDEN.indexOf(p) + 1) % ORDEN.length];
}

export const NOMBRE_TEMA: Record<PreferenciaTema, string> = { sistema: "Sistema", oscuro: "Oscuro", claro: "Claro" };

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => oyentes.delete(f);
}

export function useTema() {
  const pref = useSyncExternalStore(suscribir, leerPref, () => TEMA_POR_DEFECTO);
  const cambiar = useCallback((p: PreferenciaTema) => cambiarTema(p), []);
  return { pref, cambiar, ciclar: useCallback(() => cambiarTema(siguienteTema(leerPref())), []) };
}

/** Sincroniza con el sistema (pref «sistema») y con otras pestañas. Montar una vez. */
export function useSincronizarTema() {
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const alCambiarSistema = () => {
      if (leerPref() === "sistema") aplicar("sistema");
    };
    const alCambiarOtraPestana = (e: StorageEvent) => {
      if (e.key === CLAVE_TEMA) aplicar(esPref(e.newValue) ? e.newValue : TEMA_POR_DEFECTO);
      if (e.key === CLAVE_LATERAL) aplicarLateral(e.newValue === "plegada");
    };
    mq.addEventListener("change", alCambiarSistema);
    window.addEventListener("storage", alCambiarOtraPestana);
    return () => {
      mq.removeEventListener("change", alCambiarSistema);
      window.removeEventListener("storage", alCambiarOtraPestana);
    };
  }, []);
}

// ---------- Barra lateral plegada ----------

function leerLateral(): boolean {
  return document.documentElement.getAttribute("data-lateral") === "plegada";
}

function aplicarLateral(plegada: boolean) {
  const d = document.documentElement;
  if (plegada) d.setAttribute("data-lateral", "plegada");
  else d.removeAttribute("data-lateral");
  emitir();
}

export function cambiarLateral(plegada: boolean) {
  try {
    if (plegada) localStorage.setItem(CLAVE_LATERAL, "plegada");
    else localStorage.removeItem(CLAVE_LATERAL);
  } catch {
    /* sin almacenamiento */
  }
  aplicarLateral(plegada);
}

export function useLateralPlegada() {
  return useSyncExternalStore(suscribir, leerLateral, () => false);
}
