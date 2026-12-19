/**
 * «Contexto del próximo rival y árbitro» (DISENO §3.3): semáforo de ranking 1–N de lo que
 * concede el rival en la estadística del mercado (1 = el que más concede), coloreado según el
 * lado (favorable = esmeralda, medio = neutro, desfavorable = coral), y medias del árbitro frente
 * a la liga. El árbitro se muestra abierto en mercados de faltas/tarjetas y plegado en el resto.
 */
import type { ReactNode } from "react";
import { Panel } from "@/components/ui";
import { cx, Escudo } from "@/components/ui/basicos";
import { IconoChevronAbajo, IconoSilbato } from "@/components/ui/Iconos";
import type { ComparacionArbitro, RankingConcesion, Semaforo } from "@/lib/contexto";
import { formatNumero } from "@/lib/format";
import type { Lado } from "@/lib/types";

const TONO: Record<Semaforo, { pastilla: string; celda: string; solida: string }> = {
  verde: { pastilla: "bg-pos-soft text-pos", celda: "bg-pos-soft", solida: "bg-pos-fill" },
  ambar: { pastilla: "bg-s3 text-t1", celda: "bg-s3", solida: "bg-t2" },
  rojo: { pastilla: "bg-neg-soft text-neg", celda: "bg-neg-soft", solida: "bg-neg-fill" },
};
const TEXTO_NIVEL: Record<RankingConcesion["nivel"], string> = {
  mucho: "Concede mucho",
  media: "Concede en la media",
  poco: "Concede poco",
};

function semaforoDe(rank: number, total: number, lado: Lado): Semaforo {
  const tercio = total / 3;
  const nivel = rank <= Math.ceil(tercio) ? "mucho" : rank <= Math.ceil(2 * tercio) ? "media" : "poco";
  const paraMas: Semaforo = nivel === "mucho" ? "verde" : nivel === "media" ? "ambar" : "rojo";
  return lado === "mas" ? paraMas : paraMas === "verde" ? "rojo" : paraMas === "rojo" ? "verde" : "ambar";
}

function valorMetrica(metrica: string, v: number | null): string {
  if (v === null) return "—";
  return metrica === "posesion" ? `${formatNumero(v, 1)} %` : formatNumero(v, 2);
}

function Delta({ rel }: { rel: number | null }) {
  if (rel === null || Math.abs(rel) < 0.005) return <span className="text-t3">= liga</span>;
  return (
    <span className={cx("tabular-nums", Math.abs(rel) >= 0.15 ? "text-warn" : "text-t3")}>
      {rel > 0 ? "+" : "−"}
      {Math.round(Math.abs(rel) * 100)} % vs liga
    </span>
  );
}

function DatoArbitro({ etiqueta, valor, delta }: { etiqueta: string; valor: string; delta?: ReactNode }) {
  return (
    <div className="min-w-0 rounded-ctl bg-s2 px-3 py-2.5">
      <dt className="text-label text-t3">{etiqueta}</dt>
      <dd className="mt-1">
        <span className="block text-data-md text-t1">{valor}</span>
        {delta ? <span className="block text-[12px] leading-4">{delta}</span> : null}
      </dd>
    </div>
  );
}

