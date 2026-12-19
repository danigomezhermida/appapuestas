/**
 * E2E de la cuenta opcional (Supabase Auth + sincronización) contra scripts/mock-supabase.mjs.
 *   node scripts/mock-supabase.mjs 54321 &
 *   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-falsa npm run build
 *   NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-falsa npx next start -p 3301 &
 *   node scripts/qa-cuenta.mjs http://localhost:3301 http://localhost:54321
 *
 * Dos "dispositivos" (contextos de navegador aislados):
 *  A) invitado con 1 línea y banca editada → entra con email + código → todo sube a la cuenta;
 *     cambia el bank en /seguimiento/banca → write-through.
 *  B) dispositivo nuevo → entra → recibe la línea y la banca; borra la línea → se borra en la
 *     cuenta; A, al volver a sincronizar, también la pierde. Cerrar sesión deja los datos locales.
 */
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const BASE = process.argv[2] ?? "http://localhost:3301";
const MOCK = process.argv[3] ?? "http://localhost:54321";
const DIR = path.resolve(import.meta.dirname, "..", ".screenshots");
const EMAIL = "qa@ejemplo.test";

let fallos = 0;
const ok = (c, m) => {
  console.log(`  ${c ? "✓" : "✗"} ${m}`);
  if (!c) fallos++;
};
const estado = async () => (await fetch(`${MOCK}/__estado`)).json();
const esperar = async (f, ms = 8000) => {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await f();
    if (v || Date.now() > fin) return v;
    await new Promise((r) => setTimeout(r, 250));
  }
};

const ahora = new Date().toISOString();
const LINEA = {
  client_id: "qa-sync-1",
  modo: "radar",
  partido_id: null,
  tipo_objetivo: "equipo",
  jugador_id: null,
  equipo_id: 107,
  mercado: "corners",
  linea: 4.5,
  lado: "mas",
  p_modelo: 0.61,
  cuota_manual: 1.8,
  ev_calculado: 0.098,
  stake_u: 0.75,
  stake_eur: 7.5,
  nota: "desde A",
  estado: "pendiente",
  valor_real: null,
  resuelta_en: null,
  creado_en: ahora,
  actualizado_en: ahora,
  contexto: { titulo: "Equipo QA · Córners · Más de 4,5", subtitulo: "Radar fijo" },
};

async function dispositivo(nav, nombre, semilla) {
  const ctx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: "es-ES", serviceWorkers: "block" });
  if (semilla) await ctx.addInitScript((s) => {
    if (!sessionStorage.getItem("qa-sembrado")) {
      for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v);
      sessionStorage.setItem("qa-sembrado", "1");
    }
  }, semilla);
  const page = await ctx.newPage();
  const errores = [];
  // Respuestas de error esperadas: el 403 del código erróneo y los 404 de fichas que el mock no tiene
  // (prefetch de enlaces a /equipo/107: el Supabase falso no contiene datos estadísticos).
  const esperadas = [/\/auth\/v1\/verify$/, /\/equipo\/107(\?|$)/, /\/jugador\/\d+(\?|$)/];
  const fallidas = [];
  page.on("response", (r) => {
    if (r.status() >= 400 && !esperadas.some((x) => x.test(r.url().split("?")[0]) || x.test(r.url()))) fallidas.push(`${nombre}: ${r.status()} ${r.url()}`);
  });
  page.on("console", (m) => {
    if (m.type() === "error" && !/Service Worker|Failed to load resource/.test(m.text())) errores.push(`${nombre}: ${m.text().slice(0, 200)}`);
  });
  errores.fallidas = fallidas;
  page.on("pageerror", (e) => errores.push(`${nombre}: ${e.message.slice(0, 200)}`));
  return { ctx, page, errores };
}

async function entrar(page, sufijo) {
  await page.goto(`${BASE}/cuenta`, { waitUntil: "networkidle" });
  await page.getByText("Entrar o crear cuenta").waitFor();
  await page.getByLabel("Email").fill(EMAIL);
  await page.getByRole("button", { name: "Enviarme el acceso" }).click();
  await page.getByLabel("Código del email").waitFor();
  await page.screenshot({ path: path.join(DIR, `qa-cuenta-codigo-${sufijo}.png`) });
  // Código erróneo primero: mensaje de error en español.
  await page.getByLabel("Código del email").fill("000000");
  await page.getByRole("button", { name: "Entrar" }).click();
  ok(
    await page
      .getByRole("alert")
      .getByText(/no es válido o ha caducado/)
      .waitFor({ timeout: 5000 })
      .then(() => true)
      .catch(() => false),
    `${sufijo}: código erróneo → error claro`,
  );
  await page.getByLabel("Código del email").fill("123456");
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByText("Sesión iniciada").waitFor({ timeout: 10000 });
  await page.getByText("Sincronizada", { exact: true }).waitFor({ timeout: 10000 });
  await page.screenshot({ path: path.join(DIR, `qa-cuenta-sesion-${sufijo}.png`), fullPage: true });
}

