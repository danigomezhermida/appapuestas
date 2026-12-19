# FotMob · reglas derivadas del JSON real

Muestra real (aportada por el usuario): `etl/tests/fixtures/fotmob_real_ejemplos.json`
(claves `_notas_acceso_fotmob`, `ejemplo_liga_LaLiga_87`, `ejemplo_partido_finalizado`).
En la muestra algunos arrays están recortados y renombrados con sufijo (`starters_sample`,
`subs_sample`, `allMatches_sample`, `playerStats_sample_3_players`); la API real usa
`starters`, `subs`, `allMatches`, `playerStats`. Normalizar esos sufijos en el cargador de
tests, **no** en el parser.

## Liga (`/api/leagues?id=&season=`)
- `fixtures.allMatches[]`: `id` (string), `round` (string), `roundName`, `pageUrl`,
  `home`/`away` `{name, shortName, id (string)}`, `status {utcTime, finished, started,
  cancelled, awarded, scoreStr "5 - 0", reason.longKey}`. `utcTime` llega como `...Z` y `....000Z`.
- `details.selectedSeason` / `latestSeason` = `"2026/2027"`; `allAvailableSeasons[]`; `details.seopath`.

## Partido (`/api/matchDetails?matchId=`)
- `general {matchId (str), matchRound (str), leagueId, homeTeam/awayTeam {name, id (int)},
  matchTimeUTCDate, started, finished, coverageLevel}`.
- `header.teams[0]` = local, `[1]` = visitante, con `score`, `imageUrl` (→ `escudo_url`).
  `header.status {numberOfHomeRedCards, numberOfAwayRedCards, cancelled, awarded, reason}`.
- **Árbitro**: `content.matchFacts.infoBox.Referee {text (nombre), country, countryCode, id}` →
  `fuente_id = fotmob:ref:<id>`; slug del nombre sólo si falta el id.
- `content.matchFacts.halfTimeScore` puede ser `null`. Goles al descanso: de
  `content.matchFacts.events.events` (evento `Half` con `halfStrShort == "HT"` → `homeScore/awayScore`;
  si no, eventos `Goal` con minuto ≤ 45 + añadido, cuidando goles en propia). Si no hay forma
  fiable → `goles_*_1p = NULL` (no inventar). Penaltis igual (de eventos, si no NULL).

### Stats de equipo
`content.stats.Periods.{All, FirstHalf, SecondHalf}.stats[]` = grupos con `stats[]` de items
`{key, title, stats:[local, visitante], rawStats:[{value, total?}], type}`.
- Ignorar items `type == "title"`. Preferir `rawStats[i].value` a `stats[i]` (que puede ser
  `"2.60"` o `"396 (85%)"`). La misma clave aparece en varios grupos (`top_stats` y `shots`): deduplicar, gana la primera.
- Claves: `BallPossesion`, `expected_goals`, `total_shots`, `ShotsOnTarget`, `corners`,
  `yellow_cards`, `red_cards`, `fouls`, `matchstats.headers.tackles`, `expected_goals_on_target` (xGOT equipo).
- `corners_1p` / `corners_2p` desde `FirstHalf` / `SecondHalf` si existen.

### Stats de jugador
`content.playerStats["<playerId>"] = {name, id, teamId, isGoalkeeper, shirtNumber, usualPosition,
positionId?, stats:[{key, stats:{"<Título>": {key, stat:{value, total?, type}}}}]}`.
- Claves: `minutes_played`, `goals`, `assists`, `total_shots`, `ShotsOnTarget`, `fouls`,
  `was_fouled`, `matchstats.headers.tackles`, `expected_goals`,
  `expected_goals_on_target_variant` (xGOT de jugador; **no** es la clave del equipo).
  Mapear por `key` interno con título como respaldo.
