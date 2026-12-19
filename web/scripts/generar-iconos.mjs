/**
 * Genera los iconos de la PWA y la imagen OpenGraph a partir de SVG (sharp).
 *   node scripts/generar-iconos.mjs
 * Salida (public/): icons/icon-192.png, icons/icon-512.png, icons/maskable-192.png,
 * icons/maskable-512.png, apple-touch-icon.png (180×180), og.png (1200×630).
 * Paleta de src/app/globals.css: fondo #0a0c10, acento #34d399.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";

const RAIZ = path.resolve(import.meta.dirname, "..", "public");
const FONDO = "#0a0c10";
const SUPERFICIE = "#11151b";
const ACENTO = "#34d399";

/** Balón (mismo trazo que IconoBalon) en una caja de 24×24. */
const BALON = `
  <circle cx="12" cy="12" r="9" />
  <path d="m12 7.5 3.6 2.6-1.4 4.2H9.8l-1.4-4.2z" />
  <path d="M12 3v4.5M15.6 10.1l4.7-1.6M14.2 14.3l2.8 4M9.8 14.3 7 18.3M8.4 10.1 3.7 8.5" />`;

/**
 * Icono cuadrado. `maskable`: el contenido ocupa la zona segura (círculo del 80 %), el fondo
 * llega a los bordes y sin esquinas redondeadas (las recorta el sistema).
 */
function svgIcono(tam, { maskable = false } = {}) {
  const radio = maskable ? 0 : Math.round(tam * 0.22);
  const escala = (maskable ? 0.5 : 0.64) * tam;
  const off = (tam - escala) / 2;
  const trazo = 1.9;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam}" viewBox="0 0 ${tam} ${tam}">
  <defs>
    <radialGradient id="g" cx="50%" cy="35%" r="75%">
      <stop offset="0" stop-color="#14302a"/>
      <stop offset="1" stop-color="${FONDO}"/>
    </radialGradient>
  </defs>
  <rect width="${tam}" height="${tam}" rx="${radio}" fill="url(#g)"/>
  <g transform="translate(${off} ${off}) scale(${escala / 24})" fill="none" stroke="${ACENTO}" stroke-width="${trazo}" stroke-linecap="round" stroke-linejoin="round">${BALON}
  </g>
</svg>`;
}

function svgOg() {
  const w = 1200;
  const h = 630;
  const barras = [0.42, 0.66, 0.38, 0.81, 0.55, 0.92, 0.47, 0.73, 0.6, 0.88];
  const linea = 0.6;
  const bx = 620;
  const by = 470;
  const alto = 300;
  const ancho = 36;
  const gap = 12;
  const rects = barras
    .map((v, i) => {
      const hh = Math.round(v * alto);
      const color = v > linea ? ACENTO : "#303948";
      return `<rect x="${bx + i * (ancho + gap)}" y="${by - hh}" width="${ancho}" height="${hh}" rx="6" fill="${color}"/>`;
    })
    .join("");
  const yLinea = by - linea * alto;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <radialGradient id="g" cx="20%" cy="0%" r="90%">
      <stop offset="0" stop-color="#10241f"/>
      <stop offset="1" stop-color="${FONDO}"/>
    </radialGradient>
  </defs>
  <rect width="${w}" height="${h}" fill="url(#g)"/>
  <rect x="40" y="40" width="${w - 80}" height="${h - 80}" rx="28" fill="${SUPERFICIE}" fill-opacity="0.55" stroke="#232a35"/>
  <g transform="translate(88 96) scale(3)" fill="none" stroke="${ACENTO}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${BALON}</g>
  <text x="88" y="250" font-family="DejaVu Sans, Arial, sans-serif" font-size="68" font-weight="700" fill="#e8ebf0" letter-spacing="-1.5">Fútbol Valor</text>
  <text x="88" y="310" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#a6afbc">Estadísticas y análisis de valor</text>
  <text x="88" y="352" font-family="DejaVu Sans, Arial, sans-serif" font-size="30" fill="#a6afbc">en 7 ligas de fútbol</text>
  <text x="88" y="540" font-family="DejaVu Sans, Arial, sans-serif" font-size="22" fill="#808998">+18 · Estimaciones estadísticas, no garantías</text>
  ${rects}
  <line x1="${bx - 16}" y1="${yLinea}" x2="${bx + barras.length * (ancho + gap) + 4}" y2="${yLinea}" stroke="#e8ebf0" stroke-width="3" stroke-dasharray="10 8"/>
  <line x1="${bx}" y1="510" x2="${bx + 36}" y2="510" stroke="#e8ebf0" stroke-width="3" stroke-dasharray="10 8"/>
  <text x="${bx + 48}" y="517" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" fill="#a6afbc">Línea</text>
  <rect x="${bx + 130}" y="500" width="20" height="20" rx="4" fill="${ACENTO}"/>
  <text x="${bx + 160}" y="517" font-family="DejaVu Sans, Arial, sans-serif" font-size="20" fill="#a6afbc">Por encima de la línea</text>
</svg>`;
}

async function png(svg, destino) {
  const ruta = path.join(RAIZ, destino);
  await mkdir(path.dirname(ruta), { recursive: true });
  const buf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toBuffer();
  await writeFile(ruta, buf);
  console.log(`✓ ${destino} (${buf.length} B)`);
}

await png(svgIcono(192), "icons/icon-192.png");
await png(svgIcono(512), "icons/icon-512.png");
await png(svgIcono(192, { maskable: true }), "icons/maskable-192.png");
await png(svgIcono(512, { maskable: true }), "icons/maskable-512.png");
await png(svgIcono(180, { maskable: true }), "apple-touch-icon.png");
await png(svgOg(), "og.png");
await writeFile(path.join(RAIZ, "icons", "icon.svg"), svgIcono(512));
console.log("✓ icons/icon.svg");