const nav = await chromium.launch();

console.log("== Dispositivo A (invitado con datos → inicia sesión)");
const A = await dispositivo(nav, "A", {
  "futbol-valor:lineas": JSON.stringify({ v: 1, datos: [LINEA] }),
  "futbol-valor:banca": JSON.stringify({ v: 1, datos: { bank_eur: 750 } }),
  "futbol-valor:sync": JSON.stringify({ v: 1, datos: { banca_actualizado_en: ahora, tombstones: [] } }),
});
await A.page.goto(`${BASE}/`, { waitUntil: "networkidle" });
ok(await A.page.getByRole("link", { name: "Entrar para sincronizar" }).isVisible(), "botón de cuenta visible en la cabecera (Supabase configurado)");
await entrar(A.page, "A");
let e = await esperar(async () => {
  const s = await estado();
  return s.lineas.length === 1 && s.preferencias.length === 1 ? s : null;
});
ok(!!e, "la línea local y la banca se subieron a la cuenta");
ok(e?.lineas[0]?.client_id === "qa-sync-1" && e?.lineas[0]?.nota === "desde A" && !("contexto" in (e?.lineas[0] ?? {})), "fila remota con client_id y sin contexto");
ok(e?.preferencias[0]?.banca?.bank_eur === 750, "banca remota bank_eur = 750");
ok(await A.page.getByRole("link", { name: new RegExp(`Cuenta: ${EMAIL}`) }).isVisible(), "cabecera muestra la sesión");

// Write-through de la banca desde el formulario.
await A.page.goto(`${BASE}/seguimiento/banca`, { waitUntil: "networkidle" });
const bank = A.page.getByLabel("Bank", { exact: true });
await bank.fill("900");
e = await esperar(async () => {
  const s = await estado();
  return s.preferencias[0]?.banca?.bank_eur === 900 ? s : null;
});
ok(!!e, "write-through: bank 900 € llega a la cuenta");

console.log("== Dispositivo B (nuevo → inicia sesión, recibe y borra)");
const B = await dispositivo(nav, "B", null);
await entrar(B.page, "B");
const lsB = await B.page.evaluate(() => ({ l: localStorage.getItem("futbol-valor:lineas"), b: localStorage.getItem("futbol-valor:banca") }));
ok(JSON.parse(lsB.l ?? "{}").datos?.[0]?.client_id === "qa-sync-1", "B recibe la línea de A");
ok(JSON.parse(lsB.b ?? "{}").datos?.bank_eur === 900, "B adopta la banca de la cuenta (900 €)");
await B.page.goto(`${BASE}/seguimiento?tab=radar`, { waitUntil: "networkidle" });
await B.page.screenshot({ path: path.join(DIR, "qa-cuenta-B-seguimiento.png"), fullPage: true });
await B.page.getByRole("button", { name: /^Eliminar / }).first().click();
await B.page.getByRole("button", { name: "Sí, eliminar" }).click();
e = await esperar(async () => {
  const s = await estado();
  return s.lineas.length === 0 ? s : null;
});
ok(!!e, "borrado en B → borrado en la cuenta");

console.log("== A vuelve a sincronizar");
await A.page.goto(`${BASE}/cuenta`, { waitUntil: "networkidle" });
await A.page.getByRole("button", { name: "Sincronizar ahora" }).click();
const lsA = await esperar(async () => {
  const l = await A.page.evaluate(() => localStorage.getItem("futbol-valor:lineas"));
  return (JSON.parse(l ?? "{}").datos ?? []).length === 0 ? true : null;
});
ok(!!lsA, "A pierde la línea borrada en B");

await A.page.getByRole("button", { name: "Cerrar sesión" }).click();
await A.page.getByText("Entrar o crear cuenta").waitFor({ timeout: 8000 });
const bancaA = await A.page.evaluate(() => JSON.parse(localStorage.getItem("futbol-valor:banca") ?? "{}").datos?.bank_eur);
ok(bancaA === 900, "tras cerrar sesión la banca sigue en el dispositivo (modo invitado)");

ok(A.errores.length + B.errores.length === 0, `sin errores de consola ${[...A.errores, ...B.errores].join(" | ")}`);
ok(A.errores.fallidas.length + B.errores.fallidas.length === 0, `sin respuestas de error inesperadas ${[...A.errores.fallidas, ...B.errores.fallidas].join(" | ")}`);
await nav.close();
console.log(fallos ? `\n✗ ${fallos} fallos` : "\n✓ Todo correcto");
process.exit(fallos ? 1 : 0);
