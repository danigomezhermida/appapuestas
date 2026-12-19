# Fútbol Valor · Especificación de diseño UI/UX

Fuente de verdad visual y de interacción. Implementación: `web/src/app/globals.css` (tokens),
`web/src/components/ui/*` (primitivas) y `web/src/components/shell/*` (navegación).
Referentes de tono: Linear (precisión, densidad tranquila), FotMob/SofaScore Pro (lectura
deportiva), Apple Sports (jerarquía en 3 segundos). **Nada** de degradados neón, glassmorphism,
iconos 3D, sombras difusas de colores ni tarjetas hinchadas de relleno.

---

## 1. Sistema de diseño

### 1.1 Principios
1. **El número es el héroe.** Cada pantalla tiene 1 número dominante (hit rate, p, EV). Todo lo demás es contexto.
2. **Color = significado.** El color semántico sólo codifica acierto/valor (esmeralda), aviso (ámbar), fallo/riesgo (coral) y minutos/contexto (azul acero). La marca es el propio esmeralda usado con moderación (CTA principal, ítem activo).
3. **Nunca sólo color.** Acierto/fallo lleva además forma (barra rellena vs contorno, ✓/✕ en tiras); titular/suplente lleva textura (sólido vs rayado).
4. **Superficies, no sombras.** La elevación se expresa con el escalón de superficie + borde de 1 px. En claro se permite `shadow-xs` en capas flotantes.
5. **Densidad inteligente.** Móvil: una columna, controles ≥ 44 px, filtros en carril horizontal desplazable. PC: 2–3 columnas, controles de 32–36 px, información en paralelo.

### 1.2 Color — tokens (oscuro por defecto · claro opcional)

| Token | Oscuro | Claro | Uso |
|---|---|---|---|
| `--c-bg` | `#0A0C0F` | `#F3F4F6` | lienzo de la app |
| `--c-s1` | `#101317` | `#FFFFFF` | superficie base (tarjetas, paneles) |
| `--c-s2` | `#151920` | `#F8F9FA` | superficie elevada / cabeceras de tabla |
| `--c-s3` | `#1C2129` | `#EEF0F3` | inputs, hover, segmentos inactivos |
| `--c-s4` | `#252B35` | `#E4E7EB` | pulsado, pista de switches |
| `--c-line` | `#20262F` | `#E2E5E9` | bordes sutiles, divisores |
| `--c-line-2` | `#2E3540` | `#CBD0D7` | bordes de control, foco suave |
| `--c-t1` | `#ECEEF2` | `#0E1115` | texto principal, números héroe |
| `--c-t2` | `#A8B0BC` | `#48505C` | texto secundario |
| `--c-t3` | `#808995` | `#666E79` | etiquetas, metadatos (≥ 4,5:1 sobre s1) |
| `--c-pos` | `#3DD598` | `#047454` | acierto, EV+, valor (texto y marcas) |
| `--c-pos-fill` | `#15A774` | `#059669` | relleno de barras/CTA |
| `--c-pos-soft` | `#3DD59826` | `#0478571A` | fondos de estado positivo |
| `--c-warn` | `#F2B544` | `#A74D08` | aviso, tramo de baja confianza, Duda |
| `--c-warn-soft` | `#F2B54426` | `#B453091A` | |
| `--c-neg` | `#F2735F` | `#B43C2A` | fallo, EV−, riesgo |
| `--c-neg-fill` | `#D9574A` | `#DC5A47` | relleno de barras de fallo |
| `--c-neg-soft` | `#F2735F26` | `#C2412D1A` | |
| `--c-info` | `#7FA7CC` | `#386A93` | minutos, contexto, Previsto |
| `--c-info-soft` | `#7FA7CC24` | `#3A6D981A` | |
| `--c-local` | `#6FA8DC` | `#2F6DA8` | serie equipo local (cara a cara) |
| `--c-visit` | `#E39A55` | `#B8621B` | serie equipo visitante |
| `--c-focus` | `#3DD598` | `#047454` | anillo de foco 2 px + offset 2 px |

