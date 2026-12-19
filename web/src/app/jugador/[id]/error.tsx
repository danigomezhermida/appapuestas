"use client";

import { ErrorRuta, type PropsErrorRuta } from "@/components/shell/EstadosRuta";

export default function ErrorRutaSegmento(props: Pick<PropsErrorRuta, "error" | "reset">) {
  return <ErrorRuta {...props} que="la ficha del jugador" volver={{ href: "/tendencias", texto: "Ver tendencias" }} />;
}
