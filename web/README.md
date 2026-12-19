# Fútbol Valor · web

Web pública de estadísticas de fútbol y análisis de valor: Jornada, Tendencias, fichas de jugador, equipo,
partido y árbitro, buscador global, seguimiento de líneas y gestión de banca.

Next.js 16 (App Router, Cache Components, TypeScript estricto, `src/`), Tailwind CSS v4, Recharts,
Supabase (lectura pública con clave anon y, opcionalmente, cuenta de usuario) y Vitest. Se instala como
PWA y funciona sin conexión para el seguimiento y la banca.

> +18 · Juega con responsabilidad · Estimaciones estadísticas, no garantías. La web no es una casa de
> apuestas ni acepta apuestas: muestra datos y estimaciones del modelo.

## Puesta en marcha

Requisitos: Node 22 y npm.

```bash
cd web
npm install
cp .env.example .env.local   # opcional: sin variables se usa el modo demostración
npm run dev                   # http://localhost:3000
```

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (el service worker **no** se registra en desarrollo). |
| `npm run build` / `npm start` | Compilación y servidor de producción. |
| `npm run lint` | ESLint (configuración de Next). |
| `npm run typecheck` | `next typegen && tsc --noEmit` (genera los tipos de rutas y perfiles de caché). |
| `npm test` | Pruebas unitarias con Vitest (motor, datos, almacenamiento, sincronización, service worker…). |
| `npm run iconos` | Regenera iconos PWA, `apple-touch-icon.png` y la imagen OpenGraph `og.png` con `sharp`. |

### Pruebas de extremo a extremo (Playwright)

No forman parte de `npm test`; necesitan un servidor de producción en marcha y Chromium instalado.

```bash
npm run build && npx next start -p 3300 &
node scripts/qa-e2e.mjs http://localhost:3300
```

`qa-e2e.mjs` visita todas las rutas a 390×844 y 1440×900 y comprueba estado HTTP, contenido, aviso legal
del pie, desbordamiento horizontal, errores de consola e hidratación, accesibilidad con axe-core (WCAG 2 A/AA,
graves y críticos), foco visible y la PWA (manifiesto, iconos, service worker activo, precaché y navegación
sin conexión). Las capturas se guardan en `web/.screenshots/`.

Para probar la cuenta y la sincronización sin un proyecto real de Supabase hay un simulador de Auth y PostgREST:

```bash
node scripts/mock-supabase.mjs 54321 &
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-falsa npm run build
NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon-falsa npx next start -p 3301 &
node scripts/qa-cuenta.mjs http://localhost:3301 http://localhost:54321
```

`qa-cuenta.mjs` simula dos dispositivos: inicio de sesión con código, subida de líneas y banca, escritura
inmediata, recepción en el otro dispositivo, borrados propagados y cierre de sesión conservando los datos locales.
El simulador acepta siempre el código `123456`. Recuerda volver a compilar sin esas variables después.

## Variables de entorno

| Variable | Obligatoria | Uso |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | No | URL del proyecto Supabase. Sin ella → modo demostración. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | No | Clave anon (pública). Las tablas de estadísticas son de sólo lectura por RLS; los datos de usuario sólo los ve su dueño. |
| `NEXT_PUBLIC_SITE_URL` | Recomendada en producción | URL canónica (`https://tu-dominio.es`) para `metadataBase`, OpenGraph, `robots.txt` y `sitemap.xml`. Si falta se usa `VERCEL_PROJECT_PRODUCTION_URL`, luego `VERCEL_URL` y por último `http://localhost:PUERTO`. |
| `NEXT_PUBLIC_TITULAR`, `NEXT_PUBLIC_TITULAR_NIF`, `NEXT_PUBLIC_CONTACTO` | Obligatorias en producción | Titular (nombre o razón social), NIF y email de contacto que muestra `/privacidad` (información RGPD art. 13 y aviso legal LSSI). Sin ellas la página avisa de que faltan. |
| `NEXT_PUBLIC_VERSION_APP` | No | Versión del service worker. Por defecto se calcula en `next.config.ts` (`VERCEL_GIT_COMMIT_SHA` o la marca de tiempo de la compilación); cada despliegue invalida las cachés antiguas. |