Reglas de uso:
- **Proporción 70/25/5:** superficies y neutros / texto / semántica. Si una pantalla «brilla», sobra color.
- **Esmeralda de marca = `--c-pos`.** Por eso nunca se usa esmeralda para algo que no sea positivo o una acción principal.
- **Coral no es error de sistema.** Los errores de red/carga usan texto t1 + icono neutro; el coral se reserva para fallo de línea / EV negativo / riesgo.
- Fondos semánticos siempre en versión `-soft` con texto del color pleno; nunca texto blanco sobre ámbar.
- Gráficos: barra de acierto `--c-pos-fill`, fallo `--c-neg-fill` al 85 %, suplente = misma tinta con rayado 45° y borde 1 px; minutos `--c-info`; línea de umbral `--c-t1` discontinua 4/4.

### 1.3 Tipografía
Familia: **Geist Sans** (neo-grotesca, interfaz) + **Geist Mono** sólo para códigos/atajos (`⌘K`).
`font-variant-numeric: tabular-nums` **obligatorio** en tablas, cuotas, %, EV, stakes, ejes y tiras (clase `.num`, aplicada por defecto a `table`, `[data-num]` y a las primitivas `Stat`, `Cuota`).

| Rol | Tamaño / interlínea | Peso | Tracking |
|---|---|---|---|
| `display` (nombre en ficha, PC) | 28/32 | 650 | −0,02em |
| `title` (título de pantalla; nombre en ficha móvil) | 22/28 | 650 | −0,015em |
| `heading` (título de panel) | 15/20 | 600 | −0,005em |
| `body` | 14/20 | 400 | 0 |
| `small` | 13/18 | 400–500 | 0 |
| `label` (etiquetas de dato, cabeceras de tabla) | 11/14 | 550 | +0,04em, MAYÚSCULAS |
| `data-hero` (hit rate, p, EV) | 34/36 | 650 | −0,03em |
| `data-lg` | 22/26 | 600 | −0,02em |
| `data-md` | 15/20 | 550 | 0 |
| `data-sm` (tiras, ejes) | 11/13 | 500 | 0 |

### 1.4 Espaciado, radios, elevación, movimiento
- Base 4 px: `1=4 · 2=8 · 3=12 · 4=16 · 5=20 · 6=24 · 8=32 · 12=48`. Padding de panel: 16 móvil / 20 PC. Separación entre paneles: 12 móvil / 16 PC.
- Radios: `--r-sm 6px` (chips, segmentos, inputs) · `--r-md 10px` (paneles, tarjetas) · `--r-lg 14px` (hojas, Command Bar) · `full` (badges, avatares).
- Elevación: oscuro = escalón de superficie + borde; claro = además `0 1px 2px rgb(16 24 40 / .06)`. Capas flotantes (Command Bar, hojas): `--c-s2` + borde `--c-line-2` + velo `rgb(0 0 0 / .55)`.
- Movimiento: 120 ms (hover/pulsado), 180 ms (recoloreo de barras, cambios de valor), 240 ms (hojas). `cubic-bezier(.2,.8,.2,1)`. Números que cambian: sin animación de conteo; transición de color sólo. Respeta `prefers-reduced-motion`.
- Iconos: trazo 1,5 px, 16/20 px, lineales y monocromos (sin rellenos ni 3D).

- **Áreas táctiles:** utilidad `tactil` (añade un área invisible de 44 px en móvil sin cambiar el tamaño visual). Altura de la barra de pestañas fija expuesta como `--alto-tabs`.
- Los valores de t3 y del texto semántico claro se ajustaron (2–7 %) tras medir contraste para cumplir AA sobre s1/s3 y sobre sus fondos `-soft`.

