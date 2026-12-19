/** Tarjeta de Tendencias (servidor) con islas de cliente para cuota mínima y «Seguir línea». */
import Link from "next/link";
import { Avatar, cx, Escudo, InsigniaTitularidad } from "@/components/ui/basicos";
import { BotonSeguirLinea } from "@/components/valor/BotonSeguirLinea";
import { CuotaMinima } from "@/components/valor/CuotaMinima";
import type { EquipoResumen, TendenciaConModelo } from "@/lib/data/tendencias";
import { serializarFiltrosFicha, FILTROS_FICHA_DEFECTO } from "@/lib/ficha";
import { formatFechaHora, formatLinea, formatNumero, formatPct, formatRecord } from "@/lib/format";
import { etiquetaMercado, esMercadoJugador } from "@/lib/mercados";
import type { FiltrosTendencias } from "@/lib/tendencias";
import type { NuevaLinea } from "@/lib/storage/lineas";
import { TiraPartidos } from "./TiraPartidos";

const POS_CORTA: Record<string, string> = { POR: "POR", DEF: "DEF", MED: "MED", DEL: "DEL" };

function Dato({ etiqueta, valor, title, destacado }: { etiqueta: string; valor: React.ReactNode; title?: string; destacado?: boolean }) {
  return (
    <div className="min-w-0" title={title}>
      <dt className="truncate text-[11px] text-texto-3">{etiqueta}</dt>
      <dd className={cx("num truncate text-sm font-semibold", destacado ? "text-acento" : "text-texto")}>{valor}</dd>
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
  const lineaTxt = filtros.mercado === "btts" ? "Ambos marcan: Sí" : `${etiqueta} · ${formatLinea(filtros.linea)}`;
  const hit = t.resumen.hit;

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

  return (
    <article className="flex w-full min-w-0 flex-col gap-3 rounded-xl border border-borde bg-superficie p-4 transition-colors duration-150 hover:border-borde-fuerte">
      <header className="flex items-start gap-3">
        <Link href={href} className="group -m-1 flex min-h-10 min-w-0 flex-1 items-start gap-3 rounded-lg p-1">
          {esJugador ? (
            <Avatar nombre={t.jugador.nombre} url={t.jugador.foto_url} id={t.jugador.id} size={40} />
          ) : (
            <Escudo nombre={nombre} id={equipoId} url={equipo?.escudo_url} size={40} />
          )}
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold text-texto group-hover:text-acento group-focus-visible:text-acento">{nombre}</h3>
            <p className="truncate text-xs text-texto-3">
              {esJugador
                ? [t.jugador.posicion ? POS_CORTA[t.jugador.posicion] : null, t.jugador.dorsal ? `#${t.jugador.dorsal}` : null, equipo?.nombre]
                    .filter(Boolean)
                    .join(" · ")
                : ligaNombre}
            </p>
          </div>
        </Link>
        {esJugador ? <InsigniaTitularidad estado={t.titularidad} className="mt-1 shrink-0" /> : null}
      </header>

      <Link
        href={`/partido/${t.proximo.partido_id}`}
        className="group -mx-1 -mt-2 flex min-h-10 min-w-0 items-center gap-1.5 rounded-lg px-1 text-xs text-texto-2"
        title={`Ficha del partido ${cruce}`}
      >
        <span className="shrink-0 text-texto-3">{t.proximo.es_local ? "vs" : "en"}</span>
        <Escudo nombre={rival?.nombre ?? "?"} id={t.proximo.rival_id} url={rival?.escudo_url} size={16} />
        <span className="truncate font-medium group-hover:text-acento">{rival?.nombre ?? "—"}</span>
        <span className="shrink-0 text-texto-3">· {t.proximo.es_local ? "Casa" : "Fuera"}</span>
        <span className="num ml-auto shrink-0 text-texto-3">{formatFechaHora(t.proximo.fecha_utc)}</span>
      </Link>

      <div className="flex items-end gap-4">
        <div className="shrink-0">
          <p className="num text-[28px] leading-none font-semibold tracking-tight text-texto">{formatPct(hit.tasa, 0)}</p>
          <p className="mt-1 text-[11px] text-texto-3">
            Hit rate {filtros.ventana === "temporada" ? "temporada" : filtros.ventana} ·{" "}
            <span className="num font-medium text-texto-2">{formatRecord(hit.aciertos, hit.total)}</span>
          </p>
        </div>
        <dl className="grid min-w-0 flex-1 grid-cols-3 gap-2 text-right">
          {esJugador ? (
            <Dato
              etiqueta={`P90 ${filtros.ventana === "temporada" ? "temp." : filtros.ventana}`}
              valor={formatNumero(t.resumen.p90, 2)}
              title="Tasa por 90 minutos en la ventana"
            />
          ) : (
            <Dato etiqueta="Partidos" valor={t.resumen.partidos} />
          )}
          <Dato etiqueta="Media" valor={formatNumero(t.resumen.promedio, filtros.mercado === "btts" ? 2 : 1)} />
          <Dato
            etiqueta={t.muestra_anterior ? "Modelo*" : "Modelo"}
            valor={formatPct(t.p)}
            title={`Estimación estadística del modelo${t.muestra_modelo !== null ? ` (muestra: ${t.muestra_modelo} partidos esta temporada${t.muestra_anterior ? ` + temporada anterior en el prior: ${t.muestra_anterior.partidos} partidos` : ""})` : ""}`}
          />
        </dl>
      </div>
      {t.muestra_anterior ? (
        // Nunca mezclar temporadas sin avisarlo (PLAN §0.2): la p de esta tarjeta se apoya en la anterior.
        <p className="-mt-1 text-[11px] text-aviso">
          * Modelo: muestra corta esta temporada ({t.muestra_modelo ?? 0} {t.muestra_modelo === 1 ? "partido" : "partidos"}); el
          prior incluye la temporada anterior ({t.muestra_anterior.partidos}{" "}
          {t.muestra_anterior.partidos === 1 ? "partido" : "partidos"}).
        </p>
      ) : null}
      <div className="h-1 overflow-hidden rounded-full bg-superficie-3" aria-hidden="true">
        <div className="h-full rounded-full bg-acento" style={{ width: `${Math.round((hit.tasa ?? 0) * 100)}%` }} />
      </div>
      {filtros.ventana !== "temporada" ? (
        <p className="-mt-1 text-xs text-texto-3" title="Racha vs realidad: la temporada completa con los mismos filtros">
          Temporada:{" "}
          <span className="num font-semibold text-texto-2">
            {formatPct(t.resumen.temporada.hit.tasa, 0)} ({formatRecord(t.resumen.temporada.hit.aciertos, t.resumen.temporada.hit.total)})
          </span>
          {esJugador ? (
            <>
              {" "}· P90 temporada <span className="num font-semibold text-texto-2">{formatNumero(t.resumen.temporada.p90, 2)}</span>
            </>
          ) : null}
        </p>
      ) : null}

      <TiraPartidos
        items={t.tira}
        equipos={equipos}
        binario={filtros.mercado === "btts"}
        descripcion={`${lineaTxt}${cond}`}
      />

      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-borde pt-3">
        <p className="text-xs text-texto-3" title="Cuota mínima con valor según tus filtros de banca (cuota mínima y EV mínimo)">
          Cuota mín. rentable{" "}
          <span className="num text-sm font-semibold text-acento">
            <CuotaMinima p={t.p} pPush={t.p_push} />
          </span>
        </p>
        <BotonSeguirLinea linea={nueva} />
      </footer>
    </article>
  );
}
