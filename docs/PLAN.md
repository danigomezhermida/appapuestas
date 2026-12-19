# Planificación Maestra · App Pública de Estadísticas y Análisis de Valor en Fútbol

Documento de especificación funcional, de datos y técnica listo para construir la aplicación por fases. Enfoque **Phase 1: 100 % estadísticas, base de datos autoactualizable, seguimiento de líneas y calculadora de valor con cuota manual** (sin scraping de casas de apuestas por ahora, pero preparada para enchufar feeds de cuotas en fases posteriores).

---

## 1. Visión y principios de producto

- **Qué es:** Una web pública (móvil + PC, instalable como PWA) para analizar estadísticas de fútbol de forma rápida, limpia y orientada a decisiones de apuesta reales.
- **Qué NO es:** No es una casa de apuestas, no apuesta ni promete aciertos. Tampoco es una app de «rachas bonitas» que mezcla competiciones, selecciones y temporadas pasadas.
- **Principios anti-sesgos integrados en el diseño:**
  1. **Nunca mezclar competiciones ni selecciones por defecto:** filtro explícito (`Solo liga` por defecto / `Todas de club` / `Todo`).
  2. **Nunca mezclar temporadas sin avisar:** temporada actual por defecto; temporada anterior accesible solo mediante selector explícito.
  3. **Separar siempre titular vs suplente:** interruptor `Solo titular` (o `≥ 60 min`) en todas las vistas de jugador para que cameos de 9 minutos no distorsionen el *hit rate*.
  4. **Racha vs Realidad:** mostrar siempre la tasa por 90 minutos (`P90`) y la temporada completa junto a los últimos 5/10 partidos.

---

## 2. Alcance (Ligas y Mercados)

### 2.1 Ligas incluidas desde el día 1 (7 ligas)
1. Premier League (Inglaterra · 1ª)
2. LaLiga EA Sports (España · 1ª)
3. Serie A (Italia · 1ª)
4. Bundesliga (Alemania · 1ª)
5. Ligue 1 (Francia · 1ª)
6. EFL Championship (Inglaterra · 2ª)
7. LaLiga Hypermotion (España · 2ª)

### 2.2 Histórico
- **Temporada actual:** principal, usada por defecto en toda la app.
- **Temporada anterior:** almacenada en la misma base de datos con campo `temporada` separado, consultable bajo filtro manual cuando el usuario quiera revisar histórico.

### 2.3 Mercados y métricas

#### A) Jugador (por partido)
- Minutos jugados, titular/suplente (`es_titular`), posición.
- Remates totales (`remates`).
- Remates a puerta (`remates_puerta`).
- Faltas cometidas (`faltas_cometidas`).
- Faltas recibidas (`faltas_recibidas`).
- Entradas / tackles (`entradas`).
- Tarjetas amarillas y rojas (`amarillas`, `rojas`).
- Goles y asistencias (`goles`, `asistencias`).
- Calidad de ocasión: `xG` y `xGOT`.

#### B) Equipo y partido (una fila por equipo y partido)
- Condición (`local` / `visitante`).
- Goles totales y goles en 1ª parte / 2ª parte (`goles`, `goles_1p`, `goles_2p`).
- `xG` a favor y `xGA` en contra.
- Remates hechos y concedidos; remates a puerta hechos y concedidos.
- Córners a favor y en contra (y 1ª/2ª parte si la fuente lo aporta).
- Faltas cometidas y recibidas.
- Tarjetas amarillas y rojas propias y provocadas.
- Posesión (%).
- **Árbitro del partido:** nombre, id y estadísticas agregadas por temporada (partidos pitados, media de faltas/partido, amarillas/partido, rojas/partido, penaltis).

---

## 3. Arquitectura y Stack Técnico

- **Frontend:** Next.js (App Router, React + TypeScript) + Tailwind CSS + librería de gráficos interactivos (ECharts o Recharts) + soporte **PWA** (manifiesto, iconos, carga rápida en móvil).
- **Base de datos y API:** **Supabase (PostgreSQL)** en cuenta personal.
  - Tablas estadísticas (`ligas`, `equipos`, `jugadores`, `partidos`, `stats_equipo_partido`, `stats_jugador_partido`, `arbitros`): **lectura pública** mediante políticas RLS (`SELECT` público, `INSERT/UPDATE/DELETE` solo desde el ETL con clave de servicio en entorno privado).
  - Preferencias de usuario (bank, unidad, filtros y líneas en seguimiento): funcionan **sin registro** guardadas en `localStorage` para uso inmediato en web pública, con opción futura/integrada de cuenta (Supabase Auth) para sincronizar entre móvil y PC con RLS por `user_id`.
