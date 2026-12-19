"use client";

import { ErrorRuta, type PropsErrorRuta } from "@/components/shell/EstadosRuta";

export default function ErrorPagina(props: Pick<PropsErrorRuta, "error" | "reset">) {
  return <ErrorRuta {...props} que="esta página" />;
}
