/**
 * QA de la build de producción con Playwright (Chromium ya instalado en la máquina).
 *   npm run build && npx next start -p 3300 &
 *   node scripts/qa-e2e.mjs http://localhost:3300
 *
 * Para cada ruta, a 390×844 (móvil) y 1440×900 (escritorio):
 *  · captura a página completa en .screenshots/qa-<ruta>-<vista>.png
 *  · errores/avisos de consola (incluidos los de hidratación) y excepciones no capturadas
 *  · desbordamiento horizontal
 *  · axe-core (WCAG 2.1 A/AA: contraste, nombres accesibles, etc.)
 *  · foco visible: recorre con Tab y comprueba que cada elemento enfocado tiene contorno
 * Además verifica la PWA: manifiesto, service worker registrado, precaché y modo sin conexión.
 * Sale con código 1 si algo falla.
 */
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.argv[2] ?? "http://localhost:3300";
const RAIZ = path.resolve(import.meta.dirname, "..");
const DIR = path.join(RAIZ, ".screenshots");
const AXE = await readFile(require.resolve("axe-core/axe.min.js"), "utf8");

const VISTAS = [
  { nombre: "movil", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  { nombre: "escritorio", viewport: { width: 1440, height: 900 } },
];

const hoy = new Date();
const manana = new Date(hoy.getTime() + 86_400_000).toISOString().slice(0, 10);

/** [ruta, estado HTTP esperado, texto que debe aparecer] */
const RUTAS = [
  ["/", 200, "Jornada"],
  [`/?fecha=${manana}`, 200, "Jornada"],
  ["/tendencias", 200, "Tendencias"],
  ["/tendencias?vista=equipos", 200, "Tendencias"],
  ["/buscar", 200, "Buscar"],
  ["/jugador/10712", 200, "Próximo partido"],
  ["/equipo/107", 200, "Mercados de equipo"],
  ["/partido/101601", 200, "Equipos"],
  ["/partido/101601?tab=jugadores", 200, "Jugadores"],
  ["/partido/101501?tab=arbitro", 200, "Árbitro"],
  ["/arbitro/113", 200, "Partidos pitados"],
  ["/seguimiento", 200, "Mis líneas seguidas"],
  ["/seguimiento/banca", 200, "Mi Banca y Reglas"],
  ["/offline", 200, "Sin conexión"],
  ["/privacidad", 200, "Privacidad y aviso legal"],
  ["/jugador/999999", 404, "Jugador no encontrado"],
  ["/equipo/999999", 404, "Equipo no encontrado"],
  ["/arbitro/999999", 404, "Árbitro no encontrado"],
  ["/partido/999999999", 404, "Partido no encontrado"],
  ["/partido/abc", 404, "Partido no encontrado"],
  ["/cuenta", 404, "Página no encontrada"], // oculta en modo demo
  ["/no-existe", 404, "Página no encontrada"],
];

/** Líneas de ejemplo en localStorage para que /seguimiento no salga vacío. */
const t = new Date().toISOString();
const SEMILLA = {
  "futbol-valor:lineas": JSON.stringify({
    v: 1,
    datos: [
      {
        client_id: "qa-1",
        modo: "partido",
        partido_id: 101601,
        tipo_objetivo: "partido",
        jugador_id: null,
        equipo_id: null,
        mercado: "goles_total",
        linea: 2.5,
        lado: "mas",
        p_modelo: 0.56,
        cuota_manual: 1.95,
        ev_calculado: 0.092,
        stake_u: 0.75,
        stake_eur: 7.5,
        nota: "QA",
        estado: "pendiente",
        valor_real: null,
        resuelta_en: null,
        creado_en: t,
        actualizado_en: t,
        contexto: null,
      },
      {
        client_id: "qa-2",
        modo: "radar",
        partido_id: null,
        tipo_objetivo: "jugador",
        jugador_id: 10712,
        equipo_id: null,
        mercado: "remates",
        linea: 1.5,
        lado: "mas",
        p_modelo: 0.5,
        cuota_manual: null,
        ev_calculado: null,
        stake_u: null,
        stake_eur: null,
        nota: null,
        estado: "pendiente",
        valor_real: null,
        resuelta_en: null,
        creado_en: t,
        actualizado_en: t,
        contexto: { titulo: "Jugador QA · Remates · Más de 1,5", subtitulo: "Radar fijo" },
      },
    ],
  }),
};

const fallos = [];
const avisos = [];
function fallo(msg) {
  fallos.push(msg);
  console.log(`  ✗ ${msg}`);
}

function slug(ruta) {
  return ruta.replace(/^\//, "").replace(/[/?=&]+/g, "_").replace(/_+$/, "") || "jornada";
}

async function revisarFoco(page) {
  const sinFoco = [];
  await page.evaluate(() => document.activeElement instanceof HTMLElement && document.activeElement.blur());
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("Tab");
    // Foco visible = contorno/sombra propios o un cambio de estilo (borde, anillo, fondo) en el
    // propio elemento o en sus dos ancestros al enfocar (patrón focus-within de los campos).
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body || !(el instanceof HTMLElement)) return null;
      const cadena = [el, el.parentElement, el.parentElement?.parentElement].filter(Boolean);
      const firma = () =>
        cadena.map((n) => {
          const cs = getComputedStyle(n);
          return [cs.outlineStyle, cs.outlineWidth, cs.outlineColor, cs.boxShadow, cs.borderColor, cs.backgroundColor].join("|");
        });
      const cs = getComputedStyle(el);
      const propio = (cs.outlineStyle !== "none" && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== "none");
      const conFoco = firma();
      el.blur();
      const sinFoco = firma();
      el.focus({ preventScroll: true });
      const cambia = conFoco.some((f, i) => f !== sinFoco[i]);
      const visible = el.getBoundingClientRect().width > 0;
      return { ok: propio || cambia, visible, desc: `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""} «${(el.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 30)}»` };
    });
    if (info && info.visible && !info.ok) sinFoco.push(info.desc);
  }
  return sinFoco;
}

