"use client";

import { ErrorRuta, type PropsErrorRuta } from "@/components/shell/EstadosRuta";

export default function ErrorRutaSegmento(props: Pick<PropsErrorRuta, "error" | "reset">) {
  return <ErrorRuta {...props} que="el perfil del árbitro" volver={{ href: "/", texto: "Ir a la jornada" }} />;
}
