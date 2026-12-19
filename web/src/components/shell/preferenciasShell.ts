/**
 * Preferencias del shell guardadas en localStorage y aplicadas ANTES del primer pintado
 * (script en línea en <head>): tema y barra lateral plegada. Sin parpadeo.
 *
 *  · <html data-tema="oscuro|claro">   tema resuelto (los tokens CSS cuelgan de aquí)
 *  · <html data-tema-pref="sistema|oscuro|claro">   preferencia elegida (icono del conmutador)
 *  · <html data-lateral="plegada">     barra lateral en carril de 64 px (PC)
 */
export const CLAVE_TEMA = "futbol-valor:tema";
export const CLAVE_LATERAL = "futbol-valor:lateral";

export type PreferenciaTema = "sistema" | "oscuro" | "claro";
export const TEMA_POR_DEFECTO: PreferenciaTema = "oscuro";

/** Color de la barra del navegador (theme-color) = lienzo --c-bg de cada tema. */
export const COLOR_BARRA = { oscuro: "#0a0c0f", claro: "#f3f4f6" } as const;

/** Script en línea (sin dependencias) que fija los atributos de <html> antes de pintar. */
export const SCRIPT_INICIAL = `(function(){try{var d=document.documentElement,s=localStorage,p=s.getItem(${JSON.stringify(CLAVE_TEMA)});if(p!=="sistema"&&p!=="oscuro"&&p!=="claro")p=${JSON.stringify(TEMA_POR_DEFECTO)};var t=p==="sistema"?(matchMedia("(prefers-color-scheme: light)").matches?"claro":"oscuro"):p;d.setAttribute("data-tema",t);d.setAttribute("data-tema-pref",p);var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="claro"?${JSON.stringify(COLOR_BARRA.claro)}:${JSON.stringify(COLOR_BARRA.oscuro)});if(s.getItem(${JSON.stringify(CLAVE_LATERAL)})==="plegada")d.setAttribute("data-lateral","plegada")}catch(e){}})();`;