- **FotMob OMITE las stats a cero** (un central con 7 min no trae `total_shots`) y puede dar
  `value: null` (`was_fouled: null`). Regla: si `minutos > 0`, conteos ausentes o nulos = `0` y
  xg/xgot ausentes = `0.0`. Sólo si falta el bloque `playerStats` entero → `stats_completas = false`.
- **Tarjetas de jugador**: no están en `playerStats`. Tomarlas de `lineup.*.starters/subs[].performance.events[]`
  (`yellowCard`, `redCard`, variantes de doble amarilla como `yellowRedCard`) y/o de los eventos
  de tarjeta de `matchFacts.events`. Convención (corregida tras probar en vivo): **máx. 1 amarilla y 1 roja por jugador**; la
  segunda amarilla (`YellowRed`) cuenta sólo como roja ⇒ amarilla + doble amarilla = 2 tarjetas.
  Totales de equipo = máximo entre `yellow_cards`/`red_cards` y la suma de sus jugadores: en vivo,
  FotMob dio al Celta `yellow_cards = 3` omitiendo la 1ª amarilla de Aleix Febas (expulsado).
  Fixture completo descargado en vivo: `etl/tests/fixtures/fotmob_live_match_5868165.json`.

### Alineaciones
`content.lineup {lineupType, homeTeam/awayTeam {id, formation, starters[], subs[]}}`.
- `lineupType == "standard"` ⇒ once oficial; `"predicted"` ⇒ previsto.
- `es_titular` = id del jugador ∈ `starters` (playerStats no trae `isStarter`).
- Minutos del suplente: `minutes_played`; `performance.substitutionEvents` da minutos de entrada/salida.
- Posición: `usualPlayingPositionId` / `usualPosition` → 0 = POR, 1 = DEF, 2 = MED, 3 = DEL.
  `positionId` es un código de casilla detallado: usarlo sólo si falta el habitual. `isGoalkeeper` ⇒ POR.

## Acceso de respaldo (notas del usuario, verificado en vivo el 19/12/2026)
- En vivo, `/api/leagues` y `/api/matchDetails` devolvieron **404**; el respaldo HTML funcionó
  para las 7 ligas.
- **No usar `pageUrl` tal cual para el partido**: su id va tras `#`, que nunca llega al servidor;
  `/matches/<cruce>/<código>` sirve el último/próximo partido entre esos equipos (otro partido).
  Usar `https://www.fotmob.com/match/<id>` (o la página del cruce con `?matchId=<id>`) y
  comprobar siempre que `general.matchId` es el pedido.

La API REST a veces devuelve 403/404. En ese caso: GET normal de la página pública
(`https://www.fotmob.com/leagues/{id}/overview/{seopath}` o `https://www.fotmob.com{pageUrl}`) y
extraer el JSON de `<script id="__NEXT_DATA__" type="application/json">` → `props.pageProps`
(o `pageProps.fallback` cuando los datos están ahí). Sólo GET + extracción del JSON: si llega
una página de desafío (Turnstile), registrarlo y abandonar ese elemento (sin resolver desafíos ni
falsificar firmas). Partidos sin stats todavía → `stats_completas = false` y reintento al día siguiente.

## Valores de control (Espanyol 1-1 Celta, 14/12/2026, LaLiga J16)
- Posesión 53/47 · xG 2.60/1.28 · remates 21/13 · a puerta 6/4 · córners 11/7 · faltas 18/13
  (⇒ `faltas_recibidas` Espanyol = 13) · amarillas 1/2 · rojas 0/1 · entradas 14/15 · xGOT 1.01/0.29.
- 1ª parte: posesión 54/46 · remates 11/6 · córners 6/5.
- Marcos Alonso (Celta): 79 min, 4 remates, 1 a puerta, 3 faltas, xG 0.10, xGOT 0.06, 2 entradas, `was_fouled` null ⇒ 0.
- Leandro Cabrera (Espanyol): 7 min, sin `total_shots` ⇒ remates 0, faltas recibidas 1.
- Árbitro: César Soto Grado, id 1001069867 ⇒ `fotmob:ref:1001069867`.