export function ContextoRival({
  rival,
  ranking,
  arbitro,
  arbitroNombre,
  mercadoEtiqueta,
  arbitroRelevante = true,
  esLocal,
  className,
}: {
  rival: { id: number; nombre: string; escudo_url: string | null } | null;
  ranking: RankingConcesion | null;
  arbitro: ComparacionArbitro | null;
  arbitroNombre: string | null;
  mercadoEtiqueta: string;
  /** Mercados de faltas/tarjetas: árbitro desplegado; si no, plegado. */
  arbitroRelevante?: boolean;
  /** Condición del próximo partido (para el texto). */
  esLocal?: boolean | null;
  className?: string;
}) {
  const t = ranking ? TONO[ranking.semaforo] : null;

  const bloqueArbitro = !arbitroNombre ? (
    <p className="text-small text-t3">Árbitro aún sin designar.</p>
  ) : (
    <>
      <p className="flex items-center gap-2 text-body font-medium text-t1">
        <IconoSilbato width={16} height={16} className="text-t3" aria-hidden="true" />
        {arbitroNombre}
      </p>
      {arbitro ? (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-2">
            <DatoArbitro etiqueta="Faltas/p" valor={formatNumero(arbitro.faltas_pp, 1)} delta={<Delta rel={arbitro.delta_faltas} />} />
            <DatoArbitro etiqueta="Tarjetas/p" valor={formatNumero(arbitro.tarjetas_pp, 2)} delta={<Delta rel={arbitro.delta_tarjetas} />} />
            <DatoArbitro etiqueta="Amarillas/p" valor={formatNumero(arbitro.amarillas_pp, 2)} />
            <DatoArbitro etiqueta="Rojas/p" valor={formatNumero(arbitro.rojas_pp, 2)} />
          </dl>
          <p className="mt-2 text-small text-t3">
            {arbitro.partidos} partidos pitados esta temporada
            {arbitro.liga_tarjetas_pp !== null ? ` · liga ${formatNumero(arbitro.liga_tarjetas_pp, 2)} tarjetas/p` : ""}.
          </p>
        </>
      ) : (
        <p className="mt-1 text-small text-t3">Sin partidos pitados esta temporada.</p>
      )}
    </>
  );

  return (
    <Panel titulo="Contexto del rival" subtitulo={rival ? undefined : "Sin próximo partido programado"} className={className}>
      {rival ? (
        <div>
          <div className="flex items-center gap-2.5">
            <Escudo nombre={rival.nombre} id={rival.id} url={rival.escudo_url} size={24} />
            <p className="min-w-0 truncate text-body font-medium text-t1">{rival.nombre}</p>
            {esLocal !== undefined && esLocal !== null ? <span className="ml-auto text-small text-t3">{esLocal ? "en casa" : "fuera"}</span> : null}
          </div>
          {ranking && t ? (
            <div className="mt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className={cx("inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-small font-semibold", t.pastilla)}>
                  <span className="tabular-nums">
                    {ranking.rank}.º de {ranking.total}
                  </span>
                  <span className="font-normal opacity-90">· {TEXTO_NIVEL[ranking.nivel]}</span>
                </span>
                <span className="text-small text-t3">{ranking.semaforo === "verde" ? "Favorable" : ranking.semaforo === "rojo" ? "Desfavorable" : "Neutro"} para «{ranking.lado === "mas" ? "más" : "menos"}»</span>
              </div>
              {/* Semáforo 1–N */}
              <div className="mt-3" aria-hidden="true">
                <div className="flex h-5 items-end gap-[2px]">
                  {Array.from({ length: ranking.total }, (_, i) => {
                    const k = i + 1;
                    const s = TONO[semaforoDe(k, ranking.total, ranking.lado)];
                    const es = k === ranking.rank;
                    return <span key={k} className={cx("flex-1 rounded-[2px]", es ? cx(s.solida, "h-5") : cx(s.celda, "h-2.5"))} />;
                  })}
                </div>
                <div className="mt-1 flex justify-between text-[11px] leading-[14px] text-t3">
                  <span>1.º concede más</span>
                  <span className="tabular-nums">{ranking.total}.º concede menos</span>
                </div>
              </div>
              <p className="mt-3 text-small text-t2">
                {ranking.etiqueta} ({mercadoEtiqueta}): <span className="font-semibold text-t1 tabular-nums">{valorMetrica(ranking.metrica, ranking.valor)}</span>{" "}
                por partido
                {ranking.media_liga !== null ? (
                  <>
                    {" "}
                    · liga <span className="tabular-nums">{valorMetrica(ranking.metrica, ranking.media_liga)}</span>
                  </>
                ) : null}{" "}
                · {ranking.partidos} PJ
              </p>
            </div>
          ) : (
            <p className="mt-3 text-small text-t3">Sin datos de lo que concede el rival esta temporada.</p>
          )}
        </div>
      ) : null}

      {arbitroRelevante ? (
        <div className={cx(rival && "mt-5 border-t border-line pt-4")}>
          <h3 className="mb-2 text-label text-t3">Árbitro</h3>
          {bloqueArbitro}
        </div>
      ) : (
        <details className={cx("group", rival && "mt-4 border-t border-line pt-1")}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-small text-t2 transition-colors hover:text-t1 lg:min-h-9 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 truncate">
              <span className="text-label text-t3">Árbitro</span>
              <span className="ml-2">{arbitroNombre ?? "sin designar"}</span>
            </span>
            <IconoChevronAbajo width={16} height={16} className="shrink-0 transition-transform duration-180 group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="pt-1 pb-1">{bloqueArbitro}</div>
        </details>
      )}
    </Panel>
  );
}