const navegador = await chromium.launch();
await mkdir(DIR, { recursive: true });

for (const vista of VISTAS) {
  console.log(`\n== ${vista.nombre} ${vista.viewport.width}×${vista.viewport.height}`);
  const ctx = await navegador.newContext({ ...vista, locale: "es-ES", timezoneId: "Europe/Madrid", serviceWorkers: "block", colorScheme: "dark" });
  await ctx.addInitScript((semilla) => {
    if (!localStorage.getItem("futbol-valor:lineas")) for (const [k, v] of Object.entries(semilla)) localStorage.setItem(k, v);
  }, SEMILLA);
  for (const [ruta, estado, texto] of RUTAS) {
    const page = await ctx.newPage();
    const consola = [];
    page.on("console", (m) => {
      if (m.type() !== "error" && m.type() !== "warning") return;
      const txt = m.text();
      // El propio documento 404 lo registra Chromium como recurso fallido: esperado en rutas 404.
      if (estado === 404 && /Failed to load resource.*404/.test(txt)) return;
      // Aviso del propio Playwright al bloquear el service worker en estas pasadas.
      if (/Service Worker registration blocked by Playwright/.test(txt)) return;
      consola.push(`${m.type()}: ${txt.slice(0, 200)}`);
    });
    page.on("pageerror", (e) => consola.push(`pageerror: ${e.message.slice(0, 200)}`));
    const res = await page.goto(BASE + ruta, { waitUntil: "networkidle" });
    await page.waitForTimeout(400);
    const nombre = `qa-${slug(ruta)}-${vista.nombre}.png`;
    const problemas = [];
    if (res?.status() !== estado) problemas.push(`HTTP ${res?.status()} (esperado ${estado})`);
    const cuerpo = await page.locator("main").innerText().catch(() => "");
    if (!cuerpo.includes(texto)) problemas.push(`no aparece «${texto}»`);
    if (!(await page.getByText("+18 · Juega con responsabilidad · Estimaciones estadísticas, no garantías").count()))
      problemas.push("falta el aviso de juego responsable");
    const desborde = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    if (desborde > 1) problemas.push(`desbordamiento horizontal de ${desborde}px`);
    if (consola.length) problemas.push(`consola: ${consola.join(" | ")}`);

    await page.addScriptTag({ content: AXE });
    const axe = await page.evaluate(async () => {
      const r = await axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] }, resultTypes: ["violations"] });
      return r.violations.map((v) => ({ id: v.id, impacto: v.impact, n: v.nodes.length, ejemplo: v.nodes[0]?.target?.join(" ") ?? "" }));
    });
    for (const v of axe) {
      const txt = `axe ${v.id} (${v.impacto}, ${v.n}×) p.ej. ${v.ejemplo}`;
      if (v.impacto === "serious" || v.impacto === "critical") problemas.push(txt);
      else avisos.push(`${ruta} [${vista.nombre}] ${txt}`);
    }
    const sinFoco = await revisarFoco(page).catch((e) => [`(error al recorrer con Tab: ${e.message.slice(0, 80)})`]);
    if (sinFoco.length) problemas.push(`foco no visible en: ${sinFoco.join(", ")}`);

    await page.screenshot({ path: path.join(DIR, nombre), fullPage: true });
    if (problemas.length) fallo(`${ruta} [${vista.nombre}]: ${problemas.join("; ")}`);
    else console.log(`  ✓ ${ruta} → ${nombre}`);
    await page.close();
  }
  await ctx.close();
}