### 1.5 Primitivas (web/src/components/ui)
| Primitiva | Especificación |
|---|---|
| `Panel` | s1, borde line, r-md, cabecera opcional (`heading` + acción a la derecha). |
| `Stat` | `label` encima + valor `data-*` + subtexto t3 (muestra). Variante `tone` pos/warn/neg/info sólo sobre el valor. |
| `Badge` | 20 px alto, r-full, `small` 11/14 550; variantes: `oficial` (pos-soft + pos), `previsto` (info-soft + info), `duda` (warn-soft + warn), `suplente` (s3 + t2), `neutral`. Siempre con texto, nunca sólo punto. |
| `Segmented` | contenedor s3 r-sm, opción activa s1 + borde line-2 + t1; 36 px PC / 40 px móvil. |
| `Chip` (filtro) | 32 px PC / 36 px móvil, borde line-2, activo = pos-soft + borde pos. |
| `Stepper` línea | `−  1,5  +` con valor `data-md` centrado; botones 36/44 px; mantener pulsado repite; flechas ↑/↓ con foco. |
| `Switch` | 36×20, pista s4 → pos-fill. Etiqueta clicable. |
| `Tabs` | subrayado 2 px pos bajo la activa; carril desplazable con degradado de borde (sólo máscara, no color) en móvil. |
| `NumberField` (Tu cuota) | 48 px alto, `data-lg`, `inputmode="decimal"`, acepta coma y punto, valida en vivo, botón limpiar. |
| `Sheet` | móvil: hoja inferior con asa, máx 88 vh; PC: popover o panel lateral derecho 420 px. |
| `CommandBar` | ver §2.3. |
| Estados | `Skeleton` con la forma real del contenido (no spinners en contenido); `Empty` (icono lineal + frase + acción); `ErrorState` (qué falló + Reintentar). |

---

## 2. Arquitectura de navegación

### 2.1 Mapa
```
Jornada (/)  ──► Ficha de partido (/partido/[id])  ──► Jugador / Equipo / Árbitro
Tendencias (/tendencias) ──► Ficha de jugador (/jugador/[id]) | Ficha de equipo (/equipo/[id])
Seguimiento (/seguimiento) ──► Partido / Jugador de cada línea
Banca (/seguimiento/banca)
Buscar / Command Bar (⌘K) ──► cualquier jugador, equipo, partido o árbitro + acciones
```
Toda acción «★ Seguir línea» abre la misma hoja de guardado (modo Partido próximo / Radar fijo, cuota opcional, stake, nota) y confirma con un toast con «Ver en Seguimiento».

### 2.2 Móvil (< 1024 px)
- **Cabecera fija 52 px:** logotipo compacto · campo «Buscar jugador, equipo, partido…» (abre la Command Bar a pantalla completa) · conmutador de tema.
- **Barra inferior fija 5 ítems (64 px + safe-area):** `Jornada · Tendencias · Buscar · Seguimiento · Banca`. Ítem activo: icono + etiqueta en t1 y barra superior de 2 px pos; inactivos t3. Seguimiento muestra contador de líneas pendientes de hoy.
- Filtros en carril horizontal con *scroll snap*; los secundarios van a una hoja «Filtros (n)».
- Gestos: deslizar entre pestañas de la ficha de partido; mantener pulsado en el stepper repite.

### 2.3 PC (≥ 1024 px)
- **Barra lateral compacta 224 px** (colapsable a carril de 64 px con iconos + tooltip; estado recordado): marca, 5 destinos, separador, «Mi cuenta» y tema al pie.
- **Command Bar `⌘K / Ctrl+K`** (también `/`): modal centrado 640 px, r-lg. Resultados agrupados **Jugadores · Equipos · Partidos (hoy y próximos) · Árbitros · Acciones** (Ir a Banca, Nueva línea…, Cambiar tema). Navegación ↑/↓, `Enter` abre, `⌘Enter` abre en pestaña nueva, `Esc` cierra. Sin consulta: «Recientes» (últimos 5 abiertos, en `localStorage`). Coincidencia sin acentos; cada fila: avatar/escudo, nombre, contexto (club · posición / liga · fecha), atajo a la derecha.
- Contenido máx. 1280 px; rejilla 12 columnas, gutter 16.

