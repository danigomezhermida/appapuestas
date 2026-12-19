# Contratos compartidos (SQL ⇄ ETL Python ⇄ Web TypeScript)

Fuente de verdad del esquema: `supabase/migrations/*.sql`. Este documento fija las
convenciones que **las tres capas deben respetar literalmente**. Si cambias algo aquí,
cambia las tres: `supabase/migrations`, `etl/futbol_etl/mercados.py`, `web/src/lib/mercados.ts`.

## 1. Identificadores
- PK internas: `bigint identity` (`id`). Nunca se exponen IDs del proveedor como PK.
- `fuente_id` (text, unique) = `'<proveedor>:<id externo>'`, p. ej. `fotmob:47` (liga),
  `fotmob:8650` (equipo), `fotmob:961995` (jugador), `fotmob:4506263` (partido).
- Árbitros: `fotmob:ref:<id>` usando `content.matchFacts.infoBox.Referee.id` (numérico) cuando existe;
  sólo si falta, `fotmob:ref:<slug-del-nombre>` (minúsculas, sin acentos, guiones).
- El ETL hace UPSERT por `fuente_id` en entidades y por PK compuesta en stats.

## 2. Temporada
- Formato `'YYYY-YY'` (`'2026-27'`, `'2025-26'`). FotMob usa `'2026/2027'` → convertir.
- Temporada actual de una liga = la `temporada` máxima presente en `partidos` para esa liga;
  si no hay datos, por fecha: mes ≥ 7 → `Y-(Y+1)`, si no `(Y-1)-Y`. El año y el mes son los
  de la fecha **civil en Europe/Madrid** en ambas capas (web: `temporadaPorFecha` →
  `fechaMadrid`; ETL: `utils.temporada_por_fecha`), así que el 30/06 a las 22:30 UTC (00:30
  del 1/07 en Madrid) ya es la temporada nueva.
- La app usa SIEMPRE la temporada actual por defecto; la anterior sólo con selector explícito.

## 3. Enumerados
- `posicion`: `POR | DEF | MED | DEL`.
- `estado` partido: `programado | en_juego | finalizado | aplazado | cancelado`.
- `tipo_once`: `ninguno | previsto | oficial`.
- `ligas.tipo` (filtro anti-sesgo nº1): `liga | copa | europa | seleccion`. Hoy sólo `liga`.
  Filtro UI: `Solo liga` (defecto) / `Todas de club` (liga+copa+europa) / `Todo`.

## 4. Claves de mercado (idénticas en SQL, Python y TS)

### Jugador (`tipo_objetivo = 'jugador'`) — valor por partido desde `stats_jugador_partido`
| clave | etiqueta UI | cálculo |
|---|---|---|
| `remates` | Remates | `remates` |
| `remates_puerta` | A puerta | `remates_puerta` |
| `faltas_cometidas` | Faltas | `faltas_cometidas` |
| `faltas_recibidas` | Faltas recibidas | `faltas_recibidas` |
| `entradas` | Entradas | `entradas` |
| `tarjetas` | Tarjetas | `amarillas + rojas` (cada tarjeta cuenta 1; **máx. 1 amarilla y 1 roja por jugador**: la 2ª amarilla cuenta sólo como roja ⇒ amarilla + doble amarilla = 2 tarjetas) |
| `goles` | Goles | `goles` |
| `asistencias` | Asistencias | `asistencias` |
| `goles_asistencias` | Goles/Asist. | `goles + asistencias` |

### Equipo (`tipo_objetivo = 'equipo'`) — desde `stats_equipo_partido` (fila del equipo)
`goles`, `goles_1p`, `corners`, `tarjetas` (`amarillas + rojas`), `remates`, `remates_puerta`, `faltas_cometidas`.
Para el "factor rival" cada mercado de equipo tiene su contraparte concedida:
`goles→goles_encajados`, `goles_1p→goles_encajados_1p`, `corners→corners_concedidos`,
`tarjetas→tarjetas_rival` (amarillas_rival+rojas_rival), `remates→remates_concedidos`,
`remates_puerta→remates_puerta_concedidos`, `faltas_cometidas→faltas_recibidas`.

### Partido (`tipo_objetivo = 'partido'`) — suma de ambas filas de `stats_equipo_partido`
`goles_total`, `goles_1p_total`, `corners_total`, `tarjetas_total`, `remates_total`, `faltas_total`,
`btts` (1 si ambos marcan, si no 0; línea fija 0.5). Si falta el marcador de alguno de los
dos (`goles` NULL) el valor es NULL, nunca 0 (la línea sigue pendiente). Igual que cualquier
suma: un operando NULL da NULL; sólo `tarjetas`/`tarjetas_total` tratan NULL como 0.

### Factor rival para mercados de JUGADOR (qué concede el rival)
`remates→remates_concedidos`, `remates_puerta→remates_puerta_concedidos`,
`faltas_cometidas→faltas_recibidas (del rival)`, `faltas_recibidas→faltas_cometidas (del rival)`,
`entradas→posesion (del rival; más posesión rival ⇒ más entradas)`,
`tarjetas→faltas_recibidas (del rival)`, `goles/asistencias/goles_asistencias→goles_encajados (o xga)`.

## 5. Líneas
- `linea` numérica estilo casa: `0.5` = "1+", `1.5` = "2+", etc. `lado`: `mas | menos` (defecto `mas`).
- Hit: `valor > linea` (mas) / `valor < linea` (menos). Línea entera e igualdad ⇒ push/anulada.
- Jugador sin minutos ⇒ línea anulada.
- Partido cancelado ⇒ anulada. Valor desconocido (NULL o falta la fila de stats de equipo)
  ⇒ la línea sigue `pendiente` y se reintenta en la siguiente ejecución.
- **Golden compartido:** `docs/contratos/resolver_casos.json` fija entidades, filas de stats y
  líneas con su resultado esperado (`estado`, `valor_real`). Lo deben pasar las tres
  implementaciones: `resolver_lineas_pendientes()` en PostgreSQL
  (`etl/tests/test_integracion_db.py::test_resolver_golden_compartido`), la réplica Python
  (`etl/tests/test_contratos.py`) y `resolverLineasLocales()` de la web (vitest). Al cambiar
  una regla, añade el caso al golden primero. `etl/tests/test_contratos.py` comprueba además
  que las claves `MERCADOS_*`/`CONCESION_*` de `web/src/lib/mercados.ts`, los `CASE` de las
  funciones SQL y `etl/futbol_etl/mercados.py` coinciden.

## 6. Unidades numéricas
- Probabilidades en `[0,1]` internamente; UI en `%` con 1 decimal.
- EV almacenado como fracción (`0.072` = +7,2 %). Cuotas decimales europeas (formato UI `1,96`).
- Formato de números en UI: locale `es-ES` (coma decimal).

## 7. Modo demo (web)
Si faltan `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`, la web usa un
dataset sintético determinista (semilla fija) con la misma forma que las tablas, y muestra
un aviso visible **"Datos de demostración"**. Nunca se presenta como dato real.
