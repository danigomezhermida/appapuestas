/** «Contexto del próximo rival y árbitro»: semáforo del ranking de concesión + medias del árbitro. */
import { cx, Escudo, Tarjeta } from "@/components/ui/basicos";
import type { ComparacionArbitro, RankingConcesion, Semaforo } from "@/lib/contexto";
import { formatNumero } from "@/lib/format";

const SEMAFORO: Record<Semaforo, { clase: string; punto: string }> = {
  verde: { clase: "border-verde/35 bg-verde/10 text-verde", punto: "bg-verde" },
  ambar: { clase: "border-aviso/35 bg-aviso/10 text-aviso", punto: "bg-aviso" },
  rojo: { clase: "border-rojo/35 bg-rojo/10 text-rojo", punto: "bg-rojo" },
};
const TEXTO_NIVEL: Record<RankingConcesion["nivel"], string> = {
  mucho: "Concede mucho",
  media: "Concede en la media",
  poco: "Concede poco",
};

function valorMetrica(metrica: string, v: number | null): string {
  if (v === null) return "—";
  return metrica === "posesion" ? `${formatNumero(v, 1)} %` : formatNumero(v, 2);
}

function Delta({ rel }: { rel: number | null }) {
  if (rel === null || Math.abs(rel) < 0.005) return null;
  return (
    <span className={cx("num ml-1 text-[11px]", Math.abs(rel) >= 0.15 ? "text-aviso" : "text-texto-3")}>
      ({rel > 0 ? "+" : "−"}
      {Math.round(Math.abs(rel) * 100)} % vs liga)
    </span>
  );
}

export function ContextoRival({
  rival,
  ranking,
  arbitro,
  arbitroNombre,
  mercadoEtiqueta,
}: {
  rival: { id: number; nombre: string; escudo_url: string | null } | null;
  ranking: RankingConcesion | null;
  arbitro: ComparacionArbitro | null;
  arbitroNombre: string | null;
  mercadoEtiqueta: string;
}) {
  const s = ranking ? SEMAFORO[ranking.semaforo] : null;
  return (
    <Tarjeta className="p-4">
      <h2 className="text-sm font-semibold text-texto">Contexto del próximo rival y árbitro</h2>
      {!rival ? (
        <p className="mt-2 text-sm text-texto-2">Sin próximo partido programado.</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-2">
            <Escudo nombre={rival.nombre} id={rival.id} url={rival.escudo_url} size={24} />
            <p className="min-w-0 truncate text-sm font-medium text-texto">{rival.nombre}</p>
          </div>
          {ranking && s ? (
            <div className="mt-3">
              <div className={cx("flex items-center gap-3 rounded-lg border px-3 py-2", s.clase)}>
                <span className={cx("size-3 shrink-0 rounded-full", s.punto)} aria-hidden="true" />
                <p className="min-w-0 text-sm">
                  <strong className="num font-semibold">
                    {ranking.rank}.º de {ranking.total}
                  </strong>{" "}
                  <span className="text-texto-2">· {TEXTO_NIVEL[ranking.nivel]}</span>
                </p>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-texto-2">
                {ranking.etiqueta} ({mercadoEtiqueta}):{" "}
                <strong className="num font-semibold text-texto">{valorMetrica(ranking.metrica, ranking.valor)}</strong> por partido
                {ranking.media_liga !== null ? (
                  <>
                    {" "}
                    · media liga <span className="num">{valorMetrica(ranking.metrica, ranking.media_liga)}</span>
                  </>
                ) : null}{" "}
                · {ranking.partidos} partidos.
              </p>
              <p className="mt-1 text-[11px] text-texto-3">
                1.º = el rival que más concede de la liga. Color según tu lado: verde favorable para «{ranking.lado === "mas" ? "más" : "menos"}», rojo
                desfavorable.
              </p>
            </div>
          ) : (
            <p className="mt-2 text-xs text-texto-3">Sin datos de concesión del rival esta temporada.</p>
          )}
        </>
      )}

      <div className="mt-4 border-t border-borde pt-3">
        <h3 className="text-xs font-semibold text-texto-2">Árbitro</h3>
        {!arbitroNombre ? (
          <p className="mt-1 text-xs text-texto-3">Aún sin designar.</p>
        ) : (
          <>
            <p className="mt-1 text-sm font-medium text-texto">{arbitroNombre}</p>
            {arbitro ? (
              <dl className="mt-2 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">Faltas/p</dt>
                  <dd className="num text-sm font-semibold text-texto">{formatNumero(arbitro.faltas_pp, 1)}</dd>
                </div>
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">Amarillas/p</dt>
                  <dd className="num text-sm font-semibold text-texto">{formatNumero(arbitro.amarillas_pp, 2)}</dd>
                </div>
                <div className="rounded-lg bg-superficie-2 p-2">
                  <dt className="text-[11px] text-texto-3">Rojas/p</dt>
                  <dd className="num text-sm font-semibold text-texto">{formatNumero(arbitro.rojas_pp, 2)}</dd>
                </div>
              </dl>
            ) : null}
            {arbitro ? (
              <p className="mt-2 text-[11px] leading-relaxed text-texto-3">
                {arbitro.partidos} partidos esta temporada · tarjetas/p {formatNumero(arbitro.tarjetas_pp, 2)}
                <Delta rel={arbitro.delta_tarjetas} />
                {arbitro.delta_faltas !== null ? (
                  <>
                    {" "}· faltas
                    <Delta rel={arbitro.delta_faltas} />
                  </>
                ) : null}
              </p>
            ) : (
              <p className="mt-1 text-xs text-texto-3">Sin partidos pitados esta temporada.</p>
            )}
          </>
        )}
      </div>
    </Tarjeta>
  );
}
