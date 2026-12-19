/**
 * Tarjeta de tendencia (DISENO §3.2). Servidor, con islas de cliente para «Desde» (filtros de
 * banca en localStorage) y «★ Seguir».
 *
 *   [foto] Jonas Haddon                  [Once oficial]
 *          DEL · Brackenford Town
 *          vs [esc] Netherfold U. · Casa · dom 15:00
 *   ───────────────────────────────────────────────
 *    90 %      9/10     3,1     2,4     1,62
 *    HIT U10   RÉCORD   P90     PROM.   DESDE
 *   ───────────────────────────────────────────────
 *    tira de 10 (rival · L/V · valor ✓/✕ · minutos)
 *   ───────────────────────────────────────────────
 *    Temp. 76 % (13/17) · p modelo 71 %         [★ Seguir]
 */
import Link from "next/link";
import { Badge, cx } from "@/components/ui";
import { Avatar, Escudo } from "@/components/ui/basicos";
import { CuotaMinima } from "@/components/valor/CuotaMinima";
import type { EquipoResumen, TendenciaConModelo } from "@/lib/data/tendencias";
import { FILTROS_FICHA_DEFECTO, serializarFiltrosFicha } from "@/lib/ficha";
import { formatFechaCorta, formatHora, formatLinea, formatNumero, formatPct, formatRecord } from "@/lib/format";
import { esMercadoJugador, etiquetaMercado } from "@/lib/mercados";
import type { NuevaLinea } from "@/lib/storage/lineas";
import type { FiltrosTendencias } from "@/lib/tendencias";
import { badgeOnce, esTitularHabitual } from "./once";
import { SeguirTendencia } from "./SeguirTendencia";
import { TiraPartidos } from "./TiraPartidos";

function etiquetaVentana(v: FiltrosTendencias["ventana"]): string {
  return v === "temporada" ? "temp." : v;
}

/** «dom 15:00» (o «dom 20 dic · 15:00» si no es esta semana). */
function cuandoCorto(fecha: string): string {
  const [dia = "", resto = ""] = formatFechaCorta(fecha).split(",").map((s) => s.trim());
  return `${dia} ${resto.split(" ")[0] ?? ""} · ${formatHora(fecha)}`;
}

function MiniDato({ etiqueta, valor, title, className }: { etiqueta: string; valor: React.ReactNode; title?: string; className?: string }) {
  return (
    <div className={cx("flex min-w-0 flex-col-reverse items-end gap-1", className)} title={title}>
      <dt className="text-label whitespace-nowrap text-t3">{etiqueta}</dt>
      <dd data-num className="text-data-md whitespace-nowrap text-t1">
        {valor}
      </dd>
    </div>
  );
}