### 2.4 Interacciones clave
| Interacción | Respuesta |
|---|---|
| Cambiar línea (−/+, flechas, arrastre de la línea en PC) | barras se recolorean en 180 ms, hit rate/récord/p/cuotas se recalculan al instante, URL se actualiza (`?linea=`). |
| Escribir «Tu cuota» | EV, implícita, discrepancia, alertas y stake en vivo (sin botón calcular). |
| Cambiar ventana/condición/Solo titular | gráfico, Racha vs Realidad y calculadora usan la misma muestra; chip de muestra «U10 · Casa · titular · 2026/27» visible. |
| Temp. anterior | etiqueta ámbar persistente «Temporada 2025/26» en el gráfico y la calculadora. |
| ★ Seguir | hoja de guardado → toast «Línea guardada · Ver». |

---

## 3. Pantallas

### 3.1 Jornada
**Móvil:** título «Jornada» + fecha larga; carril de días `Hoy · Mañana · Lun 21 · … · 📅`. Grupos por liga (cabecera pegajosa: escudo de liga + nombre + nº de partidos, plegable). Fila de partido (alto ~76 px):
```
18:30  [esc] Saltmere County      1,3  4,9  2,1   ⟩
       [esc] Galebridge W.        1,1  5,2  2,4
       Previsto · Árb. S. Lundie (4,4 🟨/p)
```
Columnas de vista previa: **Goles · Córners · Tarjetas** (medias local-en-casa / visitante-fuera), cabecera `label` sobre la primera fila del grupo. Estado: hora | `En juego 63'` (badge coral-soft pulsante sólo el punto) | marcador final + «Final».
**PC:** misma lista en 2/3 del ancho + panel derecho «Resumen del día» (partidos por liga, árbitros más tarjeteros del día, accesos a Tendencias del día).
**Estados:** esqueleto con 3 grupos × 3 filas; vacío «No hay partidos de estas ligas este día» + «Ver próximo día con partidos».

### 3.2 Tendencias / Props
Cabecera: `Segmented [Jugadores | Equipos]` + rango `Hoy · Mañana · Hoy y mañana · 7 días`.
Pestañas de mercado (carril): Jugadores `Remates · A puerta · Faltas · Faltas recibidas · Entradas · Tarjetas · Goles/Asist.`; Equipos `Goles · BTTS · Córners · Tarjetas · Tiros`.
**Barra de filtros compacta (una mano):** `[− 1,5 +]  [U5|U10|Temp]  (Solo titulares ●)  [Casa/Fuera ▾]  [Hit ≥ 60 % ▾]  [Liga/partido ▾]` — en móvil carril desplazable; resumen de resultados debajo: «129 jugadores · Remates más de 1,5 · U10».
**Tarjeta de tendencia** (móvil ancho completo; PC rejilla 2–3 col, ~360 px):
```
[foto] Jonas Haddon            [Once oficial]
       DEL · Brackenford Town
       vs [esc] Netherfold U. · Casa · Dom 15:00
───────────────────────────────────────────────
 90 %        9/10      P90 3,1   Prom. 2,4   Desde 1,62
 HIT RATE    RÉCORD
───────────────────────────────────────────────
 L  V  L  V  L  V  L  V  L  V          (rival: escudos 16 px)
 3  2  0✕ 4  2  1✕ 3  2  5  2          verde/coral + ✓/✕
 90 90 12 90 88 90 90 74 90 90         minutos (azul acero; sub = rayado)
───────────────────────────────────────────────
 Temp. 76 % (13/17) · p modelo 71 %          [★ Seguir]
```
Orden por hit rate (desempate por muestra). Badge de once: `Once oficial` (titular oficial) · `Previsto` (titular previsto) · `Duda` (previsto suplente o fuera del once previsto siendo habitual) · `Suplente` (oficial suplente).
**Estados:** esqueleto de 6 tarjetas; vacío con sugerencia «Baja el hit rate mínimo o cambia la línea» + botón que lo hace.

### 3.3 Ficha de jugador (pantalla estrella)
**Cabecera compacta (sticky al hacer scroll en móvil, 56 px):** avatar · nombre (`title`/`display`) · club · posición · dorsal | próximo partido (rival, L/V, fecha) + badge de once.
**Orden móvil:** cabecera → mercados (tabs) → gráfico + filtros pegados → resumen de muestra → Calculadora → Racha vs Realidad → Contexto rival/árbitro. Barra fija inferior (sobre la nav) «p 63 % · Justa 1,59 · Interesa desde 1,67 · [Tu cuota]» que lleva a la calculadora.
**PC (3 zonas):** izquierda 8/12 = gráfico grande + Racha vs Realidad; derecha 4/12 = Calculadora (sticky) + Contexto.