Todas son `NEXT_PUBLIC_*` y se incrustan **en la compilación**: cambiarlas exige volver a compilar.

## Modo demostración

Sin `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` la web usa `DemoDataSource`
(`src/lib/data/demo/`): un dataset determinista con ligas, equipos, jugadores y árbitros **ficticios**,
fechas relativas al día actual y la misma forma que las vistas SQL. Se muestra el aviso «Datos de
demostración» y la cuenta queda oculta (`/cuenta` devuelve 404 y no aparece el botón de cuenta).
Todo lo demás (seguimiento, banca, calculadoras, PWA) funciona igual en modo invitado.

## Arquitectura

```
src/
  app/                 Rutas (App Router). Cada ruta con datos tiene loading.tsx y error.tsx.
  proxy.ts             404 reales para ids inexistentes (ver «Rutas con id»).
  lib/
    data/              Capa de datos (sólo servidor)
    engine/            Motor estadístico (puro, sin E/S)
    storage/           Almacenes localStorage versionados y hooks
    sync/              Cuenta Supabase opcional y sincronización
    pwa/               Código del service worker
  components/          UI por dominio (shell, jornada, fichas, seguimiento, cuenta, pwa, ui…)
```

### Capa de datos (`src/lib/data/`)

- `fuente.ts` define la interfaz `DataSource`; `supabase.ts` la implementa con PostgREST (clave anon) y
  `demo/` con el dataset ficticio. `index.ts` (`fuenteDatos()`) elige una u otra según las variables de entorno.
- `agregados.ts` replica en TypeScript las vistas de `supabase/migrations/0003_views.sql` para el modo demo.
- `jornada.ts`, `ficha.ts`, `equipo.ts`, `partido.ts`, `arbitro.ts`, `tendencias.ts`, `seguimiento.ts`
  construyen los modelos de cada pantalla a partir del `DataSource`.
- `cache.ts` envuelve esos cargadores con `"use cache"` y perfiles `cacheLife` definidos en `next.config.ts`:

  | Perfil | stale | revalidate | expire | Se usa en |
  |---|---|---|---|---|
  | `estadisticas` | 5 min | 10 min | 1 día | Fichas, tendencias, árbitros, Jornada en días sin partido |
  | `jornada` | 1 min | 2 min | 1 h | Jornada en día de partido y partidos «vivos» (próximas 24 h, en juego o recién terminados sin estadísticas) |
  | `catalogo` | 5 min | 1 h | 1 día | Búsqueda (`/api/buscar`) y `sitemap.xml` |

  Es el equivalente de ISR con Cache Components: la primera visita calcula y las siguientes sirven la copia
  en caché mientras se revalida en segundo plano.
- El cliente **nunca** importa `lib/data`: usa `/api/buscar` y `/api/resolver`. Así el dataset de
  demostración y el cliente de Supabase no viajan en los bundles del navegador.

### Rutas con id y 404

Con Cache Components el «shell» estático de una página se envía con estado 200 antes de que la página pueda
llamar a `notFound()`. Para devolver un 404 real, `src/proxy.ts` comprueba en `/jugador|equipo|partido|arbitro/:id`
que el id es válido (`lib/ids.ts`) y que la entidad existe (`lib/data/existencia.ts`: consulta `select=id` a
Supabase con la clave anon, o búsqueda en el dataset demo, con caché en memoria de 10 min). Si no existe,
reescribe a una ruta privada que no coincide con ninguna página y Next responde con `app/not-found.tsx` y
estado 404. Si la comprobación falla (red, tiempo de espera) deja pasar la petición y la página usa `notFound()`.

### Motor (`src/lib/engine/`)