// ------------------------------------------------------------------ PWA
console.log("\n== PWA (instalabilidad y sin conexión)");
{
  const ctx = await navegador.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", serviceWorkers: "allow" });
  const page = await ctx.newPage();
  const errores = [];
  page.on("pageerror", (e) => errores.push(e.message));
  await page.goto(BASE + "/", { waitUntil: "networkidle" });
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifiesto = await (await page.request.get(new URL(href, BASE).toString())).json();
  const ok = (c, m) => (c ? console.log(`  ✓ ${m}`) : fallo(m));
  ok(manifiesto.display === "standalone" && manifiesto.start_url === "/", `manifiesto ${href}: display=${manifiesto.display}, start_url=${manifiesto.start_url}`);
  const tam = manifiesto.icons.map((i) => `${i.sizes}/${i.purpose}`);
  ok(tam.includes("192x192/any") && tam.includes("512x512/any") && tam.some((x) => x.endsWith("maskable")), `iconos: ${tam.join(", ")}`);
  for (const i of manifiesto.icons) {
    const r = await page.request.get(new URL(i.src, BASE).toString());
    ok(r.ok() && r.headers()["content-type"] === "image/png", `icono ${i.src} ${r.status()}`);
  }
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  ok(!!apple && (await page.request.get(new URL(apple, BASE).toString())).ok(), `apple-touch-icon ${apple}`);
  const sw = await page.evaluate(async () => {
    const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(() => r(null), 15000))]);
    if (!reg) return null;
    // Espera a que termine la precaché (install) y tome el control.
    for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await new Promise((r) => setTimeout(r, 200));
    return { scope: reg.scope, activo: reg.active?.state, controla: !!navigator.serviceWorker.controller, caches: await caches.keys() };
  });
  ok(sw && sw.activo === "activated", `service worker registrado: ${JSON.stringify(sw)}`);
  ok(sw && sw.caches.some((c) => c.startsWith("fv-shell-")) && sw.caches.some((c) => c.startsWith("fv-estaticos-")), "precaché del app shell");
  const shell = await page.evaluate(async () => {
    const nombre = (await caches.keys()).find((c) => c.startsWith("fv-shell-"));
    const c = await caches.open(nombre);
    return (await c.keys()).map((r) => new URL(r.url).pathname);
  });
  ok(["/", "/offline", "/seguimiento", "/seguimiento/banca"].every((p) => shell.includes(p)), `shell precacheado: ${shell.join(", ")}`);

  await page.goto(BASE + "/tendencias", { waitUntil: "networkidle" });
  await ctx.setOffline(true);
  for (const [ruta, texto] of [
    ["/seguimiento", "Mis líneas seguidas"],
    ["/tendencias", "Tendencias"],
    ["/jugador/10715", "Sin conexión"],
  ]) {
    await page.goto(BASE + ruta, { waitUntil: "domcontentloaded" }).catch(() => undefined);
    await page.waitForTimeout(800);
    const txt = await page.locator("body").innerText().catch(() => "");
    ok(txt.includes(texto), `sin conexión ${ruta} → «${texto}»`);
    if (ruta === "/seguimiento") await page.screenshot({ path: path.join(DIR, "qa-pwa-offline-seguimiento.png") });
    if (ruta === "/jugador/10715") await page.screenshot({ path: path.join(DIR, "qa-pwa-offline-fallback.png") });
  }
  await ctx.setOffline(false);
  ok(errores.length === 0, `sin excepciones en la prueba PWA ${errores.join(" | ")}`);
  await ctx.close();
}

await navegador.close();
if (avisos.length) {
  console.log(`\nAvisos axe (impacto menor):`);
  for (const a of avisos) console.log(`  · ${a}`);
}
console.log(`\n${fallos.length ? `✗ ${fallos.length} fallos` : "✓ Todo correcto"}`);
process.exit(fallos.length ? 1 : 0);