**Gráfico interactivo principal**
- Barras partido a partido (más antiguo → izquierda), ancho máx. 28 px, gap 6 px; valor encima en `data-sm`.
- **Línea de umbral** discontinua t1 con pastilla `1,5` a la izquierda; se mueve con el stepper `− 1,5 +` situado en la cabecera del gráfico y, en PC, arrastrando la pastilla (encaja en múltiplos de 0,5). Recoloreo vivo verde/coral.
- **Curva de minutos** azul acero 1,5 px con puntos de 3 px, eje derecho `0' · 45' · 90'`.
- **Titular vs suplente:** titular = barra sólida; suplente = barra rayada + marcador «S» bajo el eje.
- Eje X: escudo del rival 14 px + `L`/`V`. Tooltip/tap: fecha, rival, L/V, min, valor, titular/suplente.
- Filtros pegados (una fila): `U5 · U10 · U15 · Temp · Temp. ant.` · `Todos · Casa · Fuera` · `Solo titular ●`. Resumen bajo el gráfico: «U10 · 7/10 por encima de 1,5 (70 %) · P90 3,1 · media 2,4».
- Accesibilidad: tabla de datos alternativa plegable + resumen textual.

**Racha vs Realidad:** tres columnas `U5 | U10 | Temporada` con hit rate `data-lg`, récord y P90; mini-barra horizontal de hit rate debajo de cada una; si `U5 − Temporada ≥ 25 pt` o `< 4/7` → etiqueta ámbar «Racha inflada frente a la temporada» con explicación en 1 línea.

**Calculadora de valor**
```
ESTIMACIÓN DEL MODELO                       Remates · Más de 1,5
63,2 %                         muestra 17 PJ · 1.420' · 2026/27  ⓘ
┌──────────────┬──────────────────────┐
│ Cuota justa  │ Interesa desde        │
│ 1,58         │ 1,66                  │  ← pos
└──────────────┴──────────────────────┘
TU CUOTA  [  1,96            ✕ ]
EV  +23,9 %            (pos, data-hero)
Casa 51,0 %  ▕████████░░▏ Modelo 63,2 %   Discrepancia 12,2 pt ⚠
⚠ Discrepancia > 10 pt   ⚠ Tramo 48–55 %   ✕ Cuota < mínima
STAKE  [− 0,75 u +]  = 7,50 €    Hoy 2,25 / 5 u
[ ★ Guardar en Seguimiento con esta cuota ]
```
Sin cuota: el CTA es «★ Seguir línea (sin cuota)». EV negativo: valor coral y CTA secundario. Factores del modelo plegables (local/visitante, rival, minutos esperados, distribución). Siempre visible: «Estimación estadística, no garantía · +18».

**Contexto del rival y árbitro:** semáforo de ranking `1–20` (1 = el que más concede) para la estadística del mercado y la condición (casa/fuera) del próximo partido: pastilla `3.º de 20 · Concede mucho` en pos (favorable para «más»), `9.º–12.º` neutro, `≥ 15.º` coral. Árbitro sólo si el mercado es faltas/tarjetas (o plegado si no): faltas/p, amarillas/p, rojas/p vs media de liga (±%).

### 3.4 Ficha de partido
Cabecera: liga · jornada · fecha; escudos + nombres; marcador (y descanso) o hora; árbitro (enlace); badge de once.
Pestañas `Equipos · Jugadores · Árbitro` (sticky).
- **Equipos:** interruptor clave `Local en casa vs Visitante fuera` ⇄ `Temporada completa`. Barras enfrentadas (local azul acero a la izquierda, visitante arena a la derecha, valor en los extremos, etiqueta central) para goles, goles encajados, xG, xGA, tiros, tiros concedidos, a puerta, córners, faltas, tarjetas, 1ª/2ª parte. Debajo: tendencia xG/xGA U10 de cada equipo (líneas pequeñas). Calculadoras de totales (Goles, Córners, Tarjetas, BTTS) en acordeón.
- **Jugadores:** selector de mercado + línea; tabla ordenable (cabecera sticky): Jugador · Once · Hit U10 · P90 · Prom. · p · Desde · ★. Móvil: columnas Jugador · Hit · p · ★ y el resto en fila expandible.
- **Árbitro:** medias de temporada vs liga (barras de desviación ±%) y últimos 10 partidos pitados.