Funciones puras: ventanas y filtros de partidos, hit rate (`ventanas.ts`), distribuciones Poisson y binomial
negativa (`distribuciones.ts`), probabilidad del modelo por mercado (`modelo.ts`), cuota justa, EV y
recomendación de stake (`valor.ts`) y `BancaConfig` con tramos y reglas (`banca.ts`). Se ejecuta tanto en el
servidor (fichas) como en el cliente (calculadoras interactivas). Las probabilidades van en `[0,1]` y el EV como
fracción; sólo se formatean en la UI (`lib/format.ts`, es-ES).

### Almacenamiento local (`src/lib/storage/`)

Almacenes `localStorage` versionados con migración (`almacen.ts`): banca, preferencias, líneas seguidas y
metadatos de sincronización. `hooks.ts` expone `useBanca`, `useLineasSeguidas`… basados en
`useSyncExternalStore` y sincronizados entre pestañas. `resolver.ts` resuelve en segundo plano las líneas
pendientes (verde/rojo/anulada) con `/api/resolver`.

### Cuenta y sincronización (`src/lib/sync/`, opcional)

Sólo existe cuando hay variables de Supabase. El modo invitado sigue funcionando igual y la cuenta nunca es
necesaria.

- **Acceso sin contraseña** en `/cuenta`: email → Supabase envía un email con enlace mágico y código de 6
  dígitos (`signInWithOtp`); se puede pulsar el enlace o escribir el código (`verifyOtp`). Sesión persistente
  con renovación automática (`cliente.ts`, flujo PKCE). `@supabase/supabase-js` se carga de forma diferida.
- **Fusión** (`fusion.ts`, con pruebas): las líneas se emparejan por `client_id` y gana la versión con
  `actualizado_en` más reciente (*last-write-wins*). Los borrados locales dejan una lápida para borrar también
  en remoto; una línea que ya estuvo sincronizada y desaparece de la cuenta se borra localmente salvo que se
  haya editado después. La banca (`preferencias_usuario.banca`) usa la misma regla con su propia marca temporal.
- **Escritura inmediata** (`sincronizador.ts`): tras iniciar sesión se hace una sincronización completa; después
  cada cambio local se sube con un pequeño retardo (800 ms). También se sincroniza al volver a la pestaña, al
  recuperar la conexión y cada 5 minutos.
- Cerrar sesión no borra los datos del dispositivo.

### PWA y service worker (`src/lib/pwa/`, `src/app/sw.js/route.ts`)

- `app/manifest.ts` genera el manifiesto (nombre, descripción en español, `standalone`, colores del tema, iconos
  192/512 normales y *maskable*, accesos directos). Los PNG están en `public/icons/` (`npm run iconos`).
- `/sw.js` se sirve desde un route handler con la versión de la compilación incrustada y `Cache-Control: no-cache`.
  `RegistroServiceWorker` sólo lo registra en producción.
- Estrategias: precaché del shell (`/`, `/offline`, `/seguimiento`, `/seguimiento/banca`, manifiesto, iconos y
  los recursos `/_next/static` que esas páginas referencian); *cache-first* para estáticos con hash, iconos y
  fuentes; *network-first* (6 s) para páginas con copia en caché y página `/offline` de respaldo; *network-first*
  para `GET /api/*` con respuesta en caché si no hay red. Las peticiones RSC no se interceptan.
- Al activarse una versión nueva se borran las cachés `fv-*` antiguas.

### SEO

`metaPagina()` (`lib/sitio.ts`) genera título, descripción, URL canónica, OpenGraph (`/og.png`) y Twitter
para cada página; las fichas usan `generateMetadata` con los mismos cargadores en caché. `robots.ts` excluye
`/api/`, `/seguimiento`, `/cuenta` y `/offline`; `sitemap.ts` lista las páginas principales, equipos y
jugadores de ligas activas y partidos de ±7 días.

## Despliegue en Vercel