- **ETL / Actualización automática:** Módulo independiente en **Python** (`etl/`), ejecutado por **GitHub Actions** (o cron en servidor).
  - **Conector modular:** empezar con **FotMob** (cubre las 7 ligas con métricas de jugador, equipo, xG, árbitro y onces), desacoplado tras una interfaz `DataProvider` para poder añadir o cambiar de fuente sin tocar el esquema SQL ni el frontend.
- **Despliegue:** **Vercel** (cuenta personal).

---

## 4. Modelo de Datos (Supabase / PostgreSQL)

Todas las escrituras del ETL se hacen con `UPSERT` (`ON CONFLICT DO UPDATE`) para garantizar idempotencia total y cero duplicados.

(El esquema definitivo y autoritativo está en `supabase/migrations/`. Ver también `docs/CONTRACTS.md`.)

### 4.2 Flujo de actualización automática (ETL)
1. **Carga diaria (06:30 UTC+1):**
   - Descarga partidos finalizados nuevos desde el último `sync_log` de cada una de las 7 ligas.
   - Reintenta partidos marcados con `stats_completas = false` (por si la fuente publicó estadísticas tarde).
   - Actualiza calendario y onces previstos de los próximos 5 días.
   - Resuelve automáticamente las líneas en `seguimiento_lineas` cuyos partidos ya tengan `stats_completas = true`.
2. **Carga de onces (días de partido, opcional cada 15–30 min en franja de partidos):**
   - Actualiza `partido_onces` con `tipo = 'oficial'` para partidos a ≤ 60 min del inicio.

---

## 5. Motor de Probabilidad, Calculadora de Valor y Gestión de Banca

### 5.1 Estimación de probabilidad orientativa (`p`)
- Basada en la tasa ajustada del jugador/equipo (combinando tasa `P90` de temporada y forma reciente con suavizado para evitar sobreajuste a rachas cortas), ajustada por:
  - Condición local/visitante.
  - Factor del rival (lo que concede el rival frente a la media de la liga).
  - Minutos esperados (en jugador, si es titular).
- Distribución de conteo (Poisson / Binomial Negativa) para calcular `P(X ≥ línea)` en cualquier línea (`0.5`, `1.5`, `2.5`, `3.5`…).
- Se muestra siempre de forma transparente como **estimación estadística del modelo**, junto a la muestra utilizada.

### 5.2 Calculadora de valor (integrada en cada línea)
Presente dentro de toda ficha de jugador y de equipo al seleccionar cualquier mercado y línea:
- **Salida automática (sin escribir cuota):**
  - Probabilidad estimada `p` (%).
  - **Cuota justa sin margen:** `1 / p`.
  - **Cuota mínima con valor:** `max(cuota_minima_config, (1 + ev_minimo_config) / p)` (por defecto EV mínimo `+5 %` y cuota mínima `1,55`).
- **Entrada manual («Tu cuota»):** el usuario escribe la cuota real que ve en su casa de apuestas (ej. `1,96`) y el bloque calcula en tiempo real:
  - **EV (valor esperado):** `EV = p × cuota − 1` (en %).
  - **Probabilidad implícita de la casa:** `1 / cuota` y **discrepancia** `|implícita − p|` en puntos porcentuales (aviso si supera el umbral configurable, por defecto `10 pt`).
  - **Alertas de filtro anti-sesgo:**
    - Tramo de baja confianza configurable (por defecto `48 % – 55 %`).
    - Racha reciente vs temporada (avisa si la racha está muy por encima del `P90` real o si lleva `< 4/7`).
    - Cuota por debajo del mínimo configurado.
  - **Stake recomendado** en unidades (`u`) y en euros (`€`), editable manualmente antes de guardar en Seguimiento.

### 5.3 Configuración de Banca y Stakes (personalizable por usuario)
Pantalla o panel lateral **«Mi Banca y Reglas»** donde cada usuario ajusta sus propios parámetros (con valores iniciales recomendados y botón de restablecer):
- **Bank total (€):** ej. `500 €` (editable en cualquier momento).
- **Modo de unidad:**
  - *Automático por % del bank* (recomendación prudente: `1 %` conservador, `2 %` estándar, `3 %` agresivo — ej. con 500 € al 2 % → `1u = 10 €`).
  - *Manual en euros* (ej. `1u = 10 €` fijos).