### 3.5 Seguimiento
Pestañas `Hoy y próximos · Radar fijo · Historial`. KPIs arriba (fila desplazable en móvil): Pendientes · Ganadas · Perdidas · Nulas · Stake u/€ · Beneficio · Yield.
Fila de línea: `Mbappé · A puerta · Más de 0,5` · partido y hora · badge de once · cuota · EV · stake · estado. Estados: pendiente (neutro), en juego (punto info), **verde** (pos-soft + valor real «2»), **rojo** (neg-soft + valor real), anulada (t3 tachado suave). Acciones con deslizamiento en móvil (editar/eliminar) y menú «…» en PC. Radar fijo: hit rate actual, tira U5 y próximo partido.

### 3.6 Mi Banca y Reglas
Panel único con secciones: **Bank** (campo €) · **Unidad** (Segmented `Automática % | Manual €`; en automática, perfiles `Conservador 1 % · Estándar 2 % · Agresivo 3 %`) · **Tope diario** (u o % bank) · **Tramos de stake por EV** (tabla editable `EV desde · hasta · stake u`, añadir/quitar, valores recomendados) · **Topes por mercado** · **Filtros** (cuota mínima, EV mínimo, discrepancia máx., tramo bajo).
**Ejemplo vivo fijo arriba (sticky en móvil):** «Con 500 € y unidad Estándar: **1u = 10 €** · tope diario **5u = 50 €** · hoy llevas 1,5u».
Guardado instantáneo con toast «Guardado»; «Restablecer recomendados» con confirmación.

---

## 4. Estados globales
- **Carga:** esqueletos con la forma final; nunca spinner a pantalla completa. Datos que tardan > 300 ms muestran esqueleto; < 300 ms nada.
- **Vacío:** frase concreta + acción que lo resuelve.
- **Error:** «No se pudieron cargar los partidos» + Reintentar; conserva filtros.
- **Sin conexión (PWA):** banda superior discreta t2 «Sin conexión · mostrando datos guardados».
- **Demo:** banda ámbar-soft fina «Datos de demostración».

## 5. Checklist UX
- [ ] Número héroe legible en 3 s en un móvil de 360 px (≥ 34 px, contraste ≥ 7:1).
- [ ] `tabular-nums` en toda cifra; columnas alineadas a la derecha; decimales con coma `es-ES`.
- [ ] Objetivos táctiles ≥ 44 px en móvil; acciones principales en la mitad inferior de la pantalla.
- [ ] Sin scroll horizontal de página a 360 px; sólo carriles de filtros/pestañas.
- [ ] Color nunca es el único canal (✓/✕, rayado, texto en badges).
- [ ] Contraste AA en ambos temas (texto t3 ≥ 4,5:1 sobre s1).
- [ ] Foco visible en todo control; Command Bar, stepper y pestañas operables con teclado.
- [ ] La muestra usada (ventana, condición, titular, temporada) se ve junto a cada %.
- [ ] Temporada anterior siempre etiquetada en ámbar; Solo liga por defecto.
- [ ] Ninguna cifra cambia sin que su contexto (línea/lado) esté visible en la misma vista.
- [ ] Esqueletos con la forma del contenido; LCP < 2,5 s en 4G; sin saltos de layout (CLS < 0,05).
- [ ] Sin degradados decorativos, sin glass, sin sombras de color, sin iconos rellenos/3D.
- [ ] Tema claro y oscuro sin parpadeo al cargar (tema aplicado antes del primer pintado).
- [ ] «+18 · Juega con responsabilidad · estimaciones, no garantías» visible en calculadoras y pie.