1. Importa el repositorio en Vercel y fija **Root Directory** = `web` (framework Next.js detectado; comandos
   por defecto `npm install` / `npm run build`).
2. En *Settings → Environment Variables* añade `NEXT_PUBLIC_SITE_URL` (tu dominio con `https://`) y, si
   conectas Supabase, `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Sin estas dos últimas se
   despliega el modo demostración.
3. Despliega. Cada despliegue genera una versión nueva del service worker (`VERCEL_GIT_COMMIT_SHA`).
4. Comprueba `/manifest.webmanifest`, `/sw.js`, `/robots.txt` y `/sitemap.xml`, y que una ficha inexistente
   (`/jugador/999999`) responde 404.

Las respuestas en caché (perfiles `cacheLife`) se guardan en la caché de datos de Vercel; no hace falta configurar
nada más. El proxy se ejecuta en el runtime de Node.

## Conectar Supabase

1. Crea un proyecto y aplica las migraciones en orden desde la raíz del repositorio
   (`supabase db push` con la CLI enlazada, o pegando en el editor SQL `supabase/migrations/0001…0005`).
   `supabase/seed.sql` carga datos de ejemplo opcionales.
2. Los datos de estadísticas los carga el recolector del repositorio (`etl/`); la web sólo lee.
   RLS (`0002_rls.sql`) da lectura pública a esas tablas y limita `seguimiento_lineas` y `preferencias_usuario`
   a `user_id = auth.uid()`.
3. Copia *Project URL* y la clave *anon public* (*Settings → API*) a `NEXT_PUBLIC_SUPABASE_URL` y
   `NEXT_PUBLIC_SUPABASE_ANON_KEY`. **Nunca** uses la clave `service_role` en la web.
4. Para la cuenta opcional (*Authentication*):
   - Activa el proveedor **Email** (no hace falta contraseña; puedes desactivar el registro con contraseña).
   - En *URL Configuration* pon **Site URL** = tu dominio y añade `https://tu-dominio.es/cuenta` (y
     `http://localhost:3000/cuenta` para desarrollo) a **Redirect URLs**.
   - Incluye el código además del enlace en **las dos** plantillas de email, *Magic Link* **y** *Confirm signup*,
     por ejemplo: `Tu código: {{ .Token }}` y `<a href="{{ .ConfirmationURL }}">Entrar</a>`. La web pide el
     acceso con `signInWithOtp` y crea la cuenta si no existe: a un email **nuevo** Supabase le envía *Confirm
     signup* (no *Magic Link*), así que sin `{{ .Token }}` en esa plantilla el primer inicio de sesión llega
     sin código. El enlace usa PKCE y sólo funciona en el navegador que lo pidió; con el código se puede entrar
     desde otro dispositivo o desde la PWA instalada (en iOS el enlace se abre en Safari).
     Alternativa: desactiva *Confirm email* (*Authentication → Providers → Email*) y todos los accesos usarán
     la plantilla *Magic Link*. Compruébalo con un email que no tenga cuenta antes de publicar.
   - Configura un SMTP propio para producción (el SMTP de Supabase tiene un límite bajo de envíos).
5. Vuelve a compilar. Aparecerá el botón de cuenta en la cabecera y la página `/cuenta`.

## Convenciones

- **Cache Components está activado.** Toda lectura de datos en un Server Component va dentro de `<Suspense>` o
  en una función `"use cache"` de `lib/data/cache.ts`. Los hooks de URL (`usePathname`, `useSearchParams`) en
  componentes del layout también deben ir dentro de `<Suspense>`.
- `params` y `searchParams` son promesas (`PageProps<"/ruta/[id]">`).
- El cliente no importa `lib/data` (servidor).
- Textos de usuario en español (es-ES, coma decimal); nunca prometer ganancias. Mostrar el modelo como
  «Estimación estadística del modelo». El aviso «+18 · Juega con responsabilidad · Estimaciones estadísticas,
  no garantías» está siempre visible en el pie.