- **Tope diario máximo:** en unidades o % del bank (por defecto `5u` / `10 %` del bank).
- **Tramos de stake por EV** (recomendados según bank y editables a mano):
  - EV `5 % – 7 %` → `0,25u`
  - EV `7 % – 9 %` → `0,50u`
  - EV `9 % – 12 %` → `0,75u`
  - EV `≥ 12 %` → `1,00u`
  - *(Tope específico opcional por mercado, ej. `faltas_recibidas` máx `0,50u`)*
- **Filtros configurables:** cuota mínima (def. `1,55`), EV mínimo (def. `5 %`), discrepancia máxima con casa (def. `10 pt`), aviso de tramo bajo (def. `48–55 %`).

---

## 6. Mapa de Pantallas (Móvil + PC)

Navegación limpia con **5 secciones** (barra inferior en móvil, barra lateral en PC + buscador global fijo arriba):

1. **Jornada (Hoy / Mañana / Fecha):** partidos de las 7 ligas ordenados por liga y hora, con métricas rápidas de cada cruce y acceso directo a la ficha de partido.
2. **Tendencias / Props:**
   - Conmutador **Jugadores** / **Equipos**.
   - Pestañas por mercado (`Remates`, `A puerta`, `Faltas`, `Faltas recibidas`, `Entradas`, `Tarjetas`, `Goles/Asist.` | `Goles`, `BTTS`, `Córners`, `Tarjetas`, `Tiros`).
   - Filtros: liga/partido, línea, ventana (`U5 / U10 / Temporada`), `Solo titulares`, `Casa/Fuera`, `Hit rate mín.`.
   - Tarjetas con hit rate, récord, `P90`, promedio, cuota mínima rentable, badge de titularidad, tira visual de últimos 10 partidos (L/V, rival, minutos) y botón directo de **★ Seguir línea**.
3. **Ficha de jugador:**
   - Cabecera con foto, club, posición, próximo partido y estado del once (`Previsto` / `Oficial` / `Suplente`).
   - **Gráfico interactivo principal:** barras por partido + **línea móvil (`- 0.5 +`)** + curva de **minutos** + diferenciación visual titular/suplente.
   - Filtros instantáneos: `U5 / U10 / U15 / Temporada / Temp. anterior`, `Todos / Casa / Fuera`, `Solo titular`.
   - Bloque **«Racha vs Realidad»** (`U5` vs `U10` vs `Temporada` + aviso si hay divergencia).
   - **Calculadora de valor** (cuota justa, cuota mínima rentable, campo «Tu cuota» → EV, discrepancia y stake recomendado + botón **★ Seguir línea**).
   - Bloque **Contexto del próximo rival y árbitro** (semáforo de ranking en liga de lo que concede el rival + medias del árbitro).
4. **Ficha de partido (cara a cara):**
   - **Equipos:** barras enfrentadas (`Local en casa` vs `Visitante fuera`) en goles, xG/xGA, tiros, córners, faltas, tarjetas, 1ª/2ª parte y tendencia xG U10.
   - **Jugadores del partido:** tabla ordenable de ambos onces (previstos u oficiales) filtrable por mercado con acceso en 1 toque a su ficha o a ★ Seguir línea.
   - **Árbitro:** medias de faltas/tarjetas de la temporada y últimos partidos pitados.
5. **Seguimiento + Mi Banca:**
   - **Mis líneas seguidas:** vista *Partidos de hoy/próximos* (con estado de once y resolución automática verde/rojo al terminar) y vista *Radar fijo* (seguimiento continuo jornada a jornada).
   - **Ajustes de banca y stakes:** configuración del bank, unidad, tramos de EV y filtros.

---

## 7. Plan de Construcción por Fases

- **Fase 1 · Base de datos y ETL (Python + Supabase):** crear esquema SQL en Supabase con RLS de lectura pública, programar el cargador de FotMob (temporada actual + anterior) y automatizar la carga diaria en GitHub Actions.
- **Fase 2 · Core UI + Ficha de jugador + Tendencias:** montar la web Next.js responsive (móvil + PC) con Jornada, Tendencias/Props y Ficha de jugador con el gráfico de barras + línea móvil + minutos y filtros limpios.
- **Fase 3 · Calculadora de valor, Banca y Seguimiento:** añadir el motor de probabilidad/EV, la calculadora con cuota manual, los ajustes de bank/stakes (en `localStorage`) y la pestaña de Seguimiento de líneas específicas.
- **Fase 4 · Ficha de partido completa y Árbitros:** cara a cara de equipos (casa/fuera), 1ª/2ª parte, tabla de jugadores del partido y perfil de árbitro.
- **Fase 5 · Pulido público, PWA y Auth opcional:** optimizar velocidad (caché/ISR), activar PWA instalable y añadir login opcional con Supabase Auth para sincronizar seguimiento y banca entre dispositivos.