export function TarjetaTendencia({
  t,
  filtros,
  equipos,
  ligaNombre,
}: {
  t: TendenciaConModelo;
  filtros: FiltrosTendencias;
  equipos: Record<number, EquipoResumen>;
  ligaNombre: string;
}) {
  const esJugador = t.tipo === "jugador";
  const equipoId = esJugador ? (t.jugador.equipo_id as number) : t.equipo_id;
  const equipo = equipos[equipoId];
  const rival = equipos[t.proximo.rival_id];
  const tipoMercado = t.tipo === "partido" ? "partido" : esJugador ? "jugador" : "equipo";
  const etiqueta = etiquetaMercado(tipoMercado, filtros.mercado);
  const btts = filtros.mercado === "btts";
  const lineaTxt = btts ? "Ambos marcan: Sí" : `${etiqueta} · ${formatLinea(filtros.linea)}`;
  const hit = t.resumen.hit;
  const temp = t.resumen.temporada;
  const ventana = etiquetaVentana(filtros.ventana);

  const href = esJugador
    ? (() => {
        const qs = esMercadoJugador(filtros.mercado)
          ? serializarFiltrosFicha({
              ...FILTROS_FICHA_DEFECTO,
              mercado: filtros.mercado,
              linea: filtros.linea,
              soloTitular: filtros.titulares,
              alcance: filtros.alcance,
            })
          : "";
        return `/jugador/${t.jugador.id}${qs ? `?${qs}` : ""}`;
      })()
    : `/equipo/${t.equipo_id}`;
  const nombre = esJugador ? t.jugador.nombre : (equipo?.nombre ?? "Equipo");

  const cruce = t.proximo.es_local
    ? `${equipo?.nombre ?? "—"} – ${rival?.nombre ?? "—"}`
    : `${rival?.nombre ?? "—"} – ${equipo?.nombre ?? "—"}`;
  const cuando = cuandoCorto(t.proximo.fecha_utc);
  const nueva: NuevaLinea = {
    modo: "partido",
    partido_id: t.proximo.partido_id,
    tipo_objetivo: tipoMercado,
    jugador_id: esJugador ? t.jugador.id : null,
    equipo_id: t.tipo === "equipo" ? t.equipo_id : null,
    mercado: filtros.mercado,
    linea: filtros.linea,
    lado: "mas",
    p_modelo: t.p,
    contexto: {
      p_push: t.p_push > 0 ? t.p_push : null,
      titulo: `${t.tipo === "partido" ? cruce : nombre} · ${lineaTxt}`,
      subtitulo: cruce,
      fecha_utc: t.proximo.fecha_utc,
      liga_id: t.proximo.liga_id,
    },
  };

  const cond = t.condicion === "casa" ? " · solo en casa" : t.condicion === "fuera" ? " · solo fuera" : "";
  const once = esJugador
    ? badgeOnce(t.titularidad, t.proximo.tipo_once, esTitularHabitual(t.resumen.titularidades, t.resumen.partidos))
    : null;
  const subtitulo = esJugador ? [t.jugador.posicion, equipo?.nombre].filter(Boolean).join(" · ") : ligaNombre;

  return (
    <article className="group/tarjeta relative flex w-full min-w-0 flex-col rounded-panel border border-line bg-s1 shadow-xs transition-colors duration-120 hover:border-line-2">
      {/* Cabecera: quién + contra quién */}
      <header className="flex items-start gap-3 px-4 pt-4 pb-3">
        <Link href={href} tabIndex={-1} aria-hidden="true" className="shrink-0">
          {esJugador ? (
            <Avatar nombre={t.jugador.nombre} url={t.jugador.foto_url} id={t.jugador.id} size={40} />
          ) : (
            <Escudo nombre={nombre} id={equipoId} url={equipo?.escudo_url} size={40} />
          )}
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="min-w-0 truncate text-heading text-t1">
              {/* Enlace estirado: toda la tarjeta lleva a la ficha (objetivo táctil grande en móvil). */}
              <Link
                href={href}
                className="rounded-[3px] after:absolute after:inset-0 after:rounded-panel after:content-[''] hover:underline hover:decoration-line-2 hover:underline-offset-4 focus-visible:outline-offset-1"
              >
                {nombre}
              </Link>
            </h3>
            {once ? (
              <Badge variante={once.variante} title={once.title} className="mt-px">
                {once.texto}
              </Badge>
            ) : null}
          </div>
          <p className="truncate text-small text-t3">{subtitulo}</p>
          <Link
            href={`/partido/${t.proximo.partido_id}`}
            title={`Ficha del partido ${cruce}`}
            className="relative z-10 -mx-1 mt-0.5 flex min-h-8 min-w-0 items-center gap-1.5 rounded-ctl px-1 py-0.5 text-small text-t2 transition-colors duration-120 hover:bg-s3 hover:text-t1"
          >
            <span className="shrink-0 text-t3">{t.proximo.es_local ? "vs" : "en"}</span>
            <Escudo nombre={rival?.nombre ?? "?"} id={t.proximo.rival_id} url={rival?.escudo_url} size={16} />
            <span className="min-w-0 truncate font-medium">{rival?.nombre ?? "—"}</span>
            <span className="shrink-0 text-t3">· {t.proximo.es_local ? "Casa" : "Fuera"}</span>
            <span data-num className="ml-auto shrink-0 pl-1 text-t3 first-letter:uppercase">
              {cuando}
            </span>
          </Link>
        </div>
      </header>

      {/* Números: hit rate héroe + récord + P90 · Prom. · Desde */}
      <dl className="flex items-end justify-between gap-3 border-t border-line px-4 pt-3 pb-3">
        <div className="flex items-end gap-4">
          <div className="flex flex-col-reverse gap-1">
            <dt className="text-label whitespace-nowrap text-t3">Hit {ventana}</dt>
            <dd data-num className="text-data-hero whitespace-nowrap text-t1">
              {formatPct(hit.tasa, 0)}
            </dd>
          </div>
          <div className="flex flex-col-reverse gap-1 pb-[3px]">
            <dt className="text-label whitespace-nowrap text-t3">Récord</dt>
            <dd data-num className="text-data-lg whitespace-nowrap text-t1">
              {formatRecord(hit.aciertos, hit.total)}
            </dd>
          </div>
        </div>
        <div className="flex items-end gap-3 pb-[3px] sm:gap-4">
          {esJugador ? (
            <MiniDato etiqueta="P90" valor={formatNumero(t.resumen.p90, 1)} title={`Por 90 minutos (${ventana})`} />
          ) : (
            <MiniDato etiqueta="PJ" valor={t.resumen.partidos} title="Partidos en la muestra" />
          )}
          <MiniDato
            etiqueta={btts ? "Media" : "Prom."}
            valor={formatNumero(t.resumen.promedio, btts ? 2 : 1)}
            title={`Promedio por partido (${ventana})`}
          />
          <div className="flex min-w-0 flex-col-reverse items-end gap-1" title="Cuota mínima rentable según tus filtros de banca (cuota mínima y EV mínimo)">
            <dt className="text-label whitespace-nowrap text-t3">Desde</dt>
            <dd data-num className="text-data-md whitespace-nowrap text-pos">
              <CuotaMinima p={t.p} pPush={t.p_push} />
            </dd>
          </div>
        </div>
      </dl>

      {/* Últimos 10 */}
      <div className="border-t border-line px-4 pt-3 pb-3 lg:relative lg:z-10">
        <TiraPartidos items={t.tira} equipos={equipos} binario={btts} descripcion={`${lineaTxt}${cond}`} />
      </div>

      {/* Contexto + acción */}
      <footer className="mt-auto flex items-center justify-between gap-3 border-t border-line py-2.5 pr-2.5 pl-4">
        <p className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5 text-small text-t3">
          {filtros.ventana !== "temporada" ? (
            <span className="whitespace-nowrap" title="Racha vs realidad: temporada completa con los mismos filtros">
              Temp.{" "}
              <span data-num className="font-medium text-t2">
                {formatPct(temp.hit.tasa, 0)}
              </span>{" "}
              <span data-num>({formatRecord(temp.hit.aciertos, temp.hit.total)})</span>
            </span>
          ) : null}
          <span
            className="whitespace-nowrap"
            title={`Estimación estadística del modelo para su próximo partido${t.muestra_modelo !== null ? ` (muestra: ${t.muestra_modelo} partidos esta temporada)` : ""}`}
          >
            p modelo{" "}
            <span data-num className="font-medium text-t2">
              {formatPct(t.p, 0)}
            </span>
          </span>
          {t.muestra_anterior ? (
            // Nunca mezclar temporadas sin avisarlo (PLAN §0.2): la p se apoya en la temporada anterior.
            <Badge
              variante="warn"
              title={`Muestra corta esta temporada (${t.muestra_modelo ?? 0} PJ): el prior incluye la temporada anterior (${t.muestra_anterior.partidos} PJ)`}
            >
              + temp. ant.
            </Badge>
          ) : null}
        </p>
        <span className="relative z-10 shrink-0">
          <SeguirTendencia linea={nueva} descripcion={`${nombre} · ${lineaTxt}`} partidoTexto={`${cruce} · ${cuando}`} />
        </span>
      </footer>
    </article>
  );
}
