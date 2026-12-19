# ETL · Futbol Valor (Fase 1)

Paquete Python `futbol_etl` que mantiene la base de datos de Supabase (PostgreSQL)
autoactualizada: calendario, marcadores, árbitros, estadísticas de equipo y de jugador
(incluidas 1ª/2ª parte cuando la fuente las da) y onces previstos/oficiales de las 7 ligas
de `docs/PLAN.md` §2.1. Implementa el flujo de `docs/PLAN.md` §4.2 y respeta literalmente
las convenciones de `docs/CONTRACTS.md`.

> **Aviso sobre FotMob.** FotMob **no ofrece una API pública oficial**. El proveedor
> incluido usa los endpoints JSON que consume su propia web
> (`/api/leagues`, `/api/matchDetails`), que pueden cambiar o bloquearse sin aviso. Su uso
> está sujeto a los términos y condiciones de FotMob, que hay que leer y respetar: uso
> personal, volumen bajo (≥ 1 s entre peticiones por defecto), sin redistribuir sus datos
> masivamente. Este código **no** implementa ninguna técnica para eludir protecciones
> anti-bot ni firmas de peticiones; sólo permite añadir cabeceras propias con
> `FOTMOB_EXTRA_HEADERS`. Si la API responde 401/403/404, el proveedor puede leer la
> **página pública** del partido/liga (el JSON que la propia página incrusta en
> `<script id="__NEXT_DATA__">`); si en su lugar aparece un desafío anti-bot
> (Cloudflare Turnstile) se registra `desafio_antibot_abandonado` y **se abandona**: no se
> intenta resolver ni falsificar. Se puede desactivar con `FOTMOB_RESPALDO_HTML=0`. La interfaz `DataProvider` existe precisamente para sustituir
> FotMob por un **feed con licencia** sin tocar el esquema SQL ni el frontend
> (ver [Añadir otro proveedor](#añadir-otro-proveedor)).

---

## Índice
1. [Instalación](#instalación)
2. [Variables de entorno](#variables-de-entorno)
3. [Configurar Supabase](#configurar-supabase)
4. [Comandos](#comandos)
5. [Programación (GitHub Actions)](#programación-github-actions)
6. [Qué hace cada tarea](#qué-hace-cada-tarea)
7. [Reglas de transformación](#reglas-de-transformación)
8. [Desarrollo y tests](#desarrollo-y-tests)
9. [Añadir otro proveedor](#añadir-otro-proveedor)
10. [Estructura](#estructura)

---

## Instalación

Requiere Python ≥ 3.11.

```bash
cd etl
python -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"          # en producción basta con: pip install ./etl
python -m futbol_etl --help
```

Dependencias: `httpx` (HTTP) y `psycopg[binary]` v3 (PostgreSQL). En desarrollo, `pytest`
y `ruff`.

## Variables de entorno

| Variable | Obligatoria | Defecto | Descripción |
|---|---|---|---|
| `SUPABASE_DB_URL` | sí (salvo `--dry-run`) | — | Cadena de conexión PostgreSQL. **En GitHub Actions usa la URL del *Session pooler*** (ver abajo). |
| `FOTMOB_EXTRA_HEADERS` | no | — | Objeto JSON con cabeceras extra, p. ej. `{"Accept-Language": "es-ES"}`. |
| `FOTMOB_USER_AGENT` | no | `futbol-valor-etl/0.1 (…)` | User-Agent identificable. |
| `FOTMOB_TIMEOUT` | no | `20` | Timeout por petición (s). |
| `FOTMOB_MIN_INTERVAL` | no | `1.5` | Espera mínima entre peticiones (s). Nunca menos de 1 s. |
| `FOTMOB_MAX_RETRIES` | no | `4` | Reintentos ante 429/5xx/errores de red (backoff exponencial, respeta `Retry-After`). |
| `FOTMOB_BACKOFF_BASE` | no | `2` | Base del backoff (s). |
| `FOTMOB_CACHE_DIR` | no | — | Caché JSON en disco **sólo para desarrollo** (evita repetir peticiones). |
| `FOTMOB_CACHE_TTL` | no | `0` | Caducidad de la caché en segundos (`0` = nunca). |
| `FOTMOB_BASE_URL` | no | `https://www.fotmob.com/api` | Útil para tests o un proxy propio. |
| `FOTMOB_RESPALDO_HTML` | no | `1` | `0` desactiva el respaldo por la página pública (`__NEXT_DATA__`) cuando la API devuelve 401/403/404. |
| `FOTMOB_WEB_URL` | no | `FOTMOB_BASE_URL` sin `/api` | Raíz de las páginas públicas para el respaldo HTML. |
| `ETL_PROVIDER` | no | `fotmob` | Proveedor a usar (registro en `futbol_etl/providers/__init__.py`). |
| `ETL_DIAS_PROXIMOS` | no | `5` | Días hacia delante de calendario/onces previstos en la diaria. |
| `ETL_DIAS_REINTENTO` | no | `14` | Ventana para reintentar partidos con `stats_completas = false`. |
| `ETL_MINUTOS_ONCES` | no | `60` | Ventana de la tarea `onces`. |
| `ETL_LOG_LEVEL` | no | `INFO` | Nivel de log. |
| `ETL_LOG_FORMAT` | no | `json` sin TTY / `texto` con TTY | Logs estructurados (una línea JSON por evento en stderr). |
| `ETL_REPO_ROOT` | no | autodetectado | Raíz del repo (para localizar `supabase/`). |

Ejemplo de `.env` local (no se versiona):

```bash
export SUPABASE_DB_URL='postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres'
export FOTMOB_CACHE_DIR=.cache/fotmob
```

## Configurar Supabase

1. Crea el proyecto en Supabase (cuenta personal).
2. Aplica las migraciones **en orden** (`0001` → `0005`) y después el seed. Tres opciones:
   - **SQL Editor** de Supabase: pega y ejecuta `supabase/migrations/0001_schema.sql`,
     `0002_rls.sql`, `0003_views.sql`, `0004_resolver_lineas.sql`, `0005_btts_null.sql` y
     por último `supabase/seed.sql`.
   - **psql**: `for f in supabase/migrations/*.sql supabase/seed.sql; do psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -f "$f"; done`
   - **Este ETL**: `python -m futbol_etl migrar && python -m futbol_etl seed`
     (o el workflow *ETL manual* en GitHub).

   Todos los ficheros son re-ejecutables (`if not exists`, `create or replace`, `on conflict`).
3. Obtén la cadena de conexión: *Project Settings → Database → Connection string →*
   **Session pooler** (puerto 5432, usuario `postgres.<ref>`). El host directo
   `db.<ref>.supabase.co` sólo tiene **IPv6** y los runners de GitHub Actions no tienen
   IPv6, por eso hay que usar el *Session pooler* (que además admite sesiones largas, a
   diferencia del *Transaction pooler* del puerto 6543). El ETL desactiva las sentencias
   preparadas del lado servidor, así que funciona con ambos.
4. En GitHub → *Settings → Secrets and variables → Actions* crea los secretos
   `SUPABASE_DB_URL` y, si lo necesitas, `FOTMOB_EXTRA_HEADERS`.
5. Primera carga (recomendado lanzarla por tandas con *ETL manual*):
   ```bash
   python -m futbol_etl backfill --temporada 2026-27          # temporada actual
   python -m futbol_etl backfill --temporada 2025-26          # temporada anterior
   python -m futbol_etl diaria
   ```
   El backfill es **reanudable**: si se corta o se usa `--limit`, la siguiente ejecución
   sólo descarga los partidos que aún no tienen `stats_completas = true`.

El ETL se conecta con el rol `postgres` del proyecto (propietario de las tablas), que no
está sujeto a RLS. La web usa la clave `anon`, que sólo puede leer (ver `0002_rls.sql`).

## Comandos

```bash
python -m futbol_etl diaria   [--liga SLUG] [--limit N] [--dry-run]
python -m futbol_etl onces    [--minutos 60] [--liga SLUG] [--limit N] [--dry-run]
python -m futbol_etl backfill --temporada 2025-26 [--liga SLUG] [--limit N] [--forzar] [--dry-run]
python -m futbol_etl seed     [--archivo supabase/seed.sql] [--dry-run]
python -m futbol_etl migrar   [--directorio supabase/migrations] [--dry-run]
python -m futbol_etl resolver                 # select resolver_lineas_pendientes()
```

- `--dry-run`: descarga y parsea, registra en el log lo que se escribiría; **no** se
  conecta a la base de datos (las ligas salen de `futbol_etl/ligas.py`, espejo del seed).
- `--liga`: slug de la tabla `ligas` (`premier-league`, `laliga`, `serie-a`, `bundesliga`,
  `ligue-1`, `championship`, `laliga-hypermotion`). Permite lanzar una liga inactiva.
- `--limit N`: máximo de partidos con detalle por liga (útil para cargar por tandas).
- `--forzar` (backfill): recarga también partidos ya completos.
- Salida: un resumen JSON en stdout; logs estructurados en stderr. Código de salida `1`
  si alguna liga terminó en `error`, `2` si falta configuración.

## Programación (GitHub Actions)

| Workflow | Cuándo | Qué |
|---|---|---|
| `.github/workflows/etl-diaria.yml` | `30 5 * * *` (05:30 UTC) + manual | `diaria` |
| `.github/workflows/etl-onces.yml` | cada 15 min vie–lun 09:00–20:45 UTC y mar–jue 16:00–20:45 UTC + manual | `onces` |
| `.github/workflows/etl-manual.yml` | manual | `backfill` / `seed` / `migrar` / `resolver` |
| `.github/workflows/ci.yml` | push/PR | ruff + pytest (con PostgreSQL de servicio) y lint/typecheck/test/build de `web/` |

- **Horario de verano:** el cron de GitHub es siempre UTC. 05:30 UTC son las 06:30 en
  invierno (UTC+1) y las 07:30 en verano (UTC+2). Para mantener las 06:30 todo el año hay
  que cambiar el cron a `30 4 * * *` entre finales de marzo y finales de octubre.
- Las ejecuciones programadas de GitHub pueden retrasarse unos minutos en horas punta.
- Cada workflow tiene su grupo de `concurrency` sin cancelación: una ejecución nueva
  espera a que termine la anterior del mismo tipo (`etl-diaria`, `etl-onces`,
  `etl-manual`). Los grupos son distintos a propósito: GitHub sólo deja UNA ejecución
  pendiente por grupo y cancela la pendiente cuando se encola otra, así que si *ETL
  manual* compartiera grupo con la diaria, lanzar otra tanda de backfill mientras la
  diaria espera la cancelaría sin aviso (se perdería la carga del día y la resolución de
  líneas). Diaria, onces y manual pueden coincidir: todas las escrituras son UPSERT
  idempotentes y las migraciones re-ejecutables.
- Coste: `onces` se ejecuta ~250 veces/semana pero casi siempre termina en segundos
  (consulta la BD y sale). En repos privados cuenta contra los minutos gratuitos.

## Qué hace cada tarea

### `diaria` (PLAN §4.2.1)
Para cada liga activa, de forma independiente (si una falla, las demás siguen):

1. Descarga el calendario de la **temporada actual** según el proveedor y hace UPSERT de
   equipos y partidos (fecha, estado, marcador, jornada).
2. Carga el detalle de los partidos **finalizados nuevos** (terminados desde la última
   carga): los que no estaban en la BD o que la BD aún tenía sin finalizar, más los que
   el calendario ya daba por terminados pero cuyo detalle nunca llegó a guardarse (fallo
   de red, ejecución interrumpida) si son posteriores al último `sync_log` correcto o
   están dentro de la ventana de reintento.
3. **Reintenta** los partidos cuyo detalle ya se cargó pero siguen con
   `stats_completas = false`, jugados en los últimos 14 días. Un incompleto de la
   ejecución anterior cuenta como reintento, nunca otra vez como "nuevo".
   Todos los terminados se procesan en orden cronológico (y después los próximos), de
   modo que el equipo actual de cada jugador lo fija el partido más reciente.
4. Refresca partidos de los **próximos 5 días** (estado y onces previstos/oficiales).
5. Escribe **una fila de `sync_log` por liga** (`tarea = 'diaria'`): `ok` (sin fallos),
   `parcial` (algún partido falló) o `error` (falló la liga entera), con
   `partidos_nuevos`, `partidos_reintentados` y `detalle` (temporada, incompletos,
   fallidos con su error, próximos, duración…).
6. Al final ejecuta `select resolver_lineas_pendientes()`.

Huecos antiguos (p. ej. fallos de la primera carga de hace más de 14 días) se rellenan
con `backfill` de la temporada correspondiente.

### `onces` (PLAN §4.2.2)
Busca en la BD partidos `programado`/`en_juego` que empiezan en los próximos 60 min (y
los empezados hace ≤ 15 min) cuyo `tipo_once` aún no sea `oficial`, descarga su detalle,
escribe `partido_onces` (`tipo = 'oficial'` si la fuente ya lo confirma) y actualiza
`partidos.tipo_once`. Un once previsto nunca sobrescribe uno oficial; al llegar el oficial
desaparecen los jugadores previstos que no han sido convocados (y si un previsto cambia,
salen los que ya no figuran). Escribe `sync_log` (`tarea = 'onces'`) sólo para las ligas
con partidos en ventana. Sin `--liga` mira las ligas activas; con `--liga` también una
inactiva (igual que la diaria).

### `backfill`
Carga una temporada completa (`--temporada 2025-26`), idempotente y reanudable. Una
temporada **pasada** no modifica el equipo actual de los jugadores ni la liga actual de
los equipos (no deshace fichajes ni ascensos). `sync_log` con `tarea = 'backfill'`.

## Reglas de transformación

- **Idempotencia:** entidades por `fuente_id` (`INSERT … ON CONFLICT (fuente_id) DO UPDATE
  … RETURNING id`), stats por PK compuesta; lotes de hasta 500 filas; una transacción por
  partido. Ejecutar dos veces lo mismo deja exactamente las mismas filas (test de
  integración). Antes de guardar cada partido se comprueba la conexión y se reconecta si
  el pooler la cortó, para que un corte no haga fallar el resto de la liga.
- **Identificadores:** `fotmob:<id>`; árbitros `fotmob:ref:<id>` con
  `infoBox.Referee.id` (numérico) y, sólo si falta, `fotmob:ref:<slug>` (minúsculas, sin
  acentos, guiones). Temporada `'YYYY/YYYY'` → `'YYYY-YY'`; si el partido no la trae
  (`parentLeagueSeason` no siempre existe) se deduce de la fecha (julio-junio). La
  temporada de un partido la fija el calendario: el detalle no la sobrescribe.
- **`stats_completas = true`** sólo si el partido ha terminado, tiene marcador y hay stats
  de equipo **y** de jugadores (falta el bloque `playerStats` entero ⇒ incompleto; que
  falten stats sueltas de un jugador no lo es). Es monótono: una respuesta parcial posterior no lo
  devuelve a `false`.
- **`stats_equipo_partido`:** una fila por equipo; las columnas concedidas/rival
  (`goles_encajados`, `xga`, `remates_concedidos`, `corners_concedidos`,
  `faltas_recibidas`, `amarillas_rival`…) salen de la fila del rival;
  `goles_2p = goles - goles_1p`; `corners_1p/2p` sólo si la fuente da los periodos.
  Columnas desnormalizadas (`temporada`, `liga_id`, `fecha_utc`, `rival_id`, `es_local`)
  copiadas del partido; si el calendario mueve un partido ya cargado (aplazado, cambio de
  fecha) se re-sincronizan. En partidos terminados sin stats se guardan sólo los goles.
- **Valores de las stats:** se prefiere `rawStats` (numérico) a `stats` (texto); las filas
  `type == "title"` y los valores nulos se ignoran; si una clave se repite gana la primera.
- **Ceros omitidos:** FotMob no envía las stats de jugador que valen 0 (y a veces da
  `value: null`). Si el jugador tiene minutos > 0, los conteos ausentes/nulos se guardan
  como `0` y `xg`/`xgot` como `0.0`. xGOT de jugador: clave
  `expected_goals_on_target_variant`.
- **Marcador al descanso:** evento *Half*/*HT*; si no, el marcador acumulado
  (`homeScore/awayScore` o `newScore`) más alto entre los goles de minuto ≤ 45 (+ añadido);
  si no hay eventos, `halfTimeScore`; si
  tampoco, sólo se deduce `0-0` cuando el final es `0-0`. En otro caso queda `NULL`
  (no se inventa).
- **Penaltis señalados:** goles de penalti + penaltis fallados (sin tanda).
- **Tarjetas:** las de equipo salen de `yellow_cards`/`red_cards`. Las de jugador (no
  vienen en `playerStats`) salen de los eventos de `matchFacts.events` y de
  `lineup…performance.events` (`yellowCard`, `redCard`, `yellowRedCard`), combinadas por
  máximo jugador a jugador (describen las mismas tarjetas; así una fuente recortada no
  deja a 0 lo que trae la otra, y nada se cuenta dos veces). Convención de casas de apuestas: **como máximo 1 amarilla y 1 roja por
  jugador**; la segunda amarilla cuenta sólo como roja (amarilla + doble amarilla = 2
  tarjetas, nunca 3). El total de equipo es el máximo entre `yellow_cards`/`red_cards` de
  FotMob y la suma de sus jugadores (FotMob omite a veces la 1ª amarilla del expulsado).
- **`stats_jugador_partido`:** sólo jugadores con minutos > 0 (el resolver anula las
  líneas de quien no jugó). En una recarga **completa** se borran las filas de los
  jugadores que la respuesta conoce (alineación o `playerStats`) pero ahora da como no
  jugados (p. ej. minutos corregidos a 0); un jugador ausente de la respuesta no se toca.
  Una recarga **parcial** nunca borra ni pone a `NULL` nada (`coalesce` en el UPSERT).
  `es_titular` sale de la alineación; si la fuente no la da, se asume titular quien jugó
  ≥ 45 min. Si faltan los minutos se calculan con los cambios.
- **Posiciones:** posición habitual (`usualPlayingPositionId`/`usualPosition`: 0 POR,
  1 DEF, 2 MED, 3 DEL) → `isGoalkeeper` → código corto (`GK`, `CB`, `CM`, `ST`…) → rol
  textual → `positionId` (código de casilla, sólo si falta todo lo anterior).
- **`partido_onces.prob_titular`:** `1`/`0` en onces oficiales; `NULL` en previstos (la
  fuente no da probabilidad).
- **Mapeo de estadísticas FotMob:** una única tabla, `MAPEO_STATS` en
  `futbol_etl/providers/fotmob.py`, con las claves (se buscan primero) y los títulos
  (fallback). Si FotMob renombra una clave, basta añadirla a esa tabla.

## Desarrollo y tests

```bash
cd etl
ruff check . && ruff format --check .
pytest -q
```

- **Fixtures:** `tests/fixtures/fotmob_*.json` reproducen la forma pública de la API de
  FotMob (partido finalizado completo, partido con forma antigua y claves renombradas,
  partido sin estadísticas, partido próximo con once previsto y calendario de liga). Se
  generan con `python tests/fixtures/generar_fixtures.py` (deterministas, versionados).
  `fotmob_real_ejemplos.json` contiene respuestas **reales** recortadas (ver
  `docs/FOTMOB_DATOS_REALES.md`); `tests/test_fotmob_real.py` comprueba los valores de
  control (Espanyol 1-1 Celta) y el respaldo HTML. Sus listas recortadas llevan sufijo
  (`starters_sample`…), que el cargador del test elimina antes de parsear.
- **Integración con PostgreSQL real** (`tests/test_integracion_db.py`): crea roles
  `anon`/`authenticated`/`service_role`, el esquema `auth` (`auth.users`, `auth.uid()`),
  los privilegios por defecto de Supabase, aplica TODAS las migraciones + seed dos veces y
  comprueba: carga idempotente (mismos conteos y mismo contenido), vistas, resolución de
  líneas (jugador/equipo/partido, `menos`, push, 0 minutos, cancelado), RLS (anon lee
  stats, no escribe ni ve `seguimiento_lineas`/`sync_log`), onces oficiales y backfill.
  Busca PostgreSQL así: `TEST_DATABASE_URL` → clúster efímero con `initdb` (si
  `postgresql` está instalado, p. ej. `apt-get install postgresql`) → si no hay, se
  omiten (`skip`). Con `ETL_TESTS_REQUIRE_DB=1` (CI) fallan en vez de omitirse.
- Caché de desarrollo: `FOTMOB_CACHE_DIR=.cache/fotmob python -m futbol_etl diaria --dry-run --liga laliga --limit 3`.

## Añadir otro proveedor

El esquema y la web sólo conocen el modelo neutral de `futbol_etl/providers/base.py`.

1. Crea `futbol_etl/providers/<nombre>.py` con una clase que herede de `DataProvider`:
   - `nombre = "<prefijo>"` → los ids serán `<prefijo>:<id externo>`.
   - `calendario_liga(liga_fuente_id, temporada=None) -> CalendarioLiga`
   - `detalle_partido(partido_fuente_id) -> DetallePartido` (equipos, marcador y 1ª parte,
     árbitro, `StatsEquipoPartido` por lado con 1ª/2ª parte si existen,
     `StatsJugadorPartido` por jugador y `OnceEquipo` previsto/oficial).
   - Reutiliza `providers/http.py` (`ClienteHttp`) para tener límite de frecuencia,
     reintentos y caché.
2. Regístrala en `PROVEEDORES` (`futbol_etl/providers/__init__.py`) y selecciónala con
   `ETL_PROVIDER=<nombre>`.
3. Actualiza `ligas.fuente_id` (y los `fuente_id` existentes si migras datos) al nuevo
   prefijo, p. ej. con un nuevo seed.
4. Añade fixtures y tests del parser como los de `tests/test_fotmob_parser.py`.

## Estructura

```
etl/
├── pyproject.toml
├── futbol_etl/
│   ├── cli.py            # python -m futbol_etl <comando>
│   ├── jobs.py           # diaria, onces, backfill, seed, migrar, resolver
│   ├── db.py             # psycopg 3: UPSERT por lotes, transacción por partido
│   ├── transform.py      # dataclasses neutrales -> filas SQL (puro, sin E/S)
│   ├── mercados.py       # claves de mercado (docs/CONTRACTS.md §4–§5)
│   ├── config.py, logs.py, ligas.py, utils.py
│   └── providers/
│       ├── base.py       # DataProvider + modelo neutral
│       ├── http.py       # cliente HTTP educado (rate limit, reintentos, caché)
│       └── fotmob.py     # parser defensivo + MAPEO_STATS
└── tests/                # pytest + fixtures FotMob + integración PostgreSQL
```
